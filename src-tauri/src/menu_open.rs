//! Tells the UI when a menu of the native menu bar opens (`menu-opened`),
//! so its open lists and menus close then, as native ones do (the user's
//! request, 2026-12-20). The page gets no mouse event for the menu bar, and
//! Tauri reports only a chosen item. Right-click menus and a list's own
//! native menu (a select's) don't count, nor do the items' shortcuts.

use tauri::{Emitter, Manager, Runtime, WebviewWindow};

/// Watches the menu bar for as long as the app runs. Call it once, on the
/// main thread, after the main window is built. Without it, lists still
/// close when an item is chosen, so a failure is only logged.
pub fn watch<R: Runtime>(window: &WebviewWindow<R>) {
    let app = window.app_handle().clone();
    let opened = move || {
        let _ = app.emit_to("main", "menu-opened", ());
    };
    if let Err(why) = os::watch(window, opened) {
        crate::log!("Can't tell when a menu opens: {why}");
    }
}

#[cfg(target_os = "macos")]
mod os {
    use std::ptr::NonNull;

    use block2::RcBlock;
    use objc2::{rc::Retained, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSMenuDidBeginTrackingNotification};
    use objc2_foundation::{NSNotification, NSNotificationCenter};
    use tauri::{Runtime, WebviewWindow};

    /// macOS announces every menu it opens, with the menu.
    pub fn watch<R: Runtime>(
        _window: &WebviewWindow<R>,
        opened: impl Fn() + 'static,
    ) -> Result<(), String> {
        let block = RcBlock::new(move |note: NonNull<NSNotification>| {
            let Some(mtm) = MainThreadMarker::new() else {
                return;
            };
            // Safety: the notification is valid during the call.
            let menu = unsafe { note.as_ref() }.object();
            let bar = NSApplication::sharedApplication(mtm).mainMenu();
            if let (Some(menu), Some(bar)) = (menu, bar) {
                if std::ptr::eq(Retained::as_ptr(&menu).cast(), Retained::as_ptr(&bar)) {
                    opened();
                }
            }
        });
        // Safety: AppKit posts it on the main thread, and without a queue
        // the block runs there. The center keeps the observer.
        unsafe {
            NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
                Some(NSMenuDidBeginTrackingNotification),
                None,
                None,
                &block,
            );
        }
        Ok(())
    }
}

#[cfg(windows)]
mod os {
    use tauri::{Runtime, WebviewWindow};
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows_sys::Win32::UI::WindowsAndMessaging::{WM_ENTERMENULOOP, WM_NCDESTROY};

    type Opened = Box<dyn Fn()>;
    /// Tells our subclass from others' on the same window.
    const ID: usize = 0x4c4f_4749;

    /// Windows tells the window that owns the menu bar.
    pub fn watch<R: Runtime>(
        window: &WebviewWindow<R>,
        opened: impl Fn() + 'static,
    ) -> Result<(), String> {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?.0;
        let data = Box::into_raw(Box::new(Box::new(opened) as Opened));
        // Safety: a window of this thread; `on_message` frees `data` when
        // the window goes.
        if unsafe { SetWindowSubclass(hwnd, Some(on_message), ID, data as usize) } == 0 {
            // Safety: nothing else has it.
            drop(unsafe { Box::from_raw(data) });
            return Err("SetWindowSubclass failed".into());
        }
        Ok(())
    }

    unsafe extern "system" fn on_message(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _id: usize,
        data: usize,
    ) -> LRESULT {
        let opened = data as *mut Opened;
        match message {
            // wParam: whether it's a right-click menu.
            WM_ENTERMENULOOP if wparam == 0 => unsafe { (*opened)() },
            WM_NCDESTROY => unsafe {
                RemoveWindowSubclass(hwnd, Some(on_message), ID);
                drop(Box::from_raw(opened));
            },
            _ => {}
        }
        unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
    }
}

#[cfg(target_os = "linux")]
pub use os::find_bar;

#[cfg(target_os = "linux")]
mod os {
    use std::rc::Rc;

    use gtk::prelude::*;
    use tauri::{Runtime, WebviewWindow};

    /// Each menu of the window's GTK menu bar is mapped when it opens.
    pub fn watch<R: Runtime>(
        window: &WebviewWindow<R>,
        opened: impl Fn() + 'static,
    ) -> Result<(), String> {
        let window = window.gtk_window().map_err(|e| e.to_string())?;
        let bar = find_bar(window.upcast_ref()).ok_or("the window has no menu bar")?;
        let opened = Rc::new(opened);
        for item in bar.children() {
            let menu = item
                .downcast_ref::<gtk::MenuItem>()
                .and_then(|i| i.submenu());
            if let Some(menu) = menu {
                let opened = opened.clone();
                menu.connect_map(move |_| opened());
            }
        }
        Ok(())
    }

    /// The menu bar in a window.
    pub fn find_bar(widget: &gtk::Widget) -> Option<gtk::MenuBar> {
        if let Some(bar) = widget.downcast_ref::<gtk::MenuBar>() {
            return Some(bar.clone());
        }
        let container = widget.downcast_ref::<gtk::Container>()?;
        container.children().iter().find_map(find_bar)
    }
}

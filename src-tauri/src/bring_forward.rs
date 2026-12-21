//! Brings one of our windows to the front and gives it the keyboard.

use tauri::{Runtime, WebviewWindow};

/// Brings a window forward, as `set_focus` does. On Linux with X11, with the
/// time of the request: Tauri sends none, which GNOME takes for an app
/// pushing itself forward, so the window stayed behind and a banner said
/// "Logix IDE is ready" (the user's report, 2026-12-20). On Wayland the
/// desktop decides, and may still show the banner.
pub fn bring_forward<R: Runtime>(window: &WebviewWindow<R>) -> tauri::Result<()> {
    #[cfg(target_os = "linux")]
    {
        let target = window.clone();
        // GTK works on the main thread only.
        window.run_on_main_thread(move || {
            if !x11_present(&target) {
                let _ = target.set_focus();
            }
        })
    }
    #[cfg(not(target_os = "linux"))]
    window.set_focus()
}

/// Presents the window with the X server's time now; false when it isn't an
/// X11 window or isn't shown yet.
#[cfg(target_os = "linux")]
fn x11_present<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    use gtk::{gdk, prelude::*};

    let Ok(window) = window.gtk_window() else {
        return false;
    };
    let Some(surface) = window.window() else {
        return false;
    };
    let Some(x11) = surface.downcast_ref::<gdkx11::X11Window>() else {
        return false;
    };
    // x11_get_server_time waits for a property change of the window, so it
    // must ask for those.
    surface.set_events(surface.events() | gdk::EventMask::PROPERTY_CHANGE_MASK);
    window.present_with_time(gdkx11::functions::x11_get_server_time(x11));
    true
}

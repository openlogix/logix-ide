//! Cut, Copy and Paste of the Edit menu and the editor's right-click menu.
//!
//! On macOS and Windows they are the system's own items. On Linux the menu
//! library (muda) carries its items out by sending the window in front a
//! made-up key press (Ctrl+C, through libxdo), and nothing was copied (the
//! user's report, 2026-12-21). There they are Logix IDE's own items, which
//! ask the web view for the editing command, as its own right-click menu
//! would. The keys themselves (Ctrl+C) never go through the menu: the web
//! view handles them, and the Serial Monitor sends Ctrl+C to the board.

#[cfg(not(target_os = "linux"))]
use tauri::{
    menu::{MenuItemKind, PredefinedMenuItem},
    Manager, Runtime,
};

/// Cut, Copy and Paste, in this order.
#[cfg(not(target_os = "linux"))]
pub fn items<R: Runtime, M: Manager<R>>(app: &M) -> tauri::Result<[MenuItemKind<R>; 3]> {
    Ok([
        MenuItemKind::Predefined(PredefinedMenuItem::cut(app, None)?),
        MenuItemKind::Predefined(PredefinedMenuItem::copy(app, None)?),
        MenuItemKind::Predefined(PredefinedMenuItem::paste(app, None)?),
    ])
}

#[cfg(target_os = "linux")]
pub use linux::{items, run, show_shortcuts, show_shortcuts_soon};

#[cfg(target_os = "linux")]
mod linux {
    use gtk::gdk::{keys::constants as key, keys::Key, ModifierType};
    use gtk::prelude::*;
    use tauri::menu::{MenuItemBuilder, MenuItemKind};
    use tauri::{AppHandle, Manager, Runtime};
    use webkit2gtk::WebViewExt;

    /// Each item's ID, its text, and WebKit's name for the command.
    const COMMANDS: [(&str, &str, &str); 3] = [
        ("edit-cut", "Cut", "Cut"),
        ("edit-copy", "Copy", "Copy"),
        ("edit-paste", "Paste", "Paste"),
    ];

    /// Without accelerators: with one, the menu bar would take the keys
    /// from the page.
    pub fn items<R: Runtime, M: Manager<R>>(app: &M) -> tauri::Result<[MenuItemKind<R>; 3]> {
        let item = |(id, text, _): (&str, &str, &str)| {
            MenuItemBuilder::with_id(id, text)
                .build(app)
                .map(MenuItemKind::MenuItem)
        };
        Ok([item(COMMANDS[0])?, item(COMMANDS[1])?, item(COMMANDS[2])?])
    }

    /// Carries out the item with this ID in the main window's page. False
    /// when it isn't one of these.
    pub fn run<R: Runtime>(app: &AppHandle<R>, id: &str) -> bool {
        let Some((_, _, command)) = COMMANDS.iter().find(|(i, _, _)| *i == id) else {
            return false;
        };
        if let Some(window) = app.get_webview_window("main") {
            let done = window.with_webview(move |view| {
                view.inner().execute_editing_command(command);
            });
            if let Err(e) = done {
                crate::log!("Can't {command}: {e}");
            }
        }
        true
    }

    /// The items' texts and their shortcuts.
    const SHORTCUTS: [(&str, Key, ModifierType); 9] = [
        ("Go to Definition", key::F12, ModifierType::empty()),
        ("Go Back", key::Left, ModifierType::MOD1_MASK),
        ("Go Forward", key::Right, ModifierType::MOD1_MASK),
        ("Cut", key::x, ModifierType::CONTROL_MASK),
        ("Copy", key::c, ModifierType::CONTROL_MASK),
        ("Paste", key::v, ModifierType::CONTROL_MASK),
        ("Select All", key::a, ModifierType::CONTROL_MASK),
        ("Comment/Uncomment", key::slash, ModifierType::CONTROL_MASK),
        ("Auto Format", key::t, ModifierType::CONTROL_MASK),
    ];

    /// Shows these items' shortcuts in the menu bar and the open right-click
    /// menu, for the eye only: Cut, Copy and Paste have none of their own,
    /// and the menu library shows none in right-click menus. Call it on the
    /// main thread once the menu is there (each menu is a window of GTK's).
    pub fn show_shortcuts() {
        for window in gtk::Window::list_toplevels() {
            let menu = window
                .downcast_ref::<gtk::Bin>()
                .and_then(|w| w.child())
                .and_then(|c| c.downcast::<gtk::Menu>().ok());
            for item in menu.iter().flat_map(|m| m.children()) {
                let Some(item) = item.downcast_ref::<gtk::MenuItem>() else {
                    continue;
                };
                let text = item.label();
                let shortcut = SHORTCUTS
                    .iter()
                    .find(|(t, _, _)| text.as_deref() == Some(*t));
                let label = item
                    .child()
                    .and_then(|c| c.downcast::<gtk::AccelLabel>().ok());
                if let (Some((_, key, mods)), Some(label)) = (shortcut, label) {
                    label.set_accel(**key, *mods);
                }
            }
        }
    }

    /// `show_shortcuts` for a right-click menu about to be shown: showing it
    /// waits for the choice, with GTK running.
    pub fn show_shortcuts_soon() {
        gtk::glib::idle_add_once(show_shortcuts);
    }
}

//! The app test's control of the real app (`scripts/test-app.sh`,
//! `ui/app-test/`), only with the `test-control` feature.

#[cfg(not(debug_assertions))]
compile_error!("test-control is for development builds only, never a release");

/// Adds the WebDriver server, on 127.0.0.1 only, whose port
/// `TAURI_WEBDRIVER_PORT` gives.
pub fn add(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    let builder = builder
        .plugin(tauri_plugin_webdriver::init())
        .plugin(menu_items());
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(keep_going());
    builder
}

/// Keeps the copy from ever becoming the app in front (macOS's "prohibited"
/// policy), so it never takes the keyboard from the app the person types in
/// meanwhile, whose letters would end up in the test. Before the app runs,
/// since it comes to the front as it starts.
#[cfg(target_os = "macos")]
pub fn stay_behind(app: &mut tauri::App) {
    app.set_activation_policy(tauri::ActivationPolicy::Prohibited);
}

/// Keeps the windows working behind others:
///
/// - Its pages are told they have the focus, since Logix IDE looks for boards
///   and ports only then.
/// - They keep drawing. macOS stops a page's drawing and timers while other
///   windows cover it, and then the pictures are wrong (the editor's line
///   numbers beside the wrong lines). WebKit's own switch for tests keeps
///   them going.
#[cfg(target_os = "macos")]
fn keep_going() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use objc2::{msg_send, runtime::AnyObject, sel};
    tauri::plugin::Builder::new("test-control")
        .js_init_script("document.hasFocus = () => true;")
        .on_webview_ready(|webview| {
            let _ = webview.with_webview(|w| {
                // SAFETY: `inner` is the window's WKWebView, on the main
                // thread; the method, which isn't public, is called only if
                // it's there, and takes a BOOL.
                unsafe {
                    let view = &*w.inner().cast::<AnyObject>();
                    let there: bool = msg_send![view, respondsToSelector: sel!(_setWindowOcclusionDetectionEnabled:)];
                    if there {
                        let _: () = msg_send![view, _setWindowOcclusionDetectionEnabled: false];
                    } else {
                        crate::log!("Test control: a covered window stops drawing");
                    }
                }
            });
        })
        .build()
}

/// A `test-menu` event chooses the menu item it names, as a click on it in
/// the menu bar does: through `menu::on_event`, so a test notices an item
/// nothing handles, and not when it's greyed out.
fn menu_items() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    use tauri::{Listener, Manager};
    tauri::plugin::Builder::new("test-menu")
        .setup(|app, _| {
            let handle = app.clone();
            app.listen("test-menu", move |event| {
                let Ok(id) = serde_json::from_str::<String>(event.payload()) else {
                    return;
                };
                let app = handle.clone();
                let _ = handle.run_on_main_thread(move || {
                    let state = app.state::<crate::AppState>();
                    let enabled = crate::menu::is_enabled(&id, &state.menu_state.lock().unwrap());
                    if enabled {
                        crate::menu::on_event(&app, &id);
                    } else {
                        crate::log!("Test control: the menu item {id} is greyed out");
                    }
                });
            });
            Ok(())
        })
        .build()
}

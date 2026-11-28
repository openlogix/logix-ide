//! Settings every Logix IDE window's web view gets: each window builder
//! (the main window, Logix Waveforms, Logix Diagram and the Debugger)
//! passes its builder through `configure`.
//!
//! macOS: Writing Tools (Apple Intelligence's Proofread, Rewrite,
//! Summary and so on, with their small blue icon in text fields) are off,
//! since every text in Logix IDE is code or a value, which they rewrite
//! as prose (the user's request, 2026-11-28). WebKit reads the setting
//! only when it creates a web view, so each window gets a configuration
//! of its own with it set. macOS before 15 has no Writing Tools and no
//! setting: the configuration is then the default one.

use tauri::{Runtime, WebviewWindowBuilder};

/// `builder` with Logix IDE's web view settings. Call it on the main
/// thread, where windows are built.
pub fn configure<'a, R: Runtime, M: tauri::Manager<R>>(
    builder: WebviewWindowBuilder<'a, R, M>,
) -> WebviewWindowBuilder<'a, R, M> {
    #[cfg(target_os = "macos")]
    {
        if let Some(config) = macos::configuration() {
            return builder.with_webview_configuration(config);
        }
    }
    builder
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2::rc::Retained;
    use objc2::runtime::NSObjectProtocol;
    use objc2::{msg_send, sel, MainThreadMarker};
    use objc2_web_kit::WKWebViewConfiguration;

    /// `NSWritingToolsBehaviorNone` (AppKit's `NSWritingToolsBehavior`).
    const WRITING_TOOLS_NONE: isize = -1;

    /// A new web view configuration with Writing Tools off, or None off
    /// the main thread (WebKit's objects are made only there).
    pub fn configuration() -> Option<Retained<WKWebViewConfiguration>> {
        let Some(mtm) = MainThreadMarker::new() else {
            crate::log!("Web view settings skipped: not on the main thread");
            return None;
        };
        // Safety: on the main thread, as `mtm` proves.
        let config = unsafe { WKWebViewConfiguration::new(mtm) };
        // macOS 15 and later.
        if config.respondsToSelector(sel!(setWritingToolsBehavior:)) {
            // Safety: the selector exists and takes an NSInteger.
            let _: () = unsafe { msg_send![&*config, setWritingToolsBehavior: WRITING_TOOLS_NONE] };
        }
        Some(config)
    }
}

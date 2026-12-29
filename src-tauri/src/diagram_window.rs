//! The Diagram window (Project > Show Project Diagram): Logix Engine's diagram page
//! (`diagram` tool, `diagram/diagram.html`) in a window of its own, one per
//! project, movable, resizable and not modal, so the user keeps working
//! while it's open. It's redrawn after each Verify.
//!
//! The page is the engine's, as is: self-contained, with every module,
//! drill-down, pan, zoom and hover. Logix IDE keeps it in memory and serves
//! it on the `logix-diagram` scheme (the build folder is cleared before
//! each task, so the file doesn't last). The page gets no Tauri access: it
//! asks through the page contract, `window.logixHost` (`page_host.rs`,
//! shared with the Waveforms window), which `serve` answers: a block's
//! source line (`openSource`) becomes a `diagram-open-source` event to the
//! main window, only for a file of the project, and Export's images
//! (`saveAs`) go through a save dialog. Until 2026-11-22 a click navigated
//! to a `logix-open-source:` address that this window cancelled, and Export
//! couldn't save.
//!
//! A diagram stops some levels below its first module. There the page
//! offers a diagram that starts at the deeper module (`openDiagram`; the
//! user's request, 2026-12-21): the main window runs the task
//! (`diagram-request`) and the new diagram takes this one's place, with a
//! link back. The one it came from is kept, so going back is at once, until
//! Verify draws the shown one again: the kept ones are then out of date and
//! are drawn again on the way back.

use std::collections::{BTreeMap, HashMap};
use std::hash::{Hash, Hasher};
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::bring_forward::bring_forward;
use crate::help::Screen;
use crate::page_host::{self, Call, Request};

/// The scheme the pages are served on.
pub const SCHEME: &str = "logix-diagram";
/// Window labels start with this.
pub const LABEL_PREFIX: &str = "diagram-";

/// A window's page and what it may open.
struct Page {
    html: String,
    /// The project's key, as the UI knows it.
    key: String,
    /// The project's file names: the only files a click may open.
    files: Vec<String>,
    /// The module the diagram starts at, when it isn't the top module.
    module: Option<String>,
    title: String,
    /// The diagrams this one was opened from, the first one first.
    back: Vec<Kept>,
    /// The diagram the page asked for, being prepared.
    asked: Option<Asked>,
    /// Verify is drawing this diagram again.
    redrawing: bool,
    /// A Code Wizard's module, drawn on its own (Diagram on the Code Wizards
    /// page): Verify doesn't draw it again, since the project's files may
    /// not have it (turned off) or give its parameters no value.
    alone: bool,
}

/// A diagram another one was opened from.
struct Kept {
    module: Option<String>,
    title: String,
    /// Its page, while it's up to date.
    html: Option<String>,
    /// Where it was, `#main/usb`.
    at: String,
}

struct Asked {
    module: Option<String>,
    at: String,
}

/// How a new page takes the place of the one shown.
#[derive(Debug, PartialEq)]
enum Change {
    /// The same diagram, drawn again: stay where it is.
    Reload,
    /// Another diagram: its address after the window's, `?from=main#uart`.
    Go(String),
}

impl Page {
    /// The page asks for the diagram of `module`: true when it's the kept
    /// one it came from, now in place; else it has to be drawn.
    fn ask(&mut self, module: Option<String>, at: String) -> bool {
        // Not while Verify is drawing: that page belongs to this diagram.
        if !self.redrawing && self.back.last().is_some_and(|k| k.module == module) {
            if let Some(html) = self.back.last_mut().and_then(|k| k.html.take()) {
                let kept = self.back.pop().expect("the last one");
                self.html = html;
                self.module = kept.module;
                self.title = kept.title;
                return true;
            }
        }
        self.asked = Some(Asked { module, at });
        false
    }

    /// Puts a newly drawn page in place. `opening`: Show Project Diagram or the
    /// page's own request, not Verify's.
    fn put(
        &mut self,
        html: String,
        files: Vec<String>,
        module: Option<String>,
        title: String,
        opening: bool,
    ) -> Change {
        let asked = self.asked.take();
        self.files = files;
        self.redrawing = false;
        let same = self.module == module;
        let mut at = String::new();
        if !same && asked.as_ref().is_some_and(|a| a.module == module) {
            if self.back.last().is_some_and(|k| k.module == module) {
                // Back to a diagram that was out of date.
                at = self.back.pop().expect("the last one").at;
            } else {
                self.back.push(Kept {
                    module: self.module.take(),
                    title: std::mem::take(&mut self.title),
                    html: Some(std::mem::take(&mut self.html)),
                    at: asked.map(|a| a.at).unwrap_or_default(),
                });
            }
        } else if !same {
            self.back.clear();
        } else if !opening {
            for kept in &mut self.back {
                kept.html = None;
            }
        }
        self.html = html;
        self.module = module;
        self.title = title;
        if same {
            Change::Reload
        } else {
            Change::Go(self.address(&at))
        }
    }

    /// The shown diagram's address after the window's: the diagram it was
    /// opened from, and the place `at` in it.
    fn address(&self, at: &str) -> String {
        let from = self.back.last().map(|k| {
            let from = k.module.as_deref().unwrap_or("main");
            let q = tauri::Url::parse_with_params("x://x", [("from", from)]);
            format!(
                "?{}",
                q.ok()
                    .and_then(|u| u.query().map(String::from))
                    .unwrap_or_default()
            )
        });
        let at = if at.starts_with('#') { at } else { "" };
        format!("{}{at}", from.unwrap_or_default())
    }
}

static PAGES: Mutex<Option<HashMap<String, Page>>> = Mutex::new(None);

/// The window's label for a project: one window per project.
pub fn label(key: &str) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    key.hash(&mut h);
    format!("{LABEL_PREFIX}{:016x}", h.finish())
}

/// Whether the project's Diagram window is open.
pub fn is_open(app: &AppHandle, key: &str) -> bool {
    app.get_webview_window(&label(key)).is_some()
}

/// Whether the project's window shows a Code Wizard's module on its own.
pub fn is_alone(key: &str) -> bool {
    let pages = PAGES.lock().unwrap();
    pages
        .as_ref()
        .and_then(|p| p.get(&label(key)))
        .is_some_and(|p| p.alone)
}

/// A module for the window's title, with the example values it's drawn with:
/// "clock_divider (example DIVISOR = 1000)".
pub fn with_examples(module: &str, parameters: &BTreeMap<String, String>) -> String {
    if parameters.is_empty() {
        return module.to_string();
    }
    let list: Vec<String> = parameters
        .iter()
        .map(|(name, value)| format!("{name} = {value}"))
        .collect();
    format!("{module} (example {})", list.join(", "))
}

/// The page's address.
fn page_url(label: &str) -> String {
    if cfg!(windows) {
        format!("http://{SCHEME}.localhost/{label}")
    } else {
        format!("{SCHEME}://localhost/{label}")
    }
}

/// The module the project's diagram starts at, when it isn't the top
/// module: Verify draws the same one again.
pub fn module(key: &str) -> Option<String> {
    module_of(&label(key))
}

fn module_of(label: &str) -> Option<String> {
    PAGES.lock().unwrap().as_ref()?.get(label)?.module.clone()
}

/// Verify starts (or ended) drawing the project's open diagram again.
pub fn set_redrawing(key: &str, redrawing: bool) {
    if let Some(page) = PAGES
        .lock()
        .unwrap()
        .as_mut()
        .and_then(|p| p.get_mut(&label(key)))
    {
        page.redrawing = redrawing;
    }
}

/// What the main window gets when the page asks for the diagram of another
/// module, or (None) to stop preparing it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct DiagramRequest {
    pub key: String,
    pub module: Option<String>,
}

/// The diagram the page asked for ended without a new page: canceled, or
/// with a problem. The page goes back to what it showed.
pub fn ended(app: &AppHandle, key: &str, problem: Option<&str>) {
    let label = label(key);
    let asked = PAGES
        .lock()
        .unwrap()
        .as_mut()
        .and_then(|p| p.get_mut(&label))
        .and_then(|p| p.asked.take());
    if let (Some(_), Some(window)) = (asked, app.get_webview_window(&label)) {
        let message = serde_json::json!({ "type": "logix-diagram:prepared", "problem": problem });
        let _ = window.eval(format!("window.postMessage({message}, '*')"));
    }
}

/// What the main window gets when the user clicks a block.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSource {
    pub key: String,
    pub file: String,
    pub line: u32,
}

/// Shows the project's diagram: opens its window, or updates the open one.
/// `module` is the module the diagram starts at (None: the top module); a
/// diagram from the same module reloads in place, staying on the module it
/// shows, and one the page asked for keeps this one for the way back.
/// `opening` (Show Project Diagram, not Verify) brings the window to the front,
/// unless its page asked: the user may have gone on to other work. `alone`:
/// a Code Wizard's module on its own.
#[allow(clippy::too_many_arguments)]
pub fn show(
    app: &AppHandle,
    key: &str,
    title: &str,
    html: String,
    files: Vec<String>,
    module: Option<&str>,
    opening: bool,
    alone: bool,
) -> tauri::Result<()> {
    let label = label(key);
    let module = module.filter(|m| *m != "main").map(str::to_string);
    if let Some(window) = app.get_webview_window(&label) {
        let mut pages = PAGES.lock().unwrap();
        if let Some(page) = pages.get_or_insert_with(HashMap::new).get_mut(&label) {
            if !opening && page.module != module {
                // Verify's page of a diagram no longer shown.
                page.redrawing = false;
                return Ok(());
            }
            let asked = page.asked.is_some();
            let change = page.put(html, files, module, title.to_string(), opening);
            page.alone = alone;
            drop(pages);
            window.set_title(title)?;
            match change {
                Change::Reload => window.eval("location.reload()")?,
                Change::Go(to) => go(&window, &label, &to)?,
            }
            if opening && !asked {
                window.unminimize()?;
                bring_forward(&window)?;
            }
            return Ok(());
        }
    }
    if !opening {
        return Ok(()); // Closed while Verify was drawing it.
    }
    PAGES
        .lock()
        .unwrap()
        .get_or_insert_with(HashMap::new)
        .insert(
            label.clone(),
            Page {
                html,
                key: key.to_string(),
                files,
                module,
                title: title.to_string(),
                back: Vec::new(),
                asked: None,
                redrawing: false,
                alone,
            },
        );
    let url = page_url(&label).parse().expect("a valid URL");
    // Over the main window, sticking out past it (window_place.rs).
    let place = crate::window_place::beside_main(app, 1000.0, 700.0, crate::window_place::DIAGRAM);
    let window = crate::window_place::at(
        place,
        crate::web_view::configure(WebviewWindowBuilder::new(
            app,
            &label,
            WebviewUrl::CustomProtocol(url),
        )),
    )
    .title(title)
    .inner_size(1000.0, 700.0)
    .min_inner_size(480.0, 320.0)
    .initialization_script(page_host::script(&["openDiagram"]))
    .on_navigation(|url| {
        url.scheme() == SCHEME || url.host_str() == Some(&format!("{SCHEME}.localhost"))
    })
    .build()?;
    crate::commands::apply_stored_window_preferences(&window);
    crate::menu::update_windows(app, None);
    Ok(())
}

/// Shows the window's page at `to`, its address after the window's.
fn go(window: &tauri::WebviewWindow, label: &str, to: &str) -> tauri::Result<()> {
    window.navigate(
        format!("{}{to}", page_url(label))
            .parse()
            .expect("a valid URL"),
    )
}

/// `openDiagram`: back to the diagram this one was opened from, when it's
/// kept; else the main window draws it.
fn open_diagram(app: &AppHandle, label: &str, module: String, at: String) {
    crate::log!("Diagram: open the diagram of {module}");
    let mut pages = PAGES.lock().unwrap();
    let Some(page) = pages.as_mut().and_then(|p| p.get_mut(label)) else {
        return;
    };
    let asked = Some(module.clone()).filter(|m| m != "main");
    let kept_at = page.back.last().map(|k| k.at.clone()).unwrap_or_default();
    if !page.ask(asked, at) {
        let key = page.key.clone();
        drop(pages);
        request_diagram(app, key, Some(module));
        return;
    }
    let (title, to) = (page.title.clone(), page.address(&kept_at));
    drop(pages);
    // Window calls run on the main thread, out of the page's own request.
    let (handle, label) = (app.clone(), label.to_string());
    let _ = app.run_on_main_thread(move || {
        if let Some(window) = handle.get_webview_window(&label) {
            let _ = window.set_title(&title);
            let _ = go(&window, &label, &to);
        }
    });
}

fn request_diagram(app: &AppHandle, key: String, module: Option<String>) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.emit("diagram-request", DiagramRequest { key, module });
    }
}

/// A window's page, by its label.
fn page_html(label: &str) -> Option<String> {
    PAGES
        .lock()
        .unwrap()
        .as_ref()
        .and_then(|p| p.get(label).map(|page| page.html.clone()))
}

/// The scheme's handler: a window's page (GET), or what its page asks
/// through `window.logixHost` (POST to `/<label>/<call>`, `page_host.rs`).
pub fn serve(app: &AppHandle, path: &str, body: &[u8]) -> tauri::http::Response<Vec<u8>> {
    let (label, what) = match page_host::request(path) {
        Request::Page(label) => {
            return match page_html(label) {
                Some(h) => page_host::respond(200, h.into_bytes()),
                None => page_host::respond(404, b"No diagram.".to_vec()),
            };
        }
        Request::Call(label, what) => (label, what),
    };
    let page = PAGES
        .lock()
        .unwrap()
        .as_ref()
        .and_then(|p| p.get(label))
        .map(|p| (p.key.clone(), p.files.clone()));
    let Some((key, files)) = page else {
        return page_host::respond(404, Vec::new());
    };
    match page_host::call(what, body) {
        Ok(Call::OpenSource { file, line }) if files.contains(&file) => {
            crate::log!("Diagram: open {file}:{line}");
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.emit("diagram-open-source", OpenSource { key, file, line });
                let _ = bring_forward(&main);
            }
        }
        Ok(Call::OpenSource { .. }) => {
            crate::log!("Diagram: ignored a request to open a file outside the project")
        }
        Ok(Call::SaveAs { name, mime, data }) => {
            page_host::save_as(app, label, "Diagram", &name, &mime, &data)
        }
        Ok(Call::OpenUrl(url)) => page_host::open_url("Diagram", &url),
        Ok(Call::OpenHelp) => page_host::open_url("Diagram", &Screen::Diagram.url()),
        Ok(Call::OpenDiagram { module, at }) => open_diagram(app, label, module, at),
        Ok(Call::CancelDiagram) => request_diagram(app, key, None),
        // The engine declares no file for the diagram page.
        Ok(Call::WriteDeclared { id, .. }) => {
            crate::log!("Diagram: ignored a write of {id:?}, which isn't declared")
        }
        Err(e) => crate::log!("Diagram: ignored a request: {e}"),
    }
    page_host::respond(204, Vec::new())
}

/// Every open Diagram window.
pub fn windows(app: &AppHandle) -> Vec<tauri::WebviewWindow> {
    app.webview_windows()
        .into_iter()
        .filter(|(l, _)| l.starts_with(LABEL_PREFIX))
        .map(|(_, w)| w)
        .collect()
}

/// Whether a window is a Diagram window.
pub fn is_diagram(label: &str) -> bool {
    label.starts_with(LABEL_PREFIX)
}

/// Forgets a closed window's page, and stops preparing the diagram it asked
/// for, which would open the window again.
pub fn closed(app: &AppHandle, label: &str) {
    if let Some(page) = forget(label).filter(|p| p.asked.is_some()) {
        request_diagram(app, page.key, None);
    }
}

fn forget(label: &str) -> Option<Page> {
    PAGES.lock().unwrap().as_mut()?.remove(label)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_window_per_project() {
        assert_eq!(label("/a/proj"), label("/a/proj"));
        assert_ne!(label("/a/proj"), label("/a/other"));
        assert!(label("x").starts_with("diagram-"));
        // Tauri's labels: letters, digits, -, /, :, _.
        assert!(label("a b/ü")
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-'));
    }

    fn page(html: &str, module: Option<&str>) -> Page {
        Page {
            html: html.into(),
            key: "k".into(),
            files: vec![],
            module: module.map(String::from),
            title: format!("{module:?}"),
            back: vec![],
            asked: None,
            redrawing: false,
            alone: false,
        }
    }

    fn put(p: &mut Page, html: &str, module: Option<&str>, opening: bool) -> Change {
        let module = module.map(String::from);
        let title = format!("{module:?}");
        p.put(html.into(), vec![], module, title, opening)
    }

    #[test]
    fn a_deeper_diagram_goes_back_to_the_one_it_came_from() {
        let mut p = page("main 1", None);
        // Create diagram of usb, then of sie from there.
        assert!(!p.ask(Some("usb".into()), "#main/top".into()));
        assert_eq!(
            put(&mut p, "usb 1", Some("usb"), true),
            Change::Go("?from=main".into())
        );
        assert!(!p.ask(Some("sie".into()), "#usb/rx".into()));
        assert_eq!(
            put(&mut p, "sie 1", Some("sie"), true),
            Change::Go("?from=usb".into())
        );
        // Back at once, with its title and its own way back.
        assert!(p.ask(Some("usb".into()), "#sie".into()));
        assert_eq!(
            (p.html.as_str(), p.title.as_str()),
            ("usb 1", r#"Some("usb")"#)
        );
        assert_eq!(p.address("#usb/rx"), "?from=main#usb/rx");
        // Verify draws usb again: main is out of date, so it's drawn again
        // on the way back, where it was.
        assert_eq!(put(&mut p, "usb 2", Some("usb"), false), Change::Reload);
        assert!(!p.ask(None, "#usb".into()));
        assert_eq!(
            put(&mut p, "main 2", None, true),
            Change::Go("#main/top".into())
        );
        assert!(p.back.is_empty() && p.asked.is_none());
    }

    #[test]
    fn show_diagram_of_another_module_has_no_way_back() {
        let mut p = page("main", None);
        assert!(!p.ask(Some("usb".into()), "#main".into()));
        put(&mut p, "usb", Some("usb"), true);
        assert_eq!(
            put(&mut p, "alu", Some("alu"), true),
            Change::Go(String::new())
        );
        assert!(p.back.is_empty());
    }

    #[test]
    fn no_way_back_at_once_while_verify_draws_the_diagram() {
        let mut p = page("main", None);
        assert!(!p.ask(Some("usb".into()), "#main".into()));
        put(&mut p, "usb", Some("usb"), true);
        p.redrawing = true;
        assert!(!p.ask(None, "#usb".into()));
        assert_eq!(p.html, "usb");
    }

    #[test]
    fn the_title_says_the_example_values() {
        assert_eq!(with_examples("pll", &BTreeMap::new()), "pll");
        let values = [("WIDTH", "8"), ("DEPTH", "16")].map(|(n, v)| (n.into(), v.into()));
        assert_eq!(
            with_examples("fifo", &values.into()),
            "fifo (example DEPTH = 16, WIDTH = 8)"
        );
    }

    #[test]
    fn pages_are_served_by_window() {
        PAGES
            .lock()
            .unwrap()
            .get_or_insert_with(HashMap::new)
            .insert("diagram-test".into(), page("<html>ok</html>", Some("alu")));
        assert_eq!(module_of("diagram-test"), Some("alu".into()));
        assert_eq!(
            page_html("diagram-test").as_deref(),
            Some("<html>ok</html>")
        );
        assert_eq!(page_html("diagram-none"), None);
        forget("diagram-test");
        assert_eq!(page_html("diagram-test"), None);
        // WebView2 serves custom schemes as http://<scheme>.localhost/.
        let expected = if cfg!(windows) {
            "http://logix-diagram.localhost/diagram-1"
        } else {
            "logix-diagram://localhost/diagram-1"
        };
        assert_eq!(page_url("diagram-1"), expected);
    }
}

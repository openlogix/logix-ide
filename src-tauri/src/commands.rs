//! Tauri commands: the backend side of the UI<->backend interface.
//! Each command here has a typed wrapper in `src/lib/backend.ts`.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;

use anyhow::{anyhow, Context};
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};

use crate::build_settings::BuildSettings;
use crate::engine::{self, debug::EditError};
use crate::examples;
use crate::outcome;
use crate::project::{self, ProjectFile};
use crate::setup_events::{SetupEvent, SetupStage};
use crate::{
    build_dir, debug_file, debug_window, diagram_window, newer, platform, settings, wave_window,
    AppState, Catalog,
};

/// An error for the UI: `message` is short plain language for the user,
/// `details` is the full technical chain for the console.
#[derive(Debug, Serialize)]
pub struct UserError {
    message: String,
    details: String,
}

impl From<anyhow::Error> for UserError {
    fn from(e: anyhow::Error) -> Self {
        // Every error the user sees is in the log too, with its details.
        crate::log!("Error: {e:#}");
        // An engine error for people (the driver tools): its own message
        // and details, which the UI shows apart.
        if let Some(f) = e.downcast_ref::<engine::ToolFailure>() {
            return UserError {
                message: f.message.clone(),
                details: f.details.clone(),
            };
        }
        UserError {
            message: e.to_string(),
            details: format!("{e:#}"),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    name: String,
    version: String,
    platform: String,
    platform_supported: bool,
}

#[tauri::command]
pub fn app_info(app: tauri::AppHandle) -> AppInfo {
    let pkg = app.package_info();
    let current = platform::current();
    AppInfo {
        name: pkg.name.clone(),
        version: crate::version::APP_VERSION.to_string(),
        platform: current.map_or("unknown", |p| p.id()).to_string(),
        platform_supported: current.is_some_and(|p| p.is_implemented()),
    }
}

/// Help > System Info: Logix IDE's facts, the developer settings, and the
/// version tree with the engine's own under it (`get_engine_info`, called
/// now, so it shows what's in place), as `system_info.rs` builds it.
#[tauri::command]
pub async fn system_info(
    state: State<'_, AppState>,
) -> Result<crate::system_info::SystemInfo, UserError> {
    use crate::system_info as info;
    // Setup holds the lock while it runs (then there's no engine yet), and an
    // update check briefly: wait a little for it, then say it isn't running.
    let running = tokio::time::timeout(std::time::Duration::from_secs(3), state.engine.lock())
        .await
        .ok()
        .and_then(|slot| slot.clone());
    let engine_part = info::engine_part_from(running.as_deref()).await;
    Ok(info::build(
        crate::version::APP_VERSION,
        crate::version::APP_COMMIT,
        info::Host {
            os: &info::os_line(platform::current(), &engine_part),
            package: platform::linux_package().as_deref(),
        },
        crate::logging::current_file().as_deref(),
        engine::in_use().as_ref(),
        engine_part,
        info::ide_developer_settings(),
    ))
}

/// Deletes old log session folders in `~/.logix/ide/logs` with the engine's
/// `clean_logs` tool, keeping this session's. Best effort: a failure is only
/// logged.
async fn clean_logs(engine: &engine::Engine) {
    let (Some(dir), Some(session)) = (crate::logging::dir(), crate::logging::session()) else {
        return;
    };
    let args = serde_json::json!({
        "logs_folder": dir.display().to_string(),
        "keep": [session.display().to_string()],
    });
    match engine.call("clean_logs", args, None).await {
        Ok(Ok(out)) => {
            let n = out["deleted"].as_array().map_or(0, Vec::len);
            if n > 0 {
                crate::log!("Deleted {n} old log session folders");
            }
        }
        Ok(Err(e)) => crate::log!(
            "Can't clean the logs: {}",
            e["message"].as_str().unwrap_or("no message")
        ),
        Err(e) => crate::log!("Can't clean the logs: {e:#}"),
    }
}

/// What Check for Updates found.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdatesFound {
    /// What changed, one line each, or a line saying everything is up to
    /// date; empty when only a newer Logix IDE was found.
    changes: Vec<String>,
    /// A newer Logix IDE on this build's channel, for the output and the
    /// banner.
    newer: Option<newer::Notice>,
}

/// Help > Check for Updates: reads Logix IDE's remote config now and
/// switches to a new engine release if it names one, then has the engine
/// check its own packages (`check_updates`), with the progress in the
/// console, then looks for a newer Logix IDE, which it only reports.
/// Returns what changed, one line each, and the newer Logix IDE, if any; a
/// line saying everything is up to date when there's neither. Waits for a
/// running task to finish.
#[tauri::command]
pub async fn check_for_updates(
    app: AppHandle,
    state: State<'_, AppState>,
    on_progress: Channel<outcome::TaskEvent>,
) -> Result<UpdatesFound, UserError> {
    // What downloads, with its percentage, for the status bar.
    let progress = move |message: String, percent: Option<u32>| {
        let _ = on_progress.send(outcome::TaskEvent::Progress { message, percent });
    };
    let _running = state.task.lock().await;
    let log = console_log(&app);
    let mut slot = state.engine.lock().await;
    if slot.is_none() {
        return Err(anyhow!("The FPGA tools aren't ready yet.").into());
    }
    let updated = engine::update_if_due(&log, true, &progress).await?;
    if updated.engine {
        *slot = None;
        let (started, _) = engine::start_engine(|_| {})
            .await
            .context("Couldn't start the new Logix Engine.")?;
        *slot = Some(std::sync::Arc::new(started));
    }
    // New examples or a new engine: the board and example lists may differ.
    let mut lists_changed = updated.engine || !updated.lines.is_empty();
    let mut changes = updated.lines;
    let running = slot.clone().expect("set above");
    drop(slot);
    // The engine's lines when its packages changed (such as a new
    // logix-catalog); none when they're up to date, so the status below is
    // Logix IDE's own, about everything.
    let paused = pause_language_server(&state).await;
    let engine_changes = engine::check_for_updates(&running, log.clone(), progress).await;
    resume_language_server(&app, paused);
    let engine_changes = engine_changes?;
    lists_changed |= !engine_changes.is_empty();
    changes.extend(engine_changes);
    if lists_changed {
        reload_from_engine(&app, &state).await;
    }
    let newer = look_for_newer_ide(log).await;
    if changes.is_empty() && newer.is_none() {
        changes.push("Everything is up to date.".into());
    }
    Ok(UpdatesFound { changes, newer })
}

/// Check for Updates' second part (the website repo's `CLAUDE.md`, Remote
/// updates, A newer version of the product): looks for a newer Logix IDE
/// now, whenever the last look was, and keeps the answer as the daily look
/// does. A newer one shows in the banner again even if it was dismissed:
/// the user asked. Logix IDE never installs itself. A failure (offline, a
/// broken file) is logged and shown in `log`, and isn't an error: the
/// dependencies' part has already run.
async fn look_for_newer_ide(log: impl Fn(String)) -> Option<newer::Notice> {
    let found = async {
        let latest = engine::newer_ide_release().await?;
        let check = newer::Check::found(latest, newer::now());
        let notice = newer::notice(&check, crate::version::APP_VERSION, None, check.at);
        let path = settings::default_path()?;
        let mut s = settings::load(&path);
        s.newer_ide_check = Some(check);
        if notice.is_some() {
            s.newer_ide_dismissed = None;
        }
        settings::save(&path, &s)?;
        anyhow::Ok(notice)
    };
    found.await.unwrap_or_else(|e| {
        crate::log!("Couldn't check for a newer Logix IDE: {e:#}");
        log(format!("Couldn't check for a newer Logix IDE: {e:#}"));
        None
    })
}

/// The newer-version banner (`newer.rs`): a newer Logix IDE on this
/// build's channel, unless the banner was dismissed in the last week. Looks
/// at most once a day; in between, and when it can't look (offline), the
/// last answer is used. Never an error: a failed look is logged.
#[tauri::command]
pub async fn newer_ide_notice() -> Result<Option<newer::Notice>, UserError> {
    let path = settings::default_path()?;
    let now = newer::now();
    if newer::due(settings::load(&path).newer_ide_check.as_ref(), now) {
        match engine::newer_ide_release().await {
            Ok(latest) => {
                // Read again: other settings may have changed meanwhile.
                let mut s = settings::load(&path);
                s.newer_ide_check = Some(newer::Check::found(latest, now));
                settings::save(&path, &s)?;
            }
            Err(e) => crate::log!("Couldn't check for a newer Logix IDE: {e:#}"),
        }
    }
    let s = settings::load(&path);
    Ok(s.newer_ide_check
        .as_ref()
        .and_then(|c| newer::notice(c, crate::version::APP_VERSION, s.newer_ide_dismissed, now)))
}

/// The newer-version banner's x: it stays away for a week.
#[tauri::command]
pub fn dismiss_newer_ide() -> Result<(), UserError> {
    let path = settings::default_path()?;
    let mut s = settings::load(&path);
    s.newer_ide_dismissed = Some(newer::now());
    settings::save(&path, &s)?;
    Ok(())
}

/// The newer-version banner's Download: opens the newer release's page in
/// the browser. The page comes from the last look, never from the UI.
#[tauri::command]
pub fn open_newer_ide_page() -> Result<(), UserError> {
    let check = settings::load(&settings::default_path()?).newer_ide_check;
    let page = check
        .and_then(|c| Some(newer::release_page(&c.repo?, &c.release?)))
        .ok_or_else(|| anyhow!("No newer Logix IDE is known."))?;
    platform::current_implemented()?
        .open_url(&page)
        .context("Couldn't open the release's page.")?;
    Ok(())
}

/// A screen's help button: opens its section of the documentation in the
/// browser.
#[tauri::command]
pub fn open_help(screen: crate::help::Screen) -> Result<(), UserError> {
    platform::current_implemented()?
        .open_url(&screen.url())
        .context("Couldn't open the documentation.")?;
    Ok(())
}

/// Puts text on the clipboard (System Info's Copy).
#[tauri::command]
pub fn copy_text(text: String) -> Result<(), UserError> {
    platform::current_implemented()?
        .copy_text(&text)
        .context("Couldn't copy the text.")?;
    Ok(())
}

/// The clipboard's text, for the Serial Monitor's right-click Paste; empty
/// when it holds none. Off the main thread: on Linux the text may be this
/// app's own, which the main thread must be free to hand over.
#[tauri::command(async)]
pub fn paste_text() -> Result<String, UserError> {
    Ok(platform::current_implemented()?
        .paste_text()
        .context("Couldn't read the clipboard.")?)
}

/// Makes sure Logix Engine and its packages (the FPGA tools) are
/// downloaded and starts it, streaming progress to `on_event`. Safe to call
/// again (e.g. to retry after an error).
#[tauri::command]
pub async fn setup(
    app: AppHandle,
    state: State<'_, AppState>,
    on_event: Channel<SetupEvent>,
) -> Result<(), UserError> {
    let _ = on_event.send(SetupEvent::Stage {
        stage: SetupStage::Checking,
    });
    let mut engine_slot = state.engine.lock().await;
    if engine_slot.is_none() {
        let channel = on_event.clone();
        let emit = move |event| {
            let _ = channel.send(event);
        };
        let result = async {
            let (started, _info) = engine::start_engine(emit.clone()).await?;
            // The engine's packages first: every engine tool that uses
            // packages, get_catalog included, downloads all of them first
            // (Logix Engine's rule), so the board and example lists are read
            // once setup is done (`catalog`), never before `check_updates`.
            if engine::check_packages_at_start(&started, emit).await? {
                // It switched to the releases its saved config names, such
                // as a newer logix-catalog: what was read from it may differ.
                reload_from_engine(&app, &state).await;
            }
            anyhow::Ok(started)
        }
        .await;
        match result {
            Ok(ready) => {
                crate::log!("Engine setup ready");
                let ready = std::sync::Arc::new(ready);
                // Old log session folders go, by the engine's policy, the
                // same for every frontend (logging.rs).
                let engine = ready.clone();
                tauri::async_runtime::spawn(async move { clean_logs(&engine).await });
                *engine_slot = Some(ready);
            }
            Err(e) => {
                crate::log!("Engine setup failed: {e:#}");
                return Err(e.into());
            }
        }
    }
    let _ = on_event.send(SetupEvent::Stage {
        stage: SetupStage::Ready,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Projects and the document window
// ---------------------------------------------------------------------------

/// A project as the UI sees it. `dir` is `None` for a new, unsaved project.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDoc {
    dir: Option<String>,
    /// For an unsaved project opened from an example: the example's files,
    /// copied along on the first save.
    template_dir: Option<String>,
    name: String,
    /// `main.v` first.
    files: Vec<ProjectFile>,
    board: Option<String>,
    /// The board's variant (empty: the board's default).
    variant: project::Variant,
    /// The Serial Monitor's speed (None: the default, 115200).
    serial_baud: Option<u32>,
    /// Its build settings (Project > Project Settings…).
    build: BuildSettings,
}

impl From<project::Project> for ProjectDoc {
    fn from(p: project::Project) -> Self {
        ProjectDoc {
            dir: Some(p.dir.to_string_lossy().into_owned()),
            template_dir: None,
            name: p.name,
            files: p.files,
            board: p.board,
            variant: p.variant,
            serial_baud: p.serial_baud,
            build: p.build,
        }
    }
}

// ---------------------------------------------------------------------------
// Boards and examples
// ---------------------------------------------------------------------------

/// Sends tool output that isn't part of a task or setup (which stream
/// through their own channel) to the console, as `tool-output` events:
/// Auto Format's.
fn console_log(app: &AppHandle) -> impl Fn(String) + Send + Sync + Clone + 'static {
    let events = console_events(app);
    move |line| events(outcome::TaskEvent::line(line))
}

/// Console lines as `TaskEvent`s on `tool-output` (lines only), so a tool's
/// line keeps its tool, redraw flag and location (Auto Format).
fn console_events(app: &AppHandle) -> impl Fn(outcome::TaskEvent) + Send + Sync + Clone + 'static {
    let app = app.clone();
    move |event| {
        if matches!(event, outcome::TaskEvent::Line { .. }) {
            let _ = app.emit("tool-output", event);
        }
    }
}

/// The running engine, or a user-facing error if setup hasn't finished.
/// Same as `engine_for_task` without the check for a new engine release:
/// for quick queries (boards, devices, the language server).
async fn ready_engine(state: &AppState) -> Result<std::sync::Arc<engine::Engine>, UserError> {
    Ok(engine_with_check(state, None).await?.0)
}

/// After an update brought new examples, new engine packages (only
/// `check_updates` switches them) or a new engine: what Logix IDE read from
/// the engine and keeps is read again. Today that's the board and example
/// lists: read again on next use, and the UI is told (`lists-changed`) so
/// it fetches them again, so the new examples and boards show in this
/// session, without a restart. Anything new that Logix IDE keeps from the
/// engine is dropped here too. The updates it follows run at the start of
/// an operation, at setup or holding the task lock, never during another
/// engine task.
async fn reload_from_engine(app: &AppHandle, state: &AppState) {
    *state.catalog.lock().await = None;
    let _ = app.emit("lists-changed", ());
}

/// Stops Verible's language server, if it runs, before the engine's
/// `check_updates`, which may switch logix-core to another release and
/// delete the old one: the server runs from that release's folder (and on
/// Windows, a running program's folder can't be deleted). Returns whether
/// it ran, for `resume_language_server`.
async fn pause_language_server(state: &AppState) -> bool {
    let taken = state.lsp.lock().await.take();
    match taken {
        Some((_, server)) => {
            server.stop().await;
            crate::log!("Language server stopped for the engine's check for updates");
            true
        }
        None => false,
    }
}

/// After the engine's check: the UI starts the language server again
/// (`lsp-closed`), from the release the engine now names.
fn resume_language_server(app: &AppHandle, paused: bool) {
    if paused {
        let _ = app.emit("lsp-closed", ());
    }
}

/// The running engine for an operation (Verify, Upload, Run Tests,
/// Simulate, Show Project Diagram, Auto Format): first, when Logix IDE's remote
/// config is due (24 hours), it's read again, and a new engine release it
/// names is downloaded and started, with lines in the operation's output
/// (`log`); then, the daily check, the engine checks its own packages
/// (`check_updates`), when `engine_check` (no other engine task runs).
/// Updates apply at the start of an operation, never in the middle.
async fn engine_for_task(
    app: &AppHandle,
    state: &AppState,
    log: impl Fn(String) + Send + Sync + Clone + 'static,
    engine_check: bool,
) -> Result<std::sync::Arc<engine::Engine>, UserError> {
    let (engine, mut lists_changed, checked) = engine_with_check(state, Some(&log)).await?;
    if checked && engine_check {
        // A failure (such as offline) isn't the operation's: it runs on what
        // the engine has, and the next day's check tries again.
        let paused = pause_language_server(state).await;
        let checked = engine::check_for_updates(&engine, log.clone(), |_, _| {}).await;
        resume_language_server(app, paused);
        match checked {
            Ok(lines) => {
                lists_changed |= !lines.is_empty();
                lines.into_iter().for_each(&log);
            }
            Err(e) => crate::log!("The engine's check for updates failed: {e:#}"),
        }
    }
    if lists_changed {
        reload_from_engine(app, state).await;
    }
    Ok(engine)
}

/// The running engine, after the update check when there's a `log`,
/// whether that check brought new examples or a new engine (whose boards
/// and examples may differ), and whether it read the remote config (the
/// daily check).
async fn engine_with_check(
    state: &AppState,
    log: Option<&(dyn Fn(String) + Send + Sync)>,
) -> Result<(std::sync::Arc<engine::Engine>, bool, bool), UserError> {
    let mut slot = state.engine.lock().await;
    let Some(current) = slot.clone() else {
        return Err(anyhow!("The FPGA tools aren't ready yet.").into());
    };
    let (updated, lists_changed, checked) = match log {
        Some(log) => match engine::update_if_due(log, false, &|_, _| {}).await {
            Ok(u) => (u.engine, u.engine || !u.lines.is_empty(), u.checked),
            Err(e) => {
                crate::log!("Checking for updates failed: {e:#}");
                (false, false, false)
            }
        },
        None => (false, false, false),
    };
    if !updated && !current.has_stopped() {
        return Ok((current, lists_changed, checked));
    }
    // A new release, or it stopped (such as after a crash): start it
    // (again). Its packages are downloaded already, or it downloads what
    // the new release needs itself.
    if !updated {
        crate::log!("Logix Engine stopped; starting it again");
    }
    drop(current);
    *slot = None;
    let (started, _) = engine::start_engine(|_| {})
        .await
        .context("Logix Engine stopped, and couldn't start again.")?;
    let started = std::sync::Arc::new(started);
    *slot = Some(started.clone());
    Ok((started, lists_changed, checked))
}

/// The board and example lists (fetched on first use): the engine's
/// boards, and Logix IDE's examples for those boards.
async fn catalog(state: &AppState) -> Result<Catalog, UserError> {
    let mut slot = state.catalog.lock().await;
    if let Some(c) = slot.as_ref() {
        return Ok(c.clone());
    }
    let engine = ready_engine(state).await?;
    let c = build_catalog(&engine).await?;
    *slot = Some(c.clone());
    Ok(c)
}

/// The engine's boards and families, and the examples for those boards.
async fn build_catalog(engine: &engine::Engine) -> anyhow::Result<Catalog> {
    let engine::Catalog { boards, families } = engine::catalog(engine)
        .await
        .context("Couldn't get the list of boards.")?;
    // Which files are pin files, by the engine, in place of the built-in
    // copy used until now (formats.rs; the sources and includes come from
    // get_engine_info when the engine starts, setup.rs).
    crate::formats::set_pins(
        families
            .iter()
            .filter_map(|f| {
                Some(crate::formats::PinFormat {
                    extension: f.pin_extension.clone()?,
                    comment: f.pin_comment.clone()?,
                })
            })
            .collect(),
    );
    // Examples for boards the engine doesn't support can't be built.
    let all = examples::all();
    let total = all.len();
    let list: Vec<_> = all
        .into_iter()
        .filter(|e| boards.iter().any(|b| b.id == e.board))
        .collect();
    let examples = examples::ExampleList {
        hidden: total - list.len(),
        examples: list,
    };
    Ok(Catalog {
        boards,
        families,
        examples,
    })
}

/// Which files are Verilog sources, includes and pin files, with each pin
/// file format's line comment: Logix Engine's, once it has answered, else
/// the built-in copy (formats.rs), for the tabs and Comment/Uncomment.
#[tauri::command]
pub fn file_formats() -> crate::formats::FileFormats {
    crate::formats::current()
}

#[tauri::command]
pub async fn get_boards(state: State<'_, AppState>) -> Result<Vec<engine::Board>, UserError> {
    Ok(catalog(&state).await?.boards)
}

/// Every FPGA the engine supports, by family (the Board Explorer).
#[tauri::command]
pub async fn get_fpga_families(
    state: State<'_, AppState>,
) -> Result<Vec<engine::FpgaFamily>, UserError> {
    Ok(catalog(&state).await?.families)
}

/// Every board the project knows, as Logix Engine merges them (the
/// catalog's with its `boards/` folder's, marked `custom`), or the
/// problems it found in the folder. Empty without the folder.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBoards {
    boards: Vec<engine::Board>,
    problem: Option<engine::BoardsProblem>,
}

/// The custom boards folder of the project in `folder` (its folder, or the
/// example a new project starts from): `boards/` on disk, whose files the
/// user edits outside Logix IDE; Logix Engine reads them and reports their
/// problems at line and column, named as the user knows them
/// (`engine::BoardsFolder`: full paths when the project is `saved`,
/// relative to the project, `boards/...`, when it isn't). None without a
/// folder or without `boards/`.
fn boards_file(folder: Option<&str>, saved: bool) -> Option<engine::BoardsFolder> {
    project::custom_boards_folder(Path::new(folder?)).map(|f| engine::BoardsFolder::new(f, saved))
}

/// A value that changes whenever a file in the project's `boards/` folder
/// is added, changed or removed (null without it), polled by the UI to reload
/// the board list after edits made outside Logix IDE.
#[tauri::command]
pub fn custom_boards_stamp(folder: Option<String>) -> Option<String> {
    project::custom_boards_stamp(Path::new(&folder?))
}

/// The project's own boards from its `boards/` folder (in `folder`),
/// as Logix Engine reads them, for the board list, or the problems the
/// engine found in it.
#[tauri::command]
pub async fn project_boards(
    state: State<'_, AppState>,
    folder: Option<String>,
    saved: bool,
) -> Result<ProjectBoards, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    let found = engine::project_boards(&engine, file.as_ref())
        .await
        .context("Couldn't read the project's custom boards.")?;
    Ok(match found {
        Ok(boards) => ProjectBoards {
            boards,
            problem: None,
        },
        Err(problem) => ProjectBoards {
            boards: Vec::new(),
            problem: Some(problem),
        },
    })
}

/// What differs between boards `from` and `to` (Logix Engine's
/// `compare_boards`), the project's own boards included (its `boards/`
/// folder in `folder`), for the note on changing a project's
/// board.
#[tauri::command]
pub async fn compare_boards(
    state: State<'_, AppState>,
    from: String,
    to: String,
    folder: Option<String>,
    saved: bool,
) -> Result<engine::BoardComparison, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    Ok(engine::compare_boards(&engine, &from, &to, file.as_ref())
        .await
        .context("Couldn't compare the boards.")?)
}

/// The Wizards for the project's board and variant (Logix Engine's
/// `get_wizards`), the project's own boards included, for Project > Add Wizard Module.
#[tauri::command]
pub async fn get_wizards(
    state: State<'_, AppState>,
    board: String,
    variant: engine::Variant,
    folder: Option<String>,
    saved: bool,
) -> Result<engine::WizardList, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    Ok(
        engine::get_wizards(&engine, &board, &variant, file.as_ref())
            .await
            .context("Couldn't list the Code Wizards.")?,
    )
}

/// Runs a Wizard (Logix Engine's `run_wizard`) with the values of its
/// dialog. Its text is only shown: the dialog copies it or adds its file
/// to the project. A value the engine refuses comes back as its message.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn run_wizard(
    state: State<'_, AppState>,
    wizard: String,
    board: String,
    variant: engine::Variant,
    folder: Option<String>,
    saved: bool,
    parameters: std::collections::BTreeMap<String, serde_json::Value>,
) -> Result<engine::WizardOutput, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    Ok(engine::run_wizard(
        &engine,
        &wizard,
        &board,
        &variant,
        file.as_ref(),
        &parameters,
    )
    .await?)
}

/// Lists or edits the modules of the project's Wizards file, `wizards.sv`
/// (Logix Engine's `edit_wizards_file`), for the Wizards page. The engine
/// takes the file's text and gives the new text back; the page puts it in
/// the editor, so Undo works and the build sees it.
#[tauri::command]
pub async fn edit_wizards_file(
    state: State<'_, AppState>,
    text: String,
    operation: String,
    index: Option<usize>,
    on: Option<bool>,
    block: Option<String>,
) -> Result<engine::WizardsFile, UserError> {
    let engine = ready_engine(&state).await?;
    Ok(
        engine::edit_wizards_file(&engine, &text, &operation, index, on, block.as_deref())
            .await
            .context("Couldn't edit wizards.sv.")?,
    )
}

/// Which Wizard modules of the Wizards file the catalog's Wizards now make
/// differently for the project's board, and, for the modules in `update`
/// (their indexes), the text with them made again (Logix Engine's
/// `update_wizard_code`), for the Wizards page's Update and Update all.
#[tauri::command]
pub async fn update_wizard_code(
    state: State<'_, AppState>,
    text: String,
    board: String,
    variant: engine::Variant,
    folder: Option<String>,
    saved: bool,
    update: Vec<usize>,
) -> Result<engine::WizardCodeUpdate, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    Ok(
        engine::update_wizard_code(&engine, &text, &board, &variant, file.as_ref(), &update)
            .await
            .context("Couldn't update the Wizards' code.")?,
    )
}

/// The package pins of the catalog FPGA `fpga_id` (Logix Engine's
/// `get_fpga_pins`), for the debugger's TX and RX pin menus (Debug's net
/// picker). An engine without the tool fails here, and the picker's pin
/// fields go without them.
#[tauri::command]
pub async fn fpga_pins(
    state: State<'_, AppState>,
    fpga_id: String,
) -> Result<Vec<engine::FpgaPin>, UserError> {
    let engine = ready_engine(&state).await?;
    Ok(engine::fpga_pins(&engine, &fpga_id)
        .await
        .context("Couldn't list the FPGA's pins.")?)
}

/// The examples Logix IDE supports, and how many unsupported ones were hidden.
#[tauri::command]
pub async fn get_examples(state: State<'_, AppState>) -> Result<examples::ExampleList, UserError> {
    Ok(catalog(&state).await?.examples)
}

/// Opens an example as a new, unsaved project set to the example's board.
#[tauri::command]
pub async fn open_example(board: String, name: String) -> Result<ProjectDoc, UserError> {
    example_doc(board, &name, name.clone()).await
}

/// An example as a new, unsaved project named `doc_name`.
async fn example_doc(
    board: String,
    example: &str,
    doc_name: String,
) -> Result<ProjectDoc, UserError> {
    // Written out to a scratch folder, replaced by the next example: the
    // project's files are loaded from there, and its other files (e.g. a
    // data file) are copied from there on the first save.
    let dst = platform::current_implemented()?
        .data_dir()?
        .join("_scratch")
        .join("example");
    let (board_id, name) = (board.clone(), example.to_string());
    let loaded = blocking(move || {
        let dir = examples::write(&board_id, &name, &dst).context("Couldn't open the example.")?;
        project::load(&dir)
    })
    .await??;
    Ok(ProjectDoc {
        dir: None,
        template_dir: Some(loaded.dir.to_string_lossy().into_owned()),
        name: doc_name,
        files: loaded.files,
        board: Some(board),
        variant: project::Variant::new(),
        // An example may name its own speed.
        serial_baud: loaded.serial_baud,
        build: loaded.build,
    })
}

// ---------------------------------------------------------------------------
// Build and upload
// ---------------------------------------------------------------------------

/// Runs Verify, Upload, Run Tests, Simulate or Show Project Diagram with Logix
/// Engine on the project's current (possibly unsaved) files in the build
/// folder, streaming the tools' output and the phases to `on_event`.
/// `key` identifies the project (so builds of the same project reuse the
/// engine's output); `source_dir` is the folder whose other files (e.g.
/// memory init data) are copied along. `wizard_parameters` is for the
/// diagram of a Code Wizard's module on its own: the example values of its
/// parameters without a default, and `files` are the project's, with that
/// module alone in the Wizards file.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn run_task(
    app: AppHandle,
    state: State<'_, AppState>,
    task: outcome::Task,
    testbench: Option<String>,
    key: String,
    source_dir: Option<String>,
    project_dir: Option<String>,
    files: Vec<ProjectFile>,
    board: String,
    variant: engine::Variant,
    settings: BuildSettings,
    device: Option<String>,
    debug_port: Option<String>,
    install_driver: Option<bool>,
    allow_same_ids: Option<bool>,
    wizard_parameters: Option<BTreeMap<String, String>>,
    on_event: Channel<outcome::TaskEvent>,
) -> Result<outcome::TaskOutcome, UserError> {
    let Ok(_running) = state.task.try_lock() else {
        return Err(anyhow!("A build or upload is already running.").into());
    };
    // Upload and Debug program the board, so they end the open debug
    // session first (its driven nets are released). Upload also closes its
    // window; Debug shows its new session there.
    if matches!(task, outcome::Task::Upload | outcome::Task::Debug) {
        end_debug(&app, &state, task == outcome::Task::Upload).await;
    }
    let engine = {
        let channel = on_event.clone();
        engine_for_task(
            &app,
            &state,
            move |line| {
                let _ = channel.send(outcome::TaskEvent::line(line));
            },
            true,
        )
        .await?
    };
    // The boards the project knows: with a `boards/` folder (in the
    // project folder, or the example a new project starts from), the
    // engine's list with its boards merged in (one with a catalog board's
    // ID replaces it); else the catalog's.
    let boards_file = boards_file(source_dir.as_deref(), project_dir.is_some());
    let known = match engine::project_boards(&engine, boards_file.as_ref())
        .await
        .context("Couldn't read the project's custom boards.")?
    {
        Ok(merged) if boards_file.is_some() => merged,
        Ok(_) => catalog(&state).await?.boards,
        // Problems in the file stop every task, as in the engine, whatever
        // the board.
        Err(problem) => {
            for line in problem.console_lines() {
                (on_event.clone()).send(outcome::TaskEvent::line(line)).ok();
            }
            return Ok(engine::boards_problem_outcome(&problem));
        }
    };
    let Some(info) = known.iter().find(|b| b.id == board) else {
        return Err(anyhow!(
            "Logix IDE doesn't support the board \"{board}\" yet. Choose another board in the toolbar."
        )
        .into());
    };
    let pin_extension = info.pin_extension.clone();
    // The values the user chose, as they are: the engine uses the board's
    // first variant with them ({} for its default).
    let board_variant = variant.clone();
    let root = platform::current_implemented()?
        .data_dir()?
        .join("_scratch")
        .join("build");
    let mut names: Vec<String> = files.iter().map(|f| f.name.clone()).collect();
    // A Code Wizard's module on its own: no other design file, so a mistake
    // elsewhere doesn't stop its diagram.
    if wizard_parameters.is_some() {
        names = build_dir::without_other_designs(names);
    }
    // `testbench` is the testbench for Test/Simulate, or the module the
    // Diagram window opens on. Only accept project testbenches and plain
    // Verilog module names.
    if let Some(target) = &testbench {
        let ok = if task == outcome::Task::Diagram {
            project::is_verilog_identifier(target)
        } else {
            project::is_testbench(target) && names.contains(target)
        };
        if !ok {
            return Err(anyhow!("\"{target}\" can't be used here.").into());
        }
    }
    let constraint =
        build_dir::constraint_file(&files, pin_extension.as_deref()).map(str::to_owned);
    let (project_dir_kept, key_kept) = (project_dir.clone(), key.clone());
    let dir = blocking(move || {
        build_dir::prepare(
            &root,
            &build_dir::BuildInput {
                key: &key,
                source_dir: source_dir.as_deref().map(Path::new),
                files: &files,
            },
        )
        .context("Couldn't prepare the build.")
    })
    .await??;
    let cancel = tokio_util::sync::CancellationToken::new();
    *state.task_cancel.lock().unwrap() = Some(cancel.clone());
    if info.custom {
        crate::log!(
            "Task {task:?}: board {board} from {}",
            boards_file
                .as_ref()
                .map_or("?".into(), |f| f.path.display().to_string())
        );
    }
    let input = engine::TaskInput {
        board: &board,
        board_variant: Some(&board_variant),
        settings: &settings,
        custom_boards: boards_file.as_ref(),
        source_folder: &dir,
        files: &names,
        constraint_file: constraint.as_deref(),
        lint: lint_on_verify(),
        target: testbench.as_deref(),
        device: device.as_deref(),
        debug_port: debug_port.as_deref(),
        install_driver: install_driver.unwrap_or(false),
        allow_same_ids: allow_same_ids.unwrap_or(false),
        redraw_diagram: task == outcome::Task::Build
            && diagram_window::is_open(&app, &key_kept)
            && !diagram_window::is_alone(&key_kept),
        // Show Project Diagram starts at the chosen module; Verify redraws the
        // module the window shows.
        diagram_module: if task == outcome::Task::Diagram {
            testbench.clone()
        } else {
            diagram_window::module(&key_kept)
        },
        diagram_parameters: wizard_parameters.clone().unwrap_or_default(),
    };
    let channel = on_event.clone();
    let send = move |event| {
        let _ = channel.send(event);
    };
    if input.redraw_diagram {
        diagram_window::set_redrawing(&key_kept, true);
    }
    let result = engine::run_task(&engine, task, &input, send, &cancel)
        .await
        .context("Couldn't run Logix Engine.");
    if !matches!(&result, Ok(o) if o.diagram_page.is_some()) {
        diagram_window::set_redrawing(&key_kept, false);
    }
    *state.task_cancel.lock().unwrap() = None;
    let mut outcome = result?;
    // Debug: the debug window shows the engine's panel for the new session.
    if task == outcome::Task::Debug {
        let shown = match (outcome.debug_session.clone(), outcome.debug_url.take()) {
            (Some(session), Some(url)) => {
                *state.debug.lock().unwrap() = Some((key_kept.clone(), session));
                let name = project_name(project_dir_kept.as_deref());
                let board_name = info.description.clone();
                on_main_thread(&app, {
                    let (app, key) = (app.clone(), key_kept.clone());
                    move || {
                        debug_window::show(
                            &app,
                            &key,
                            &format!("Logix Debugger · {name} · {board_name}"),
                            &url,
                        )
                    }
                })
                .await
            }
            _ => {
                let (app2, key) = (app.clone(), key_kept.clone());
                on_main_thread(&app, move || {
                    debug_window::close(&app2, &key);
                    Ok::<(), tauri::Error>(())
                })
                .await
            }
        };
        if let Some(Err(e)) = shown {
            return Err(anyhow!("Couldn't show the debugger: {e}").into());
        }
    }
    // Simulate: the waveform window shows the engine's viewer page,
    // reloaded in place when it's open (R6).
    if let Some(page) = outcome.wave_page.take() {
        let name = project_dir_kept
            .as_deref()
            .and_then(|d| Path::new(d).file_name())
            .map_or("New project".to_string(), |n| {
                n.to_string_lossy().into_owned()
            });
        let testbench = testbench.clone().unwrap_or_default();
        let shown = on_main_thread(&app, {
            let (app, key, names) = (app.clone(), key_kept.clone(), names.clone());
            move || {
                wave_window::show(
                    &app,
                    &key,
                    &format!("Logix Waveforms · {name} · {testbench}"),
                    page,
                    names,
                    &testbench,
                    true,
                )
            }
        })
        .await;
        if let Some(Err(e)) = shown {
            return Err(anyhow!("Couldn't show the waveforms: {e}").into());
        }
    }
    // Show Project Diagram, or Verify with the Diagram window open: the window
    // shows the engine's page.
    if let Some(page) = outcome.diagram_page.take() {
        let name = project_dir_kept
            .as_deref()
            .and_then(|d| Path::new(d).file_name())
            .map_or("New project".to_string(), |n| {
                n.to_string_lossy().into_owned()
            });
        let opening = task == outcome::Task::Diagram;
        let module = if opening {
            testbench.clone()
        } else {
            diagram_window::module(&key_kept)
        };
        let what = module.as_deref().map(|m| {
            diagram_window::with_examples(m, wizard_parameters.as_ref().unwrap_or(&BTreeMap::new()))
        });
        let alone = wizard_parameters.is_some();
        let shown = on_main_thread(&app, {
            let (app, key, names) = (app.clone(), key_kept.clone(), names.clone());
            move || {
                diagram_window::show(
                    &app,
                    &key,
                    &match what.as_deref() {
                        Some(m) if m != "main" => format!("Logix Diagram · {name} · {m}"),
                        _ => format!("Logix Diagram · {name}"),
                    },
                    page,
                    names,
                    module.as_deref(),
                    opening,
                    alone,
                )
            }
        })
        .await;
        if let Some(Err(e)) = shown {
            return Err(anyhow!("Couldn't show the diagram: {e}").into());
        }
    }
    Ok(outcome)
}

/// Runs `f` on the main thread (needed for native window APIs) and returns
/// its result, or `None` if that isn't possible.
async fn on_main_thread<T, F>(app: &AppHandle, f: F) -> Option<T>
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(f());
    })
    .ok()?;
    rx.await.ok()
}

// ---------------------------------------------------------------------------
// Language server (live errors while typing)
// ---------------------------------------------------------------------------

/// Starts the Verilog language server for the UI's new client. Its
/// messages go to the UI as `lsp-message` events (JSON text);
/// `lsp-closed` tells the UI it stopped. One already running (the window
/// was reloaded, so its client is gone) is replaced: the new client opens
/// the project's files again, and Verible aborts when a file it already
/// has open is opened again and the files then change
/// (`StringViewSuperRangeMap::must_emplace`).
#[tauri::command]
pub async fn lsp_start(app: AppHandle, state: State<'_, AppState>) -> Result<(), UserError> {
    static STARTS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let mut slot = state.lsp.lock().await;
    if slot.take().is_some() {
        crate::log!("Language server replaced (a new window)");
    }
    let number = STARTS.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let engine = ready_engine(&state).await?;
    let server = engine::language_server(&engine)
        .await
        .context("Couldn't find the Verilog language server.")?;
    let on_message = {
        let app = app.clone();
        move |message: String| {
            let _ = app.emit("lsp-message", message);
        }
    };
    let on_exit = {
        let app = app.clone();
        move || {
            tauri::async_runtime::spawn(async move {
                let state = app.state::<AppState>();
                let mut slot = state.lsp.lock().await;
                // Only this server's exit: a replaced one is already gone.
                if slot.as_ref().is_some_and(|(n, _)| *n == number) {
                    slot.take();
                    crate::log!("Language server stopped by itself");
                    let _ = app.emit("lsp-closed", ());
                }
            });
        }
    };
    let exe = server.command.clone();
    let server = crate::language_server::LanguageServer::start(&server, on_message, on_exit)
        .context("Couldn't start the Verilog language server.")?;
    crate::log!("Language server started: {}", exe.display());
    *slot = Some((number, server));
    Ok(())
}

/// Stops the language server (Settings: live checking turned off).
#[tauri::command]
pub async fn lsp_stop(state: State<'_, AppState>) -> Result<(), UserError> {
    // Dropping it stops the process.
    if state.lsp.lock().await.take().is_some() {
        crate::log!("Language server stopped (Settings)");
    }
    Ok(())
}

/// Sends one message (JSON text) to the language server.
#[tauri::command]
pub async fn lsp_send(state: State<'_, AppState>, message: String) -> Result<(), UserError> {
    let mut slot = state.lsp.lock().await;
    let (_, server) = slot
        .as_mut()
        .ok_or_else(|| anyhow!("The Verilog language server isn't running."))?;
    server
        .send(&message)
        .await
        .context("Couldn't talk to the Verilog language server.")?;
    Ok(())
}

/// The connected USB devices.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Devices {
    usb: Vec<engine::UsbDevice>,
    /// Devices that may be boards but can't be opened yet (a driver or
    /// permissions), with the fix.
    unreachable: Vec<engine::UnreachableDevice>,
}

/// The connected USB devices, for Tools > Connected Devices, in the
/// engine's order for one list (`rank`), with its words for each.
#[tauri::command]
pub async fn scan_devices(
    state: State<'_, AppState>,
    folder: Option<String>,
    saved: bool,
    board: Option<String>,
) -> Result<Devices, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    // A boards folder with problems: the engine lists the devices matched
    // against the catalog only, and gives the problems in
    // `custom_boards_problem`, which Logix IDE leaves to the boards folder's
    // own check (`project_boards`), as for every device scan.
    let list = engine::list_devices(&engine, file.as_ref(), board.as_deref(), false)
        .await
        .context("Couldn't list the connected devices.")?;
    Ok(Devices {
        usb: list.devices,
        unreachable: list.unreachable,
    })
}

/// What Tools > Connected Devices' Install Driver did.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverInstalled {
    /// False when the driver was ready already.
    installed: bool,
    /// What was done, for people (Logix Engine's `summary`).
    summary: Vec<String>,
    /// Set when Logix Engine refused because other connected devices have
    /// the same USB IDs: its question, naming them. Retry with
    /// `allow_same_ids` only if the user agrees they get WinUSB too.
    same_ids: Option<engine::Consent>,
}

/// Installs the WinUSB driver (Windows; Tools > Connected Devices > Install
/// Driver…) or adds the udev rule (Linux; Add udev Rule…) a device's board
/// needs, after the user agreed: Windows asks for permission for Logix
/// Engine, Linux for the user's password. The engine's phases and output stream
/// on `on_event`, for the dialog's progress area.
#[tauri::command]
pub async fn install_device_driver(
    state: State<'_, AppState>,
    folder: Option<String>,
    saved: bool,
    device: String,
    allow_same_ids: bool,
    board: Option<String>,
    on_event: Channel<outcome::TaskEvent>,
) -> Result<DriverInstalled, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    crate::log!(
        "Installing the driver or udev rule for {device} (allow_same_ids: {allow_same_ids})"
    );
    let options = engine::live_options(
        move |e| {
            let _ = on_event.send(e);
        },
        None,
    );
    let result = engine::install_driver(
        &engine,
        &device,
        file.as_ref(),
        None,
        allow_same_ids,
        board.as_deref(),
        options,
    )
    .await?;
    crate::log!("install_driver: {result:?}");
    Ok(match result {
        engine::DriverInstall::Done {
            installed, summary, ..
        } => DriverInstalled {
            installed,
            summary,
            same_ids: None,
        },
        engine::DriverInstall::SameIds(consent) => DriverInstalled {
            installed: false,
            summary: Vec::new(),
            same_ids: Some(consent),
        },
    })
}

/// Removes the WinUSB driver (Windows; Tools > Connected Devices > Remove
/// Driver…), so Windows gives back its own, or the udev rule (Linux; Remove
/// udev Rule…) Logix Engine added for a device's board, for every device
/// with the same USB IDs. Returns what was done, for people (Logix Engine's
/// `summary`).
#[tauri::command]
pub async fn uninstall_device_driver(
    state: State<'_, AppState>,
    folder: Option<String>,
    saved: bool,
    device: String,
    board: Option<String>,
    on_event: Channel<outcome::TaskEvent>,
) -> Result<Vec<String>, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    crate::log!("Removing the driver or udev rule for {device}");
    let options = engine::live_options(
        move |e| {
            let _ = on_event.send(e);
        },
        None,
    );
    let summary =
        engine::uninstall_driver(&engine, &device, file.as_ref(), board.as_deref(), options)
            .await?;
    crate::log!("uninstall_driver: {summary:?}");
    Ok(summary)
}

/// The connected USB devices that fit catalog boards, each with the boards
/// it may be, for the board list's device groups. Silent; polled by the UI
/// while it's idle.
#[tauri::command]
pub async fn connected_devices(
    state: State<'_, AppState>,
    folder: Option<String>,
    saved: bool,
) -> Result<Vec<engine::ConnectedDevice>, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    // The project's boards too, as the engine matched them; with problems
    // in the folder, the catalog's only (`custom_boards_problem`, left to
    // the boards folder's own check, which shows them).
    let list = engine::list_devices(&engine, file.as_ref(), None, true)
        .await
        .context("Couldn't list the connected devices.")?;
    let found = engine::connected_devices(&list.devices);
    // Polled every few seconds: log only changes, not every scan.
    static LAST: std::sync::Mutex<Option<Vec<engine::ConnectedDevice>>> =
        std::sync::Mutex::new(None);
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if last.as_ref() != Some(&found) {
        let names: Vec<String> = found
            .iter()
            .map(|d| {
                let boards: Vec<_> = d.boards.iter().map(|c| c.board.as_str()).collect();
                format!("{}: {}", d.name, boards.join(", "))
            })
            .collect();
        crate::log!("Connected devices: {names:?}");
        *last = Some(found.clone());
    }
    Ok(found)
}

// ---------------------------------------------------------------------------
// Serial Monitor (Logix Engine's serial tools; engine/serial.rs)
// ---------------------------------------------------------------------------

/// A serial port the Serial Monitor can open.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialChoice {
    /// The device it's on (the engine's id), so the engine pauses it during
    /// Upload and finds it again after an unplug. None for a port the
    /// engine tied to no device (`other`).
    pub device: Option<String>,
    /// The device for people, such as "the Alhambra II".
    pub who: String,
    /// The device's full name, such as "Alhambra II v1.0A (AlhambraBits,
    /// 0403:6010)", for the port's hover text.
    pub label: String,
    pub port: String,
    pub interface: Option<u8>,
    /// Its device's USB IDs and serial number, `vid:pid:serial` (the serial
    /// number empty without one): what a chosen port is known by, since the
    /// computer may give its name to another device.
    pub usb: String,
    /// Whether it's the board's UART (the engine's `serial_port`) on a
    /// device that may be the selected board: the one to open by itself.
    pub board_uart: bool,
    /// What it's for, by the engine: "uart", "programmer" or None.
    pub role: Option<String>,
    /// The engine's phrase for people, such as "The Alhambra II's serial
    /// port", for the hover text.
    pub description: String,
    /// One of the engine's `other_serial_ports`: a USB serial port it tied
    /// to no device, such as one of two lookalike adapters, listed under
    /// "Other serial ports".
    pub other: bool,
}

/// The connected devices' serial ports, the selected board's UART first
/// (by the engine: `list_devices` with the board). `polled`: asked for every
/// few seconds, not to open a port now.
#[tauri::command]
pub async fn serial_ports(
    state: State<'_, AppState>,
    folder: Option<String>,
    saved: bool,
    board: Option<String>,
    polled: bool,
) -> Result<Vec<SerialChoice>, UserError> {
    let engine = ready_engine(&state).await?;
    let file = boards_file(folder.as_deref(), saved);
    // As in connected_devices: a boards folder with problems still lists.
    let list = engine::list_devices(&engine, file.as_ref(), board.as_deref(), polled)
        .await
        .context("Couldn't list the serial ports.")?;
    let mut choices: Vec<SerialChoice> = list
        .devices
        .iter()
        .flat_map(|d| {
            let is_board = board
                .as_deref()
                .is_some_and(|b| d.boards.iter().any(|m| m.board == b));
            d.serial_ports.iter().map(move |p| SerialChoice {
                device: Some(d.id.clone()),
                who: d.who.clone(),
                label: d.label.clone(),
                port: p.port.clone(),
                interface: p.interface,
                usb: format!("{}:{}:{}", d.vid, d.pid, d.serial_number),
                board_uart: is_board && d.serial_port.as_deref() == Some(p.port.as_str()),
                role: p.role.clone(),
                description: p.description.clone(),
                other: false,
            })
        })
        .collect();
    // Then the ports the engine tied to no device, so every USB serial
    // port can be chosen.
    choices.extend(list.other_serial_ports.iter().map(|p| {
        let name = p.device_name.clone();
        SerialChoice {
            device: None,
            who: name.clone(),
            label: name,
            port: p.port.clone(),
            interface: p.interface,
            usb: format!("{}:{}:", p.vid, p.pid),
            board_uart: false,
            role: None,
            description: p.description.clone(),
            other: true,
        }
    }));
    // The board's UART first, then the devices' other ports, their
    // programming ports, and the other ports last (stable: the engine's
    // order otherwise).
    choices.sort_by_key(|c| {
        (
            !c.board_uart,
            c.other,
            c.role.as_deref() == Some("programmer"),
        )
    });
    Ok(choices)
}

/// What the Serial Monitor's read loop sends the UI ("serial" events).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum SerialEvent {
    /// What arrived, and what happened to the port meanwhile.
    Read(engine::serial::SerialRead),
    /// The session ended on its own (such as the engine restarting for an
    /// update): the message, and the monitor reopens it.
    Ended { message: String },
}

/// Opens the Serial Monitor's port (closing one already open) and reads it
/// in a loop, sending what arrives as "serial" events. Returns the session.
#[tauri::command]
pub async fn serial_open(
    app: AppHandle,
    state: State<'_, AppState>,
    port: String,
    baud: u32,
    device: Option<String>,
) -> Result<String, UserError> {
    let engine = ready_engine(&state).await?;
    let mut current = state.serial.lock().await;
    if let Some((old, stop)) = current.take() {
        stop.cancel();
        let _ = engine::serial::close(&engine, &old).await;
    }
    let session = engine::serial::open(&engine, &port, baud, device.as_deref()).await?;
    crate::log!("Serial Monitor: opened {port} at {baud} baud ({session})");
    let stop = tokio_util::sync::CancellationToken::new();
    *current = Some((session.clone(), stop.clone()));
    let id = session.clone();
    tauri::async_runtime::spawn(async move {
        let mut decoder = engine::serial::Utf8Decoder::default();
        loop {
            // A long poll: the engine answers as soon as something arrives.
            let read = tokio::select! {
                () = stop.cancelled() => break,
                r = engine::serial::read(&engine, &id, 1000) => r,
            };
            match read {
                Ok(r) if r.bytes.is_empty() && r.events.is_empty() => {}
                Ok(mut r) => {
                    r.text = decoder.decode(&r.bytes);
                    let _ = app.emit("serial", SerialEvent::Read(r));
                }
                Err(e) => {
                    if !stop.is_cancelled() {
                        crate::log!("Serial Monitor: {id} ended: {e:#}");
                        let _ = app.emit(
                            "serial",
                            SerialEvent::Ended {
                                message: format!("{e:#}"),
                            },
                        );
                    }
                    break;
                }
            }
        }
    });
    Ok(session)
}

/// Sends bytes to the Serial Monitor's port, as they are: what's typed, as
/// UTF-8 with its line ending, or the Hex view's bytes.
#[tauri::command]
pub async fn serial_write(state: State<'_, AppState>, bytes: Vec<u8>) -> Result<(), UserError> {
    let engine = ready_engine(&state).await?;
    let Some(session) = state.serial.lock().await.as_ref().map(|(s, _)| s.clone()) else {
        return Err(anyhow!("The Serial Monitor isn't open.").into());
    };
    engine::serial::write(&engine, &session, &bytes).await?;
    Ok(())
}

/// Watches the open project's folder (`dir`), or stops watching (`None`):
/// changes other programs make come to the UI as "project-files-changed"
/// events, `{dir, names}`, which it reads with `read_project_changes`.
#[tauri::command]
pub fn watch_project(
    app: AppHandle,
    state: State<'_, AppState>,
    dir: Option<String>,
) -> Result<(), UserError> {
    let mut current = state.project_watch.lock().unwrap();
    *current = None;
    let Some(dir) = dir else {
        return Ok(());
    };
    let watched = dir.clone();
    let watch = crate::watch::start(Path::new(&dir), move |names| {
        let _ = app.emit(
            "project-files-changed",
            serde_json::json!({ "dir": watched, "names": names }),
        );
    })
    .map_err(|e| anyhow::anyhow!("Can't watch the project folder {dir} for changes: {e}"))?;
    crate::log!("Watching {dir} for changes");
    *current = Some(watch);
    Ok(())
}

/// The files `names` of the project in `dir` as they are on disk now, and
/// its project file's values when it's among them.
#[tauri::command]
pub async fn read_project_changes(
    dir: String,
    names: Vec<String>,
) -> Result<project::DiskChanges, UserError> {
    Ok(blocking(move || project::read_changes(Path::new(&dir), &names)).await??)
}

/// Closes the Serial Monitor's port, so other programs can open it.
#[tauri::command]
pub async fn serial_close(state: State<'_, AppState>) -> Result<(), UserError> {
    let Some((session, stop)) = state.serial.lock().await.take() else {
        return Ok(());
    };
    stop.cancel();
    if let Ok(engine) = ready_engine(&state).await {
        let _ = engine::serial::close(&engine, &session).await;
    }
    crate::log!("Serial Monitor: closed {session}");
    Ok(())
}

/// The project's name for window titles: its folder's, or "New project".
fn project_name(project_dir: Option<&str>) -> String {
    project_dir
        .and_then(|d| Path::new(d).file_name())
        .map_or("New project".to_string(), |n| {
            n.to_string_lossy().into_owned()
        })
}

// ---------------------------------------------------------------------------
// Debug (Project > Debug; the run is `run_task` with Task::Debug)
// ---------------------------------------------------------------------------

/// The project's debug file (`debug.toml`, its text in memory, or none),
/// as far as the net picker needs it, as Logix Engine's `edit_debug_file`
/// reads it, with what's wrong in it (not valid TOML, settings the engine
/// refuses) for the picker to show.
#[tauri::command]
pub async fn debug_config(
    state: State<'_, AppState>,
    text: Option<String>,
) -> Result<debug_file::DebugConfig, UserError> {
    let Some(text) = text else {
        return Ok(debug_file::DebugConfig::default());
    };
    let engine = ready_engine(&state).await?;
    match engine::debug::edit_file(&engine, Some(&text), Vec::new()).await {
        Ok(edited) => Ok(debug_file::config(true, edited)),
        Err(EditError::NotToml(why)) => Ok(debug_file::broken(&why)),
        Err(EditError::Other(e)) => Err(e.context("Couldn't read debug.toml.").into()),
    }
}

/// The debug file's text with the net picker's choice written in by Logix
/// Engine's `edit_debug_file`, which keeps the rest of the file but what it
/// refuses (a new file from none, or from one too broken to edit: Start
/// over).
async fn edited_debug_file(
    engine: &engine::Engine,
    text: Option<&str>,
    operations: Vec<serde_json::Value>,
) -> Result<String, UserError> {
    let first = engine::debug::edit_file(engine, text, operations.clone()).await;
    let edited = match first {
        Err(EditError::NotToml(_)) => engine::debug::edit_file(engine, None, operations).await,
        other => other,
    };
    match edited {
        Ok(e) => Ok(e.text),
        Err(EditError::NotToml(why)) => Err(anyhow!(why).into()),
        Err(EditError::Other(e)) => Err(e.context("Couldn't write debug.toml.").into()),
    }
}

/// The project's `debug.toml` with the net picker's choice (its Debugger
/// settings and nets) written in, keeping the rest of the file but what
/// Logix Engine would refuse and the net lists the user dropped (a new
/// file from none, or from one that isn't valid TOML). The UI takes it in
/// as an edit, saved with the project.
#[tauri::command]
pub async fn update_debug_config(
    state: State<'_, AppState>,
    text: Option<String>,
    settings: debug_file::Settings,
    watch: Vec<String>,
    drive: Vec<String>,
    test_points: Vec<debug_file::TestPoint>,
    drop_lists: Vec<debug_file::NetList>,
) -> Result<String, UserError> {
    let engine = ready_engine(&state).await?;
    let ops = debug_file::operations(&settings, &watch, &drive, &test_points, &drop_lists);
    edited_debug_file(&engine, text.as_deref(), ops).await
}

/// The project's `debug.toml` with the Debugger window's layout written in
/// (its rows' order, formats and colors, read rate and chart span; `debug_window`'s
/// `debug-layout` event) by Logix Engine's `edit_debug_file` (`set_layout`),
/// or null when that changes nothing. The UI takes it in as an edit, saved
/// with the project.
#[tauri::command]
pub async fn update_debug_layout(
    state: State<'_, AppState>,
    text: String,
    layout: debug_window::DebugLayout,
) -> Result<Option<String>, UserError> {
    let engine = ready_engine(&state).await?;
    let op = serde_json::json!({"op": "set_layout", "layout": layout});
    match engine::debug::edit_file(&engine, Some(&text), vec![op]).await {
        Ok(e) => Ok(e.changed.then_some(e.text)),
        Err(EditError::NotToml(why)) => Err(anyhow!(why).into()),
        Err(EditError::Other(e)) => Err(e.context("Couldn't save the debugger's layout.").into()),
    }
}

/// The design for Debug's engine calls (`list_nets`, `check_debug_file`):
/// the project's current, possibly unsaved, files in a scratch folder of
/// their own (`scratch`, one per kind of call, so they never race), with
/// the board's pin file.
struct DebugDesign {
    board: String,
    variant: engine::Variant,
    boards_file: Option<engine::BoardsFolder>,
    dir: PathBuf,
    names: Vec<String>,
    constraint: Option<String>,
    defines: serde_json::Value,
}

impl DebugDesign {
    #[allow(clippy::too_many_arguments)]
    async fn prepare(
        state: &State<'_, AppState>,
        engine: &engine::Engine,
        scratch: &str,
        key: String,
        source_dir: Option<String>,
        project_dir: Option<String>,
        files: Vec<ProjectFile>,
        board: String,
        variant: engine::Variant,
        settings: BuildSettings,
    ) -> Result<Self, UserError> {
        let boards_file = boards_file(source_dir.as_deref(), project_dir.is_some());
        let root = platform::current_implemented()?
            .data_dir()?
            .join("_scratch")
            .join(scratch);
        // The pin file, so each port gets its pin and the board clock its MHz
        // (Debug's settings show them): only one of the board's kind, since
        // the engine refuses another; none when the board isn't found.
        let known = match engine::project_boards(engine, boards_file.as_ref()).await {
            Ok(Ok(merged)) if boards_file.is_some() => merged,
            _ => catalog(state).await?.boards,
        };
        let constraint = known
            .iter()
            .find(|b| b.id == board)
            .and_then(|info| {
                let wanted = info.pin_extension.as_deref()?;
                build_dir::constraint_file(&files, Some(wanted)).filter(|name| {
                    Path::new(name)
                        .extension()
                        .and_then(|e| e.to_str())
                        .is_some_and(|e| e.eq_ignore_ascii_case(wanted))
                })
            })
            .map(str::to_owned);
        let names: Vec<String> = files.iter().map(|f| f.name.clone()).collect();
        let dir = blocking(move || {
            build_dir::prepare(
                &root,
                &build_dir::BuildInput {
                    key: &key,
                    source_dir: source_dir.as_deref().map(Path::new),
                    files: &files,
                },
            )
            .context("Couldn't prepare the design's files.")
        })
        .await??;
        Ok(DebugDesign {
            board,
            variant,
            boards_file,
            dir,
            names,
            constraint,
            defines: settings.defines(),
        })
    }

    fn design(&self) -> engine::debug::Design<'_> {
        engine::debug::Design {
            board: &self.board,
            variant: &self.variant,
            custom_boards: self.boards_file.as_ref(),
            source_folder: &self.dir,
            files: &self.names,
            constraint_file: self.constraint.as_deref(),
            defines: self.defines.clone(),
        }
    }
}

/// The design's nets for the net picker (Logix Engine's `list_nets`), from
/// the project's current, possibly unsaved, files, with the debugger's
/// clocks, the board's UARTs and the bauds to offer.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn list_debug_nets(
    state: State<'_, AppState>,
    key: String,
    source_dir: Option<String>,
    project_dir: Option<String>,
    files: Vec<ProjectFile>,
    board: String,
    variant: engine::Variant,
    build: BuildSettings,
) -> Result<engine::debug::DebugNets, UserError> {
    let engine = ready_engine(&state).await?;
    let d = DebugDesign::prepare(
        &state,
        &engine,
        "nets",
        key,
        source_dir,
        project_dir,
        files,
        board,
        variant,
        build,
    )
    .await?;
    Ok(engine::debug::list_nets(&engine, &d.design())
        .await
        .context("Couldn't list the design's nets.")?)
}

/// The ports of the design's top module (Logix Engine's `list_ports`), from
/// the project's current, possibly unsaved, files, for the pin file's form.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn list_design_ports(
    state: State<'_, AppState>,
    key: String,
    source_dir: Option<String>,
    project_dir: Option<String>,
    files: Vec<ProjectFile>,
    board: String,
    variant: engine::Variant,
    build: BuildSettings,
) -> Result<serde_json::Value, UserError> {
    let engine = ready_engine(&state).await?;
    // One at a time in the scratch folder: the form asks again as the
    // project changes.
    static FOLDER: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _folder = FOLDER.lock().await;
    let d = DebugDesign::prepare(
        &state,
        &engine,
        "ports",
        key,
        source_dir,
        project_dir,
        files,
        board,
        variant,
        build,
    )
    .await?;
    Ok(engine::pins::list_ports(&engine, &d.design())
        .await
        .context("Couldn't list the design's ports.")?)
}

/// The board's pins, named and grouped, and its pin file's settings (Logix
/// Engine's `get_board_pins`), for the pin file's form.
#[tauri::command]
pub async fn board_pins(
    state: State<'_, AppState>,
    board: String,
    variant: engine::Variant,
    folder: Option<String>,
    saved: bool,
) -> Result<serde_json::Value, UserError> {
    let engine = ready_engine(&state).await?;
    let boards = boards_file(folder.as_deref(), saved);
    Ok(
        engine::pins::board_pins(&engine, &board, &variant, boards.as_ref())
            .await
            .context("Couldn't read the board's pins.")?,
    )
}

/// Reads or edits the pin file's text (Logix Engine's
/// `edit_constraint_file`), for its form. The engine gives the new text
/// back; the UI puts it in the editor, so Undo works and the build sees it.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn edit_pin_file(
    state: State<'_, AppState>,
    board: String,
    variant: engine::Variant,
    folder: Option<String>,
    saved: bool,
    text: String,
    ports: Option<serde_json::Value>,
    operations: serde_json::Value,
) -> Result<serde_json::Value, UserError> {
    let engine = ready_engine(&state).await?;
    let boards = boards_file(folder.as_deref(), saved);
    Ok(engine::pins::edit_pin_file(
        &engine,
        &board,
        &variant,
        boards.as_ref(),
        &text,
        ports.as_ref(),
        &operations,
    )
    .await
    .context("Couldn't read the pin file.")?)
}

/// What's wrong with the net picker's choice (Logix Engine's
/// `check_debug_file` against the design, on the file `update_debug_config`
/// would write), each problem at its place, for the picker to show there.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn check_debug_choice(
    state: State<'_, AppState>,
    key: String,
    source_dir: Option<String>,
    project_dir: Option<String>,
    files: Vec<ProjectFile>,
    board: String,
    variant: engine::Variant,
    build: BuildSettings,
    text: Option<String>,
    settings: debug_file::Settings,
    watch: Vec<String>,
    drive: Vec<String>,
    test_points: Vec<debug_file::TestPoint>,
    drop_lists: Vec<debug_file::NetList>,
) -> Result<Vec<engine::debug::Problem>, UserError> {
    let engine = ready_engine(&state).await?;
    let ops = debug_file::operations(&settings, &watch, &drive, &test_points, &drop_lists);
    let text = edited_debug_file(&engine, text.as_deref(), ops).await?;
    let d = DebugDesign::prepare(
        &state,
        &engine,
        "check",
        key,
        source_dir,
        project_dir,
        files,
        board,
        variant,
        build,
    )
    .await?;
    Ok(engine::debug::check_design(&engine, &text, &d.design())
        .await
        .context("Couldn't check the debugger's settings.")?)
}

/// Ends the debug session (Stop, or the debug window's close).
#[tauri::command]
pub async fn stop_debug(app: AppHandle, state: State<'_, AppState>) -> Result<bool, UserError> {
    Ok(end_debug(&app, &state, true).await)
}

/// Brings the project's Debugger window to the front, if open (the net
/// picker its Choose nets… opened was cancelled).
#[tauri::command]
pub async fn focus_debug_window(app: AppHandle, key: String) {
    let app2 = app.clone();
    on_main_thread(&app, move || debug_window::focus(&app2, &key)).await;
}

/// Ends the open debug session, if any, and with `close_window` closes its
/// window. Returns whether one was open.
async fn end_debug(app: &AppHandle, state: &AppState, close_window: bool) -> bool {
    let Some((key, session)) = state.debug.lock().unwrap().take() else {
        return false;
    };
    if close_window {
        let app2 = app.clone();
        let k = key.clone();
        on_main_thread(app, move || debug_window::close(&app2, &k)).await;
    }
    if let Ok(engine) = ready_engine(state).await {
        if let Err(e) = engine::debug::close(&engine, &session).await {
            crate::log!("Debug: couldn't close {session}: {e:#}");
        }
    }
    crate::log!("Debug: closed {session}");
    true
}

/// A debug window was closed: ends its session, if it's the open one.
pub async fn end_debug_of_window(app: &AppHandle, label: &str) {
    let state = app.state::<AppState>();
    let ours = state
        .debug
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(|(key, _)| debug_window::label(key) == label);
    if ours {
        end_debug(app, &state, false).await;
        let _ = app.emit("debug-ended", ());
    }
}

/// Whether Verify lints (Settings > "Show lint warnings on Verify").
fn lint_on_verify() -> bool {
    match (settings_path(), builtin_projects_dir()) {
        (Ok(path), Ok(builtin)) => settings::load(&path).preferences(&builtin).lint_on_verify,
        _ => true,
    }
}

/// Stops the running build, upload, test or simulation, if any. Returns
/// whether one was running.
#[tauri::command]
pub fn cancel_task(state: State<'_, AppState>) -> bool {
    match state.task_cancel.lock().unwrap().as_ref() {
        Some(cancel) => {
            cancel.cancel();
            true
        }
        None => false,
    }
}

/// The diagram the project's Diagram window asked for (`diagram-request`)
/// ended: when it has no new page, the window says so, with the problem if
/// there was one.
#[tauri::command]
pub fn diagram_ended(app: AppHandle, key: String, problem: Option<String>) {
    diagram_window::ended(&app, &key, problem.as_deref());
}

/// The result of Auto Format.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FormatResult {
    ok: bool,
    /// The formatted text, if formatting succeeded.
    text: Option<String>,
    diagnostics: Vec<outcome::Diagnostic>,
    /// The files the engine checked (`checked_files`): the file.
    checked_files: Vec<String>,
}

/// Formats one file's text with the engine's `format` (Verible) in a
/// scratch folder and returns the result; Verible's output goes to the
/// console. The project folder isn't touched.
#[tauri::command]
pub async fn format_file(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    text: String,
    settings: BuildSettings,
) -> Result<FormatResult, UserError> {
    if !project::is_hdl_source(&name) {
        return Err(anyhow!(
            "Auto Format works on Verilog and SystemVerilog files (.v .sv .vh .svh)."
        )
        .into());
    }
    // As a build does with a value it can't use.
    if let Some(problem) = settings.problem {
        return Err(anyhow!(problem).into());
    }
    let _formatting = state.format.lock().await;
    // Auto Format runs beside a task: the engine checks its packages only
    // when no task is running, since a switch must never happen during
    // another call.
    let engine = {
        let no_task = state.task.try_lock();
        engine_for_task(&app, &state, console_log(&app), no_task.is_ok()).await?
    };
    let root = platform::current_implemented()?
        .data_dir()?
        .join("_scratch")
        .join("format");
    let file = ProjectFile {
        name: name.clone(),
        text,
    };
    let dir = blocking(move || {
        build_dir::prepare_texts(&root, &[file]).context("Couldn't prepare formatting.")
    })
    .await??;
    let outcome = engine::format_file(
        &engine,
        &dir,
        &name,
        &settings.verible_options(),
        console_events(&app),
    )
    .await
    .context("Couldn't run Logix Engine.")?;
    let text = if outcome.ok {
        let path = dir.join(&name);
        Some(
            tokio::fs::read_to_string(&path)
                .await
                .with_context(|| format!("can't read {}", path.display()))?,
        )
    } else {
        None
    };
    Ok(FormatResult {
        ok: outcome.ok,
        text,
        diagnostics: outcome.diagnostics,
        checked_files: outcome.checked_files,
    })
}

/// The scratch folder Logix Engine reads names in, one request at a time:
/// Rename's box asks at every key.
static NAMES_FOLDER: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// The project's current files, written in that folder.
async fn names_folder(
    files: Vec<ProjectFile>,
) -> Result<(std::path::PathBuf, Vec<ProjectFile>), UserError> {
    let root = platform::current_implemented()?
        .data_dir()?
        .join("_scratch")
        .join("rename");
    Ok(blocking(move || {
        build_dir::prepare_texts(&root, &files)
            .context("Couldn't write the project's files for Logix Engine.")
            .map(|dir| (dir, files))
    })
    .await??)
}

/// Where the name at a place is declared, in the project's current, possibly
/// unsaved, files (Go to Definition; Logix Engine's `find_definition`).
#[tauri::command]
pub async fn find_definition(
    state: State<'_, AppState>,
    files: Vec<ProjectFile>,
    at: engine::NameUse,
) -> Result<engine::Definition, UserError> {
    let engine = ready_engine(&state).await?;
    let _folder = NAMES_FOLDER.lock().await;
    let (dir, files) = names_folder(files).await?;
    Ok(engine::find_definition(&engine, &dir, &files, &at)
        .await
        .context("Couldn't look for the definition.")?)
}

/// Every use of a name (at a place, or a port of `main`) in the project's
/// current, possibly unsaved, files, whether `new_name` can take its place,
/// and what Project Settings' `clocks` then become (Edit > Rename; Logix
/// Engine's `find_name_uses`). It changes nothing: the UI replaces the name
/// in the project in memory.
#[tauri::command]
pub async fn find_name_uses(
    state: State<'_, AppState>,
    files: Vec<ProjectFile>,
    at: engine::NameAt,
    new_name: Option<String>,
    clocks: Vec<String>,
    pin_extension: Option<String>,
) -> Result<engine::NameUses, UserError> {
    let engine = ready_engine(&state).await?;
    let _folder = NAMES_FOLDER.lock().await;
    let (dir, files) = names_folder(files).await?;
    Ok(engine::find_name_uses(
        &engine,
        &dir,
        &files,
        &at,
        new_name.as_deref(),
        &clocks,
        pin_extension.as_deref(),
    )
    .await
    .context("Couldn't look for the name.")?)
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Settings (File > Settings)
// ---------------------------------------------------------------------------

fn builtin_projects_dir() -> anyhow::Result<std::path::PathBuf> {
    project::builtin_projects_root().context("can't find the Documents folder")
}

/// The current preferences, with defaults filled in.
#[tauri::command]
pub fn get_preferences() -> Result<settings::Preferences, UserError> {
    let path = settings_path()?;
    Ok(settings::load(&path).preferences(&builtin_projects_dir()?))
}

/// Saves the preferences, applies the window ones (scale, theme), and
/// returns them as stored.
#[tauri::command]
pub fn set_preferences(
    window: tauri::WebviewWindow,
    preferences: settings::Preferences,
) -> Result<settings::Preferences, UserError> {
    let path = settings_path()?;
    let builtin = builtin_projects_dir()?;
    let mut stored = settings::load(&path);
    stored.set_preferences(&preferences, &builtin)?;
    settings::save(&path, &stored).context("Couldn't save the settings.")?;
    let prefs = stored.preferences(&builtin);
    apply_window_preferences(&window, &prefs);
    for diagram in crate::diagram_window::windows(window.app_handle()) {
        apply_window_preferences(&diagram, &prefs);
    }
    Ok(prefs)
}

/// Applies the preferences that belong to the window: interface scale and
/// theme (light/dark title bar and controls).
pub fn apply_window_preferences(window: &tauri::WebviewWindow, prefs: &settings::Preferences) {
    let _ = window.set_zoom(f64::from(prefs.ui_scale.unwrap_or(100)) / 100.0);
    let _ = window.set_theme(match prefs.theme {
        settings::Theme::System => None,
        settings::Theme::Light => Some(tauri::Theme::Light),
        settings::Theme::Dark => Some(tauri::Theme::Dark),
    });
}

/// At startup: applies the stored window preferences.
pub fn apply_stored_window_preferences(window: &tauri::WebviewWindow) {
    if let (Ok(path), Ok(builtin)) = (settings_path(), builtin_projects_dir()) {
        apply_window_preferences(window, &settings::load(&path).preferences(&builtin));
    }
}

/// Asks for a folder (Settings > Browse). `None` if cancelled.
#[tauri::command]
pub async fn choose_folder_dialog(
    app: AppHandle,
    start: Option<String>,
) -> Result<Option<String>, UserError> {
    let mut dialog = app.dialog().file().set_title("Choose the Projects Folder");
    if let Some(dir) = start.map(std::path::PathBuf::from).filter(|d| d.is_dir()) {
        dialog = dialog.set_directory(dir);
    }
    let Some(picked) = blocking(move || dialog.blocking_pick_folder()).await? else {
        return Ok(None);
    };
    let dir = picked
        .into_path()
        .map_err(|e| anyhow!("{e}"))
        .context("Couldn't use that folder.")?;
    Ok(Some(dir.to_string_lossy().into_owned()))
}

/// Where IDE settings are kept.
fn settings_path() -> anyhow::Result<std::path::PathBuf> {
    settings::default_path()
}

/// Remembers `dir` as the project to reopen next time and the most recent
/// one (File > Open Recent). Best effort.
fn remember_project(app: &AppHandle, dir: &Path) {
    if let Ok(path) = settings_path() {
        if let Err(e) = settings::remember_project(&path, dir) {
            crate::log!("Can't save settings: {e:#}");
        }
    }
    crate::menu::refresh(app);
}

/// Reopens the project last opened or saved. `None` if there isn't one.
#[tauri::command]
pub async fn open_last_project() -> Result<Option<ProjectDoc>, UserError> {
    let Some(dir) = settings::load(&settings_path()?).last_project else {
        return Ok(None);
    };
    let loaded = blocking(move || project::load(&dir).context("Couldn't reopen the last project."))
        .await??;
    Ok(Some(loaded.into()))
}

/// File > New Project: an unsaved project for `board` (or
/// else the last chosen board, or the default one) with the board's pins
/// and a design that does nothing yet: its Bare Minimum (see
/// `open_bare_minimum`). It builds right away.
#[tauri::command]
pub async fn new_project(board: Option<String>) -> Result<ProjectDoc, UserError> {
    // A new project always has a board: the given one, the last one chosen,
    // or else the default.
    let board = board.unwrap_or_else(last_board);
    open_bare_minimum(board).await
}

/// A board's Bare Minimum project (Examples): its pins and a design that
/// does nothing yet, generated for every catalog board (`examples.rs`,
/// `BARE_MINIMUM`), as a new, unsaved project; its other files, such as a
/// data file, are copied on the first save, as an example's.
#[tauri::command]
pub async fn open_bare_minimum(board: String) -> Result<ProjectDoc, UserError> {
    if !examples::has_bare_minimum(&board) {
        return Ok(no_pins_doc(board));
    }
    example_doc(board, examples::BARE_MINIMUM, "untitled".into()).await
}

/// A new project for a board without a Bare Minimum: an empty design.
fn no_pins_doc(board: String) -> ProjectDoc {
    ProjectDoc {
        dir: None,
        template_dir: None,
        name: "untitled".into(),
        files: vec![ProjectFile {
            name: project::MAIN_FILE.into(),
            text: examples::EMPTY_MAIN.into(),
        }],
        board: Some(board),
        variant: project::Variant::new(),
        serial_baud: None,
        build: BuildSettings::default(),
    }
}

/// The recent project folders, newest first (the start screen's list).
#[tauri::command]
pub fn recent_projects() -> Vec<String> {
    crate::menu::recent_projects()
        .into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

/// The board for new projects: the last one chosen, or the default.
#[tauri::command]
pub fn last_board() -> String {
    settings_path()
        .ok()
        .and_then(|p| settings::load(&p).last_board)
        .unwrap_or_else(|| examples::DEFAULT_BOARD.to_string())
}

/// The variant of the last chosen board (empty: its default).
#[tauri::command]
pub fn last_variant() -> project::Variant {
    settings_path()
        .ok()
        .map(|p| settings::load(&p).last_variant)
        .unwrap_or_default()
}

/// Remembers the board and variant the user chose, for new projects.
#[tauri::command]
pub fn set_last_board(board: String, variant: project::Variant) -> Vec<String> {
    let Ok(path) = settings_path() else {
        return Vec::new();
    };
    match settings::remember_board(&path, &board, &variant) {
        Ok(recent) => recent,
        Err(e) => {
            crate::log!("Can't save settings: {e:#}");
            settings::load(&path).recent_boards
        }
    }
}

/// The boards chosen most recently, newest first (the board picker's
/// "Recently used" group).
#[tauri::command]
pub fn recent_boards() -> Vec<String> {
    settings_path()
        .ok()
        .map(|p| settings::load(&p).recent_boards)
        .unwrap_or_default()
}

/// File > Close Project: the next start shows the start screen instead of
/// reopening the closed project. Best effort.
#[tauri::command]
pub fn close_project() {
    if let Ok(path) = settings_path() {
        if let Err(e) = settings::clear_last_project(&path) {
            crate::log!("Can't save settings: {e:#}");
        }
    }
}

/// Asks the user for a project folder and loads it. `None` if cancelled.
#[tauri::command]
pub async fn open_project_dialog(app: AppHandle) -> Result<Option<ProjectDoc>, UserError> {
    let mut dialog = app.dialog().file().set_title("Open Project");
    if let Some(dir) = project::default_projects_root().filter(|d| d.is_dir()) {
        dialog = dialog.set_directory(dir);
    }
    let Some(picked) = blocking(move || dialog.blocking_pick_folder()).await? else {
        return Ok(None);
    };
    let dir = picked
        .into_path()
        .map_err(|e| anyhow!("{e}"))
        .context("Couldn't open that folder.")?;
    let loaded = blocking(move || project::load(&dir)).await??;
    remember_project(&app, &loaded.dir);
    Ok(Some(loaded.into()))
}

/// Saves the project in its existing folder. `removed` lists files that were
/// deleted or renamed since the last save.
// A Tauri command: its arguments are the UI call's named fields.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn save_project(
    app: AppHandle,
    dir: String,
    files: Vec<ProjectFile>,
    removed: Vec<String>,
    board: Option<String>,
    variant: project::Variant,
    serial_baud: Option<u32>,
    build: BuildSettings,
) -> Result<(), UserError> {
    let saved_dir = std::path::PathBuf::from(&dir);
    blocking(move || {
        project::save(
            Path::new(&dir),
            &files,
            &removed,
            board.as_deref(),
            &variant,
            serial_baud,
            &build,
        )
        .context("Couldn't save the project.")
    })
    .await??;
    remember_project(&app, &saved_dir);
    Ok(())
}

/// Opens the project in `dir` (File > Open Recent). If it can't be
/// opened (e.g. the folder was moved), it's removed from the recent list.
#[tauri::command]
pub async fn open_project_at(app: AppHandle, dir: String) -> Result<ProjectDoc, UserError> {
    let path = std::path::PathBuf::from(&dir);
    let to_load = path.clone();
    match blocking(move || project::load(&to_load)).await? {
        Ok(loaded) => {
            remember_project(&app, &loaded.dir);
            Ok(loaded.into())
        }
        Err(e) => {
            if let Ok(settings_file) = settings_path() {
                let _ = settings::forget_project(&settings_file, &path);
            }
            crate::menu::refresh(&app);
            Err(e
                .context(format!(
                    "Couldn't open \"{}\". It was removed from Open Recent.",
                    project::project_name(&path)
                ))
                .into())
        }
    }
}

/// Opens the project folder in the system's file manager (Finder).
#[tauri::command]
pub fn show_project_folder(dir: String) -> Result<(), UserError> {
    let platform = platform::current_implemented()?;
    platform
        .reveal_folder(Path::new(&dir))
        .context("Couldn't show the project folder.")?;
    Ok(())
}

/// Puts the project folder's path on the clipboard, quoted for the shell
/// when it needs it (a space, for one), to paste after `cd` in a terminal.
/// Returns the text copied.
#[tauri::command]
pub fn copy_project_path(dir: String) -> Result<String, UserError> {
    let platform = platform::current_implemented()?;
    let text = platform.shell_path(&dir);
    platform
        .copy_text(&text)
        .context("Couldn't copy the project folder's path.")?;
    Ok(text)
}

/// Asks for a new project name and location, then creates the project
/// there, copying the other contents of `source_dir` (except `removed`) if
/// given. The dialog starts next to `project_dir`, the project's own
/// folder (none for a project never saved). `None` if cancelled.
#[tauri::command]
// A Tauri command: its arguments are the UI call's named fields.
#[allow(clippy::too_many_arguments)]
pub async fn save_project_as_dialog(
    app: AppHandle,
    project_dir: Option<String>,
    source_dir: Option<String>,
    suggested_name: String,
    files: Vec<ProjectFile>,
    removed: Vec<String>,
    board: Option<String>,
    variant: project::Variant,
    serial_baud: Option<u32>,
    build: BuildSettings,
) -> Result<Option<ProjectDoc>, UserError> {
    let mut dialog = app.dialog().file().set_title("Save Project As");
    // Start next to the project's own folder (a project never saved, even
    // one copied from an example, starts in the projects folder), never
    // inside a project, with a name nothing there has yet.
    if let Some(root) = project::default_projects_root() {
        let _ = std::fs::create_dir_all(&root);
        let start = project::save_as_start(project_dir.as_deref().map(Path::new), &root);
        let name = project::unique_name(&start, &suggested_name);
        dialog = dialog.set_directory(start).set_file_name(name);
    } else {
        dialog = dialog.set_file_name(suggested_name);
    }
    let Some(picked) = blocking(move || dialog.blocking_save_file()).await? else {
        return Ok(None);
    };
    let target = picked
        .into_path()
        .map_err(|e| anyhow!("{e}"))
        .context("Couldn't use that location.")?;
    let target = project::normalize_new_project_path(&target);
    let created = blocking(move || {
        project::save_as(
            &target,
            source_dir.as_deref().map(Path::new),
            &files,
            &removed,
            board.as_deref(),
            &variant,
            serial_baud,
            &build,
            |old| {
                platform::move_to_trash(old).context("Couldn't replace the old project.")?;
                crate::log!(
                    "Moved {} to the {} (replaced by Save As)",
                    old.display(),
                    crate::platform::trash_name()
                );
                Ok(())
            },
        )?;
        project::load(&target)
    })
    .await??;
    remember_project(&app, &created.dir);
    Ok(Some(created.into()))
}

/// Checks a name for a new or renamed file. Returns a message for the user
/// if it can't be used, or `None` if it's fine.
#[tauri::command]
pub fn check_file_name(name: String, existing: Vec<String>) -> Option<String> {
    project::check_new_file_name(&name, &existing).err()
}

/// Asks the user to confirm an action. True if confirmed. A warning (for
/// something destructive) unless `kind` is "info" (for an offer, such as
/// saving a project that has no folder yet).
#[tauri::command]
pub async fn ask_confirm(
    app: AppHandle,
    title: String,
    message: String,
    ok_label: String,
    kind: Option<String>,
) -> Result<bool, UserError> {
    let kind = match kind.as_deref() {
        Some("info") => MessageDialogKind::Info,
        _ => MessageDialogKind::Warning,
    };
    let dialog = app
        .dialog()
        .message(message)
        .title(title)
        .kind(kind)
        .buttons(MessageDialogButtons::OkCancelCustom(
            ok_label,
            "Cancel".into(),
        ));
    blocking(move || dialog.blocking_show()).await
}

/// Asks what to do with unsaved changes: "save", "discard" or "cancel".
#[tauri::command]
pub async fn ask_save_changes(app: AppHandle, name: String) -> Result<String, UserError> {
    const SAVE: &str = "Save";
    const DISCARD: &str = "Don't Save";
    const CANCEL: &str = "Cancel";
    // The app test can't answer a system dialog, and macOS keeps it on the
    // screen after the test's app is closed.
    if cfg!(feature = "test-control") {
        crate::log!("Test control: doesn't save the changes to {name}");
        return Ok("discard".into());
    }
    let dialog = app
        .dialog()
        .message("Your changes will be lost if you don't save them.")
        .title(format!("Save changes to \"{name}\"?"))
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            SAVE.into(),
            DISCARD.into(),
            CANCEL.into(),
        ));
    let answer = match blocking(move || dialog.blocking_show_with_result()).await? {
        MessageDialogResult::Yes => "save",
        MessageDialogResult::No => "discard",
        MessageDialogResult::Custom(label) if label == SAVE => "save",
        MessageDialogResult::Custom(label) if label == DISCARD => "discard",
        _ => "cancel",
    };
    Ok(answer.into())
}

/// Updates the window title and the unsaved-changes flag used when closing.
#[tauri::command]
pub fn set_document_state(
    window: tauri::WebviewWindow,
    state: State<'_, AppState>,
    name: String,
    dirty: bool,
) {
    state.dirty.store(dirty, Ordering::SeqCst);
    let marker = if dirty { "● " } else { "" };
    // As in the Arduino IDE: e.g. "blinky | Logix IDE 2026.11.12", or
    // "● blinky | Logix IDE 2026.11.12" with unsaved changes.
    let version = crate::version::APP_VERSION;
    // No project (the start screen): just the app's name.
    let title = if name.is_empty() {
        "Logix IDE".to_string()
    } else {
        format!("{marker}{name} | Logix IDE {version}")
    };
    let _ = window.set_title(&title);
}

/// Shows the right-click menu of the output pane, the Serial Monitor or
/// Wizard code (see `menu::show_text_menu`).
#[tauri::command]
pub fn show_text_menu(
    window: tauri::WebviewWindow,
    copy: bool,
    clear: bool,
    paste: Option<bool>,
) -> Result<(), UserError> {
    crate::menu::show_text_menu(&window, copy, clear, paste).context("Can't show the text menu")?;
    Ok(())
}

/// Shows the editor's right-click menu (see `menu::show_editor_menu`),
/// with the items the menu state allows.
#[tauri::command]
pub fn show_editor_menu(
    window: tauri::WebviewWindow,
    state: State<'_, AppState>,
    module: Option<String>,
    name: Option<String>,
) -> Result<(), UserError> {
    let menu_state = state.menu_state.lock().unwrap().clone();
    let module = module.filter(|m| project::is_verilog_identifier(m));
    crate::menu::show_editor_menu(&window, &menu_state, module.as_deref(), name.as_deref())
        .context("Can't show the editor menu")?;
    Ok(())
}

/// What the menu items can act on now (see `menu::MenuState`). The menu bar
/// is rebuilt only when it changes.
#[tauri::command]
pub fn set_menu_state(app: AppHandle, state: State<'_, AppState>, menu: crate::menu::MenuState) {
    let (changed, same_items) = {
        let mut current = state.menu_state.lock().unwrap();
        let changed = *current != menu;
        let same_items = crate::menu::same_items(&current, &menu);
        *current = menu.clone();
        (changed, same_items)
    };
    // Only a different set of items rebuilds the menu bar: anything else
    // is updated in place, which doesn't redraw the window.
    if changed && !(same_items && crate::menu::update(&app, &menu)) {
        crate::menu::refresh(&app);
    }
}

/// Appends lines the output pane showed to the log file (see `logging.rs`).
#[tauri::command]
pub fn log_output(lines: Vec<String>) {
    crate::logging::output(&lines);
}

/// Closes the window after the UI has handled unsaved changes.
#[tauri::command]
pub fn close_window(window: tauri::WebviewWindow, state: State<'_, AppState>) {
    state.force_close.store(true, Ordering::SeqCst);
    let _ = window.close();
}

/// Runs blocking work (dialogs, file I/O) off the async runtime.
async fn blocking<T, F>(f: F) -> Result<T, UserError>
where
    F: FnOnce() -> T + Send + 'static,
    T: Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| UserError::from(anyhow!("internal error: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use anyhow::Context;

    #[test]
    fn user_error_splits_message_and_details() {
        let err = Err::<(), _>(anyhow::anyhow!("dns error"))
            .context("Couldn't download Logix Engine.")
            .unwrap_err();
        let user = UserError::from(err);
        assert_eq!(user.message, "Couldn't download Logix Engine.");
        assert_eq!(user.details, "Couldn't download Logix Engine.: dns error");
    }
}

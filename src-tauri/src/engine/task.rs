//! Verify, Upload, Run Tests, Simulate and Show Project Diagram with the engine, in
//! a prepared build folder (see `build_dir`): Verify is `build` with
//! `lint` (unless turned off: the engine lints first and merges the
//! problems); Upload is `build`, `list_devices` then `program_board`; the
//! others are `test`, `simulate` and `diagram`. The tools' live output goes to
//! the console and the engine's phases to the status bar.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;

use anyhow::{Context, Result};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use super::client::{CallOptions, Engine, OutputKind, OutputLevel, OutputLine, ToolResult};
use super::phase_sink;
use crate::build_settings::BuildSettings;
use crate::outcome::{
    BuildReport, Clock, Diagnostic, Resource, Severity, Task, TaskEvent, TaskOutcome,
    TestbenchResult,
};
use crate::project;

/// The design's top module: always main (see CLAUDE.md, Project on disk).
pub const TOP_MODULE: &str = "main";

/// Shown when the project has no pin file.
pub const NO_CONSTRAINT_FILE: &str = "The project has no pin file (e.g. pinout.pcf) for the board. Start a new project with the board selected, or open one of the board's examples.";

/// The engine's `driver.needed` on Linux: a udev rule, not a driver.
#[cfg(test)]
const UDEV_RULE: &str = "udev-rule";

/// The engine's action when the build failed its clock check.
pub const FIX_CLOCKS: &str = "fix_clocks";

/// Its action when the build has warnings and the project treats them as
/// errors.
pub const FIX_WARNINGS: &str = "fix_warnings";

/// Upload's outcome action when several devices fit the board.
pub const SELECT_DEVICE: &str = "select_device";

/// Upload's device from the devices that fit the build: the only one, or
/// else the error to report (as the engine's errors look, with the
/// engine's `status` message and action: the host picks, the engine words
/// it) and, with several, the candidates.
fn pick_device(
    list: &super::DeviceList,
) -> std::result::Result<String, (Value, Vec<super::UsbDevice>)> {
    // The engine's words for what it found ("The Alhambra II isn't
    // connected. …"), with its action code; not the action's description,
    // which repeats the message for people.
    let status = |code: Option<&str>| {
        let s = list.status.as_ref();
        json!({
            "category": "setup",
            "message": s.map_or("", |s| s.message.as_str()),
            "action": {"code": code.or(s.and_then(|s| s.action.as_deref()))},
        })
    };
    match list.devices.as_slice() {
        [one] => Ok(one.id.clone()),
        // Windows: a board Windows gave another driver (such as FTDI's) can
        // be one the engine can't open: Upload offers its driver.
        [] if let Some(u) = list
            .unreachable
            .iter()
            .find(|u| u.driver.as_ref().is_some_and(|d| !d.ready)) =>
        {
            Ok(u.id.clone())
        }
        [] => Err((status(None), Vec::new())),
        several => Err((status(Some(SELECT_DEVICE)), several.to_vec())),
    }
}

/// The device Upload uses, when its board's programmer needs a driver it
/// doesn't have yet (Windows: the engine's `driver` isn't ready).
fn driver_needed(list: &super::DeviceList, id: &str) -> Option<crate::outcome::DriverDevice> {
    let (label, who, driver) = list
        .devices
        .iter()
        .find(|d| d.id == id)
        .map(|d| (&d.label, &d.who, &d.driver))
        .or_else(|| {
            list.unreachable
                .iter()
                .find(|u| u.id == id)
                .map(|u| (&u.label, &u.who, &u.driver))
        })?;
    let driver = driver.as_ref().filter(|d| !d.ready)?;
    Some(crate::outcome::DriverDevice {
        id: id.to_string(),
        label: label.clone(),
        who: who.clone(),
        driver: driver.clone(),
    })
}

/// What `choose_device` decided: the device, with the list it came from.
enum Choice {
    Device(String, Box<super::DeviceList>),
    /// The outcome says why Upload can't go on.
    Stop,
    Cancelled,
}

/// What to run the task on.
pub struct TaskInput<'a> {
    pub board: &'a str,
    /// The board variant, as the engine's selector (e.g. `{"connection":
    /// "usb", "memory": "ram"}`); `None` for the board's default.
    pub board_variant: Option<&'a super::Variant>,
    /// The project's build settings: its macros go to every tool that
    /// reads the design, the others to `build`.
    pub settings: &'a BuildSettings,
    /// The project's custom boards folder (`boards/` in the project
    /// folder, on disk), as `custom_boards_folder` with every engine call
    /// that deals with boards, when the project has one, with the
    /// `display_paths` that name it. Problems in it stop the task before it
    /// runs (`boards_problem_outcome`).
    pub custom_boards: Option<&'a super::BoardsFolder>,
    /// The prepared build folder: the project's files and other contents.
    pub source_folder: &'a Path,
    /// The project's file names (top-level files).
    pub files: &'a [String],
    /// The pin constraint file, if the project has one.
    pub constraint_file: Option<&'a str>,
    /// Lint before building (Verify only; Settings).
    pub lint: bool,
    /// The testbench for Run Tests (all if `None`) and Simulate, or the
    /// module to draw for Show Project Diagram (`main` if `None`).
    pub target: Option<&'a str>,
    /// For Upload: the device the user chose (an engine device ID), when
    /// several fit the board. `None` lets Upload pick the only one.
    pub device: Option<&'a str>,
    /// For Debug: the serial port the debugger's uplink is on, when it's
    /// on pins (a USB serial adapter's port, chosen in the net picker);
    /// `None` opens the board's UART.
    pub debug_port: Option<&'a str>,
    /// For Upload (Windows): install the driver the device needs first
    /// (`install_driver`), which the user agreed to; with `allow_same_ids`
    /// also when other connected devices have the same USB IDs.
    pub install_driver: bool,
    pub allow_same_ids: bool,
    /// For Verify: draw the diagram again after a successful build, for
    /// the project's open Diagram window.
    pub redraw_diagram: bool,
    /// The module the diagram starts at (`main` if `None`), for Show
    /// Diagram and the redraw.
    pub diagram_module: Option<String>,
    /// Values for that module's own parameters, for a Code Wizard's module
    /// drawn on its own.
    pub diagram_parameters: BTreeMap<String, String>,
}

/// The engine's build folder inside the prepared folder: `_build` (the
/// engine wants "build" in one of its last two names). It is kept between
/// builds of the same project (`build_dir`), so up-to-date builds are fast.
pub fn build_folder(source_folder: &Path) -> PathBuf {
    source_folder.join("_build")
}

/// Debug's build folder, next to `_build`: a debug build has the debugger
/// in it, so it never replaces Upload's build (and both stay up to date).
pub const DEBUG_BUILD_DIR: &str = "_build_debug";

/// The project's debug file, which Debug builds with (the engine's
/// `debug_file`; `crate::debug_file` reads and writes it).
pub const DEBUG_FILE: &str = "debug.toml";

/// The engine's build folder for `task`.
fn task_build_folder(task: Task, source_folder: &Path) -> PathBuf {
    if task == Task::Debug {
        source_folder.join(DEBUG_BUILD_DIR)
    } else {
        build_folder(source_folder)
    }
}

/// The design files: Verilog and SystemVerilog sources (Logix Engine's
/// `hdl_extensions` `source`, `formats`), without testbenches and include
/// files (the engine finds those itself).
pub(super) fn design_files(files: &[String]) -> Vec<String> {
    let formats = crate::formats::current();
    files
        .iter()
        .filter(|f| formats.is_source(f) && !project::is_testbench(f))
        .cloned()
        .collect()
}

/// A task that can't start because the project's custom boards file has
/// problems: they are its diagnostics, marked in the file like build
/// errors.
pub fn boards_problem_outcome(problem: &super::catalog::BoardsProblem) -> TaskOutcome {
    let mut diagnostics = problem.diagnostics.clone();
    if diagnostics.is_empty() {
        // Still in the file, so the status line can say which file.
        diagnostics.push(Diagnostic {
            file: Some(crate::project::CUSTOM_BOARDS_FOLDER.into()),
            ..error(&problem.message)
        });
    }
    TaskOutcome {
        ok: false,
        diagnostics,
        testbenches: Vec::new(),
        report: None,
        cancelled: false,
        diagram_page: None,
        seconds: 0.0,
        action: None,
        devices: Vec::new(),
        driver_device: None,
        same_ids: None,
        uart_ports: Vec::new(),
        wave_page: None,
        checked_files: Vec::new(),
        debug_session: None,
        debug_url: None,
    }
}

/// An outcome before the task has run: not done yet.
fn new_outcome() -> TaskOutcome {
    TaskOutcome {
        ok: false,
        diagnostics: Vec::new(),
        testbenches: Vec::new(),
        report: None,
        cancelled: false,
        diagram_page: None,
        seconds: 0.0,
        action: None,
        devices: Vec::new(),
        driver_device: None,
        same_ids: None,
        uart_ports: Vec::new(),
        wave_page: None,
        checked_files: Vec::new(),
        debug_session: None,
        debug_url: None,
    }
}

/// Runs `task` with the engine. `on_event` gets console lines and
/// progress.
pub async fn run<F>(
    engine: &Engine,
    task: Task,
    input: &TaskInput<'_>,
    on_event: F,
    cancel: &CancellationToken,
) -> Result<TaskOutcome>
where
    F: Fn(TaskEvent) + Send + Sync + Clone + 'static,
{
    let started = Instant::now();
    let runner = Runner {
        engine,
        on_event,
        cancel,
        sources: design_files(input.files),
        custom_boards_folder: super::boards_fields(input.custom_boards).0,
        display_paths: super::boards_fields(input.custom_boards).1,
        folder: input.source_folder.to_string_lossy().into_owned(),
        build_folder: task_build_folder(task, input.source_folder),
        board: input.board.to_string(),
        defines: input.settings.defines(),
    };
    let mut outcome = new_outcome();
    // A setting in the project file that isn't right, such as after an edit
    // by hand: said instead of ignored.
    if let Some(problem) = &input.settings.problem {
        outcome.diagnostics.push(error(problem));
        return Ok(outcome);
    }
    let finished = match task {
        Task::Build | Task::Upload | Task::Report | Task::Debug => {
            let finished = runner.build(task, input, &mut outcome).await?;
            if finished && outcome.ok && task == Task::Build && input.redraw_diagram {
                // The open Diagram window shows the design as just
                // verified. Its problems are Verify's already.
                let mut drawn = new_outcome();
                match runner.diagram(input, &mut drawn).await {
                    Ok(true) if drawn.ok => outcome.diagram_page = drawn.diagram_page,
                    Ok(_) => crate::log!("Verify: the diagram wasn't redrawn"),
                    Err(e) => crate::log!("Verify: can't redraw the diagram: {e:#}"),
                }
            }
            finished
        }
        Task::Test => runner.test(input, &mut outcome).await?,
        Task::Simulate => runner.simulate(input, &mut outcome).await?,
        Task::Diagram => runner.diagram(input, &mut outcome).await?,
    };
    if !finished {
        outcome.ok = false;
        outcome.cancelled = true;
    }
    outcome.seconds = started.elapsed().as_secs_f64();
    Ok(outcome)
}

/// Runs one task's engine calls. Each step returns `Ok(false)` when it was
/// stopped (the Stop button), so the remaining steps are skipped.
struct Runner<'a, F> {
    engine: &'a Engine,
    on_event: F,
    cancel: &'a CancellationToken,
    /// The design files (`design_files`).
    sources: Vec<String>,
    /// The prepared folder, as the engine's `source_folder`.
    folder: String,
    /// The project's custom boards file (or null), for every engine call
    /// that deals with boards, and how messages name it (`display_paths`).
    custom_boards_folder: Value,
    display_paths: Value,
    build_folder: PathBuf,
    /// The project's board, which the engine names devices by.
    board: String,
    /// The project's macros, as the engine's `defines`.
    defines: Value,
}

impl<F> Runner<'_, F>
where
    F: Fn(TaskEvent) + Send + Sync + Clone + 'static,
{
    /// Calls an engine tool, with its live output in the console and its
    /// phases in the status bar.
    async fn call(&self, name: &str, args: Value) -> Result<ToolResult> {
        let options = live_options(self.on_event.clone(), Some(self.cancel.clone()));
        self.engine.call_with(name, args, options).await
    }

    fn line(&self, line: String) {
        (self.on_event)(TaskEvent::line(line));
    }

    fn build_folder(&self) -> String {
        self.build_folder.to_string_lossy().into_owned()
    }

    /// Verify (build with lint) or Upload (build, then program the board).
    async fn build(
        &self,
        task: Task,
        input: &TaskInput<'_>,
        outcome: &mut TaskOutcome,
    ) -> Result<bool> {
        let Some(constraint_file) = input.constraint_file else {
            outcome.diagnostics.push(error(NO_CONSTRAINT_FILE));
            return Ok(true);
        };
        // Verify lints first, in the same call: the engine runs Verilator,
        // never lets its result stop the build, and merges both tools'
        // problems without repeats (`diagnostics`).
        let mut args = json!({
            "board": input.board,
            "board_variant": input.board_variant,
            "custom_boards_folder": self.custom_boards_folder,
            "display_paths": self.display_paths,
            "top_module": TOP_MODULE,
            "source_folder": self.folder,
            "source_files": self.sources,
            "constraint_file": constraint_file,
            "build_folder": self.build_folder(),
            "defines": self.defines,
            // Upload too when warnings are errors, so it doesn't program
            // what Verify refuses.
            "lint": input.lint
                && (task == Task::Build
                    || (task == Task::Upload && input.settings.warnings_as_errors)),
        });
        // The clock check, the clocks' targets and the build's options.
        input.settings.add_to_build(&mut args);
        // Only Debug names the debug file: with `debug_file` the engine
        // makes a debug build (the debugger inserted), without it a normal
        // one (its docs/tool-api.md, build).
        if task == Task::Debug {
            args["debug_file"] = json!(DEBUG_FILE);
        }
        let result = self.call("build", args).await?;
        match result {
            Ok(build) => {
                outcome
                    .diagnostics
                    .extend(diagnostics(&build["diagnostics"]));
                outcome.checked_files = strings(&build["checked_files"]);
                outcome.report = Some(report(&build));
                outcome.ok = true;
            }
            Err(e) if is_cancelled(&e) => return Ok(false),
            Err(e) => {
                self.failed(outcome, &e);
                // The clock check or warnings as errors: the design built, so
                // its report shows, such as which clocks failed. Its
                // warnings are the error's, which `failed` took.
                let build = &e["data"]["build"];
                if matches!(outcome.action.as_deref(), Some(FIX_CLOCKS | FIX_WARNINGS))
                    && build.is_object()
                {
                    outcome.report = Some(report(build));
                }
            }
        }

        if matches!(task, Task::Upload | Task::Debug) && outcome.ok {
            let (mut device, list) = match self.choose_device(input.device, outcome).await? {
                Choice::Device(id, list) => (id, list),
                Choice::Stop => return Ok(true),
                Choice::Cancelled => return Ok(false),
            };
            // A board whose programmer needs WinUSB (Windows) or a udev
            // rule (Linux), which it doesn't have yet. The user agrees first
            // (Upload stops and asks), then Upload runs again with
            // install_driver.
            if let Some(needs) = driver_needed(&list, &device) {
                if !input.install_driver {
                    outcome.ok = false;
                    outcome.action = Some(super::devices::INSTALL_DRIVERS.into());
                    outcome.driver_device = Some(needs);
                    return Ok(true);
                }
                // The engine's status line while it runs ("Adding the
                // board's udev rule…"), then what it did ("Added a udev
                // rule for the Alhambra II.").
                let busy = needs.driver.add.as_ref().map(|q| q.busy.clone());
                (self.on_event)(TaskEvent::Status { text: busy.clone() });
                if let Some(busy) = busy {
                    self.line(busy);
                }
                let args = json!({
                    "device": device,
                    "build_folder": self.build_folder(),
                    "allow_same_ids": input.allow_same_ids,
                    "board": self.board,
                    "custom_boards_folder": self.custom_boards_folder,
                    "display_paths": self.display_paths,
                });
                match self.call("install_driver", args).await? {
                    Ok(r) => {
                        if let super::DriverInstall::Done {
                            device: id,
                            summary,
                            ..
                        } = super::devices::install_result(&r, &device)
                        {
                            device = id;
                            for line in summary {
                                self.line(line);
                            }
                        }
                        (self.on_event)(TaskEvent::Status { text: None });
                    }
                    Err(e) if is_cancelled(&e) => return Ok(false),
                    Err(e) => match super::devices::same_ids(&e) {
                        Some(consent) => {
                            outcome.ok = false;
                            outcome.action = Some(super::devices::CONFIRM_SAME_IDS.into());
                            outcome.driver_device = Some(needs);
                            outcome.same_ids = Some(consent);
                            return Ok(true);
                        }
                        None => {
                            self.failed(outcome, &e);
                            return Ok(true);
                        }
                    },
                }
            }
            let result = self
                .call(
                    "program_board",
                    json!({
                        "build_folder": self.build_folder(),
                        "device": device,
                        "custom_boards_folder": self.custom_boards_folder,
                        "display_paths": self.display_paths,
                    }),
                )
                .await?;
            // The engine's own message line says what was programmed and
            // where the design went ("Programmed the flash of the …").
            match result {
                Ok(_) => {}
                Err(e) if is_cancelled(&e) => return Ok(false),
                Err(e) => {
                    self.failed(outcome, &e);
                    return Ok(true);
                }
            }
            if task == Task::Debug {
                return self.open_debug(&device, input.debug_port, outcome).await;
            }
        }
        Ok(true)
    }

    /// Debug, once the board is programmed: opens the engine's debug
    /// session on the debugger's uplink, the board's UART (which the engine
    /// finds from the device) or, for an uplink on pins, the serial port
    /// the user chose, and asks for its panel's address, which the backend
    /// shows in the Debugger window. A port that can't be opened (another
    /// program has it) or a debugger that doesn't answer still opens the
    /// session, without a link: the Debugger window says why and offers
    /// its Port menu. The engine pauses its own serial sessions on the
    /// port, the Serial Monitor's, while the session uses it.
    async fn open_debug(
        &self,
        device: &str,
        port: Option<&str>,
        outcome: &mut TaskOutcome,
    ) -> Result<bool> {
        let mut args = json!({
            "build_folder": self.build_folder(),
            "device": device,
            "allow_no_link": true,
        });
        // An uplink on pins: the port last used for the project, else none,
        // and the engine guesses (a USB serial port that isn't a board's,
        // `port_guessed`) or opens the session with no port; the user
        // corrects it in the Debugger window's Port menu (the engine's panel).
        if let Some(port) = port {
            args["port"] = json!(port);
        }
        let opened = self.call("open_debug", args).await?;
        let (session, port, guessed, link_problem) = match opened {
            Ok(v) => (
                v["session"].as_str().unwrap_or_default().to_string(),
                v["port"].as_str().unwrap_or_default().to_string(),
                v["port_guessed"].as_bool() == Some(true),
                v["link_problem"].as_str().map(String::from),
            ),
            Err(e) if is_cancelled(&e) => return Ok(false),
            Err(e) => {
                self.failed(outcome, &e);
                return Ok(true);
            }
        };
        // The panel's address only (open false): the IDE shows it itself.
        let panel = self
            .call(
                "open_debug_panel",
                json!({"session": session, "open": false}),
            )
            .await?;
        match panel {
            Ok(v) => {
                outcome.debug_url = v["url"].as_str().map(String::from);
                self.line(match link_problem {
                    Some(problem) => format!(
                        "{problem} Choose the debugger's serial port in the Debugger window's Port menu."
                    ),
                    None if guessed => format!(
                        "Debugging on {port}, a guess: if it's the wrong port, choose another in the Debugger window's Port menu."
                    ),
                    None => format!("Debugging on {port}."),
                });
            }
            Err(e) => {
                // No panel, no way to use the session: close it.
                self.failed(outcome, &e);
                let _ = self
                    .engine
                    .call("close_debug", json!({"session": session}), None)
                    .await;
                return Ok(true);
            }
        }
        outcome.debug_session = Some(session);
        Ok(true)
    }

    /// Upload's device: the one the user chose, else the only one that fits
    /// the build's board (the engine's `list_devices` with the build
    /// folder), with that list (for its drivers). With none, or with
    /// several (`select_device`, the candidates in `outcome.devices` for the
    /// user to choose), the outcome says so and Upload stops.
    async fn choose_device(
        &self,
        chosen: Option<&str>,
        outcome: &mut TaskOutcome,
    ) -> Result<Choice> {
        let result = self
            .call(
                "list_devices",
                json!({
                    "build_folder": self.build_folder(),
                    "board": self.board,
                    "custom_boards_folder": self.custom_boards_folder,
                    "display_paths": self.display_paths,
                }),
            )
            .await?;
        let list = match result {
            Ok(v) => super::devices::parse_devices(&v)?,
            Err(e) if is_cancelled(&e) => return Ok(Choice::Cancelled),
            Err(e) => {
                self.failed(outcome, &e);
                return Ok(Choice::Stop);
            }
        };
        if let Some(id) = chosen {
            return Ok(Choice::Device(id.to_string(), Box::new(list)));
        }
        match pick_device(&list) {
            Ok(id) => Ok(Choice::Device(id, Box::new(list))),
            Err((error, candidates)) => {
                self.failed(outcome, &error);
                outcome.devices = candidates;
                // What is connected, and tips about the cable and power, a
                // line each, as the engine words them (its `hints`).
                let hints = list.status.map(|s| s.hints).unwrap_or_default();
                if !hints.is_empty() {
                    self.line(String::new());
                    for hint in hints {
                        self.line(hint);
                    }
                }
                Ok(Choice::Stop)
            }
        }
    }

    /// Run Tests: the chosen testbench, or all of the project's.
    async fn test(&self, input: &TaskInput<'_>, outcome: &mut TaskOutcome) -> Result<bool> {
        let testbenches: Vec<String> = match input.target {
            Some(tb) => vec![tb.to_string()],
            None => input
                .files
                .iter()
                .filter(|f| project::is_testbench(f))
                .cloned()
                .collect(),
        };
        if testbenches.is_empty() {
            outcome.diagnostics.push(error(
                "This project has no testbenches. Testbench file names end with _tb.v or _tb.sv.",
            ));
            return Ok(true);
        }
        let result = self
            .call(
                "test",
                json!({
                    "board": input.board,
                    "board_variant": input.board_variant,
                        "custom_boards_folder": self.custom_boards_folder,
                        "display_paths": self.display_paths,
                    "source_folder": self.folder,
                    "source_files": self.sources,
                    "build_folder": self.build_folder(),
                    "testbench_files": testbenches,
                    "defines": self.defines,
                }),
            )
            .await?;
        match result {
            Ok(test) => {
                for tb in test["testbenches"].as_array().into_iter().flatten() {
                    self.testbench_result(tb, outcome);
                }
                outcome.checked_files = strings(&test["checked_files"]);
                outcome.ok = test["passed"] == true;
            }
            Err(e) if is_cancelled(&e) => return Ok(false),
            Err(e) => self.failed(outcome, &e),
        }
        Ok(true)
    }

    /// Simulate: runs one testbench to the end, failing or not (the
    /// waveform is how the user finds the problem), and keeps the engine's
    /// waveform viewer page for the waveform window. The engine opens no
    /// viewer itself; it reads the testbench's view (`main_tb.view`), a
    /// project file the page saves through the window.
    async fn simulate(&self, input: &TaskInput<'_>, outcome: &mut TaskOutcome) -> Result<bool> {
        let Some(testbench) = input.target else {
            outcome
                .diagnostics
                .push(error("Choose the testbench to simulate."));
            return Ok(true);
        };
        let result = self
            .call(
                "simulate",
                json!({
                    "board": input.board,
                    "board_variant": input.board_variant,
                        "custom_boards_folder": self.custom_boards_folder,
                        "display_paths": self.display_paths,
                    "source_folder": self.folder,
                    "source_files": self.sources,
                    "build_folder": self.build_folder(),
                    "testbench_file": testbench,
                    "defines": self.defines,
                    "view_file": crate::wave_window::view_file(testbench),
                    // Logix IDE shows the page in its own window.
                    "open": false,
                }),
            )
            .await?;
        match result {
            Ok(sim) => {
                let mut tb = sim.clone();
                tb["file"] = json!(testbench);
                self.testbench_result(&tb, outcome);
                outcome.checked_files = strings(&sim["checked_files"]);
                outcome.ok = sim["passed"] == true;
                let Some(file) = sim["page_file"].as_str() else {
                    anyhow::bail!("Logix Engine's simulate result has no page_file");
                };
                let path = self.build_folder.join(file);
                outcome.wave_page = Some(
                    tokio::fs::read_to_string(&path)
                        .await
                        .with_context(|| format!("can't read {}", path.display()))?,
                );
            }
            Err(e) if is_cancelled(&e) => return Ok(false),
            Err(e) => self.failed(outcome, &e),
        }
        Ok(true)
    }

    /// Show Project Diagram: the engine draws every module of the design and
    /// writes its page (`page_file`), for the Diagram window.
    pub async fn diagram(&self, input: &TaskInput<'_>, outcome: &mut TaskOutcome) -> Result<bool> {
        let mut request = json!({
            "board": input.board,
            "board_variant": input.board_variant,
            "custom_boards_folder": self.custom_boards_folder,
            "display_paths": self.display_paths,
            "top_module": input.diagram_module.as_deref().unwrap_or(TOP_MODULE),
            "source_folder": self.folder,
            "source_files": self.sources,
            "build_folder": self.build_folder(),
            "defines": self.defines,
            // Logix IDE shows the page in its own window.
            "open": false,
        });
        // Only when there are some: engines before 2026-12-29 refuse them.
        if !input.diagram_parameters.is_empty() {
            request["parameters"] = json!(input.diagram_parameters);
        }
        let result = self.call("diagram", request).await?;
        match result {
            Ok(diagram) => {
                outcome
                    .diagnostics
                    .extend(diagnostics(&diagram["diagnostics"]));
                outcome.checked_files = strings(&diagram["checked_files"]);
                let file = diagram["page_file"]
                    .as_str()
                    .context("Logix Engine's diagram has no page_file")?;
                let path = self.build_folder.join(file);
                let page = tokio::fs::read_to_string(&path)
                    .await
                    .with_context(|| format!("can't read {}", path.display()))?;
                outcome.diagram_page = Some(page);
                outcome.ok = true;
            }
            Err(e) if is_cancelled(&e) => return Ok(false),
            Err(e) => self.failed(outcome, &e),
        }
        Ok(true)
    }

    /// Records one testbench's result (from `test`, or `simulate`'s
    /// result with its `file`): passed or not, its problems, and why it
    /// ended if it didn't end itself (the engine's `ending_text`, for a run
    /// it stopped at a limit or one that never called `$finish`).
    fn testbench_result(&self, tb: &Value, outcome: &mut TaskOutcome) {
        let name = tb["file"].as_str().unwrap_or("").to_string();
        let passed = tb["passed"] == true;
        outcome.diagnostics.extend(diagnostics(&tb["diagnostics"]));
        if let Some(note) = tb["ending_text"].as_str() {
            self.line(red(note));
            if !passed {
                outcome.diagnostics.push(Diagnostic {
                    file: Some(name.clone()),
                    ..error(note)
                });
            }
        }
        outcome.testbenches.push(TestbenchResult { name, passed });
    }

    /// Records a failed step: the error's diagnostics, or else its message
    /// as an error without a location, and the suggested action.
    fn failed(&self, outcome: &mut TaskOutcome, error: &Value) {
        failed(outcome, error, &|l| self.line(l));
    }
}

/// A list of texts, such as the engine's `checked_files`.
/// The ports of a choose_debug_uart error, each with its pin and which of
/// the UART's pins it is (TX or RX), as the engine's `data` gives them.
fn uart_ports(data: &Value) -> Vec<crate::outcome::UartPort> {
    strings(&data["ports"])
        .into_iter()
        .map(|port| {
            let pin = data["pins"][&port].as_str().map(String::from);
            let role = data["roles"][&port].as_str().map(String::from);
            crate::outcome::UartPort { port, pin, role }
        })
        .collect()
}

fn strings(v: &Value) -> Vec<String> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|s| s.as_str().map(String::from))
        .collect()
}

fn is_cancelled(error: &Value) -> bool {
    error["category"] == "cancelled"
}

/// The engine error's message, with its suggested action when there is
/// one (e.g. "No Alhambra II is connected. Connect the Alhambra II by USB,
/// then retry.").
fn message(error: &Value) -> String {
    let message = error["message"].as_str().unwrap_or("Unknown error.");
    if error["action"]["code"] == "download_packages" {
        return format!("{message} {}", download_hint(error));
    }
    if error["action"]["code"] == FIX_CLOCKS || error["action"]["code"] == FIX_WARNINGS {
        return format!("{message} See Project > Project Settings.");
    }
    // What to do, for people: the action's description is for AI agents,
    // such as which tool to call.
    if let Some(fix) = error["data"]["fix"].as_str() {
        return format!("{message} {fix}");
    }
    match error["action"]["description"].as_str() {
        Some(action) => format!("{message} {action}"),
        None => message.to_string(),
    }
}

/// The hint for a damaged package (action `download_packages`). The
/// engine's own ("Download the logix-core package again, which may be
/// damaged.") is for agents, who call a tool; here the engine has already
/// forgotten the package, so doing the same again downloads it again.
/// The package is the error's `data.package` when the engine names one.
fn download_hint(error: &Value) -> String {
    let package = error["data"]["package"]
        .as_str()
        .unwrap_or("One of Logix Engine's packages");
    format!("{package} may be damaged. Do the same again (such as Build), and Logix IDE downloads it again.")
}

/// Records a failed step: the error's diagnostics, or else its message as
/// an error without a location, and the suggested action.
fn failed(outcome: &mut TaskOutcome, error: &Value, line: &impl Fn(String)) {
    outcome.ok = false;
    let found = diagnostics(&error["diagnostics"]);
    let has_error = found.iter().any(|d| d.severity == Severity::Error);
    // The message becomes the task's first error, which the closing line
    // ("Build failed: …") shows: printing it here too repeated it.
    let closing_line = !has_error
        && !outcome
            .diagnostics
            .iter()
            .any(|d| d.severity == Severity::Error);
    outcome.diagnostics.extend(found);
    // A design error names the files it read, as a result does.
    if let Some(files) = error["data"]["checked_files"].as_array() {
        outcome.checked_files = strings(&Value::Array(files.clone()));
    }
    if !has_error {
        outcome.diagnostics.push(self::error(&message(error)));
    }
    outcome.action = error["action"]["code"].as_str().map(String::from);
    // Debug: the design's ports on the debugger's UART pins.
    if outcome.action.as_deref() == Some("choose_debug_uart") {
        outcome.uart_ports = uart_ports(&error["data"]);
    }
    // A design error's message repeats the tool's error line, which the
    // console already shows.
    if error["category"] != "design" && !closing_line {
        line(red(&message(error)));
    }
    // The commands to run in a terminal when Linux can't ask for the
    // password, a line each.
    for command in super::client::terminal_commands(error) {
        line(command);
    }
    // A setup error's details are for the user, such as a download's
    // reason; other errors' details are the tools' output, already in the
    // console.
    if error["category"] == "setup" {
        if let Some(details) = error["details"].as_str().filter(|d| !d.trim().is_empty()) {
            for l in details.trim().lines() {
                line(l.to_string());
            }
        }
    }
}

fn error(message: &str) -> Diagnostic {
    Diagnostic {
        severity: Severity::Error,
        file: None,
        line: None,
        column: None,
        message: message.to_string(),
    }
}

/// The engine's diagnostics (file relative to the source folder, which
/// holds the project's files under their own names). Its `info` ones are
/// shown as warnings, since the editor has only errors and warnings.
pub(super) fn diagnostics(list: &Value) -> Vec<Diagnostic> {
    let Some(list) = list.as_array() else {
        return Vec::new();
    };
    list.iter()
        .filter_map(|d| {
            let number = |key: &str| d[key].as_u64().and_then(|n| u32::try_from(n).ok());
            Some(Diagnostic {
                severity: if d["severity"] == "error" {
                    Severity::Error
                } else {
                    Severity::Warning
                },
                file: d["file"].as_str().map(String::from),
                line: number("line"),
                column: number("column"),
                message: d["text"].as_str()?.to_string(),
            })
        })
        .collect()
}

/// The build's report, as the engine gives it: every resource, the clocks,
/// and the text for people. The IDE adds no FPGA knowledge of its own.
fn report(build: &Value) -> BuildReport {
    let resources = build["resources"]
        .as_array()
        .map(|list| {
            list.iter()
                .filter_map(|r| {
                    Some(Resource {
                        name: r["name"].as_str()?.to_string(),
                        description: r["description"].as_str().map(String::from),
                        used: r["used"].as_u64().unwrap_or(0),
                        available: r["available"].as_u64().unwrap_or(0),
                        percent: r["percent"].as_f64(),
                        display_percent: r["display_percent"].as_str().map(String::from),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let clocks = build["clocks_summary"]
        .as_array()
        .map(|list| {
            list.iter()
                .filter_map(|c| {
                    Some(Clock {
                        name: c["name"].as_str()?.to_string(),
                        net: c["net"].as_str().unwrap_or_default().to_string(),
                        max_mhz: c["max_mhz"].as_f64()?,
                        known_mhz: c["known_mhz"].as_f64(),
                        known_from: c["known_from"].as_str().map(String::from),
                        target_mhz: c["target_mhz"].as_f64(),
                        margin_percent: c["margin_percent"].as_f64().unwrap_or(0.0),
                        required_mhz: c["required_mhz"].as_f64(),
                        result: c["result"].as_str().map(String::from),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let text = |key: &str| build[key].as_str().unwrap_or_default().to_string();
    BuildReport {
        resources,
        clocks,
        clock_check: build["clock_check"].as_str().unwrap_or("off").to_string(),
        unused_clocks: strings(&build["unused_clocks"]),
        text: text("report"),
        summary_line: text("report_summary"),
    }
}

fn red(text: &str) -> String {
    format!("\x1b[31m{text}\x1b[0m")
}

/// Turns live output into console lines: command lines dimmed with `$`,
/// errors red, warnings yellow. Each tool line keeps its tool and the
/// engine's `redraw` flag (the tool prints over it, as a progress bar
/// does), so the console shows it at once and replaces it with that tool's
/// next line, as a terminal does (`logToolLine` in the UI).
/// Call options that send a call's phases (`TaskEvent::Progress`, the
/// status bar) and its live output (`TaskEvent::Line`, the console) as task
/// events.
pub fn live_options<F>(on_event: F, cancel: Option<CancellationToken>) -> CallOptions
where
    F: Fn(TaskEvent) + Send + Sync + Clone + 'static,
{
    let console = Console::new(on_event.clone());
    let progress = phase_sink(move |message, percent, _new| {
        on_event(TaskEvent::Progress {
            message: message.to_string(),
            percent,
        })
    });
    CallOptions {
        on_progress: Some(progress),
        on_output: Some(console.sink()),
        cancel,
    }
}

#[derive(Clone)]
pub(super) struct Console<F> {
    on_event: F,
}

impl<F> Console<F>
where
    F: Fn(TaskEvent) + Send + Sync + Clone + 'static,
{
    pub(super) fn new(on_event: F) -> Self {
        Console { on_event }
    }

    pub(super) fn sink(&self) -> super::client::OutputSink {
        let console = self.clone();
        Arc::new(move |line: OutputLine| console.take(line))
    }

    fn take(&self, line: OutputLine) {
        let text = match (line.kind, line.level) {
            (OutputKind::Command, _) => format!("\x1b[2m$ {}\x1b[0m", line.text),
            (_, OutputLevel::Error) => red(&line.text),
            (_, OutputLevel::Warning) => format!("\x1b[33m{}\x1b[0m", line.text),
            (_, OutputLevel::Info) => line.text.clone(),
        };
        let output = line.kind == OutputKind::Output;
        (self.on_event)(TaskEvent::Line {
            line: text,
            tool: output.then_some(line.tool),
            redraw: output && line.redraw,
            location: line.location,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[test]
    fn upload_picks_the_only_device_or_asks() {
        // The engine's status, as list_devices gives it with a build folder.
        let status = |code: &str, message: &str, action: &str| {
            json!({"code": code, "message": message, "hints": ["Connected USB devices:"],
                   "action": {"code": action, "description": "For agents."}})
        };
        let list = |devices: serde_json::Value, status: serde_json::Value| {
            super::super::devices::parse_devices(&json!({ "devices": devices, "status": status }))
                .unwrap()
        };
        let dev = |id: &str| json!({"id": id, "kind": "usb", "vid": "0403", "pid": "6010", "build_match": "strong"});
        let connected = status("connected", "The Alhambra II is connected.", "");
        assert_eq!(
            pick_device(&list(json!([dev("a")]), connected)).unwrap(),
            "a"
        );

        let several = status(
            "several",
            "2 connected devices could be the Alhambra II. Choose the one to program.",
            "",
        );
        let (err, candidates) =
            pick_device(&list(json!([dev("a"), dev("b")]), several)).unwrap_err();
        assert_eq!(err["action"]["code"], SELECT_DEVICE);
        assert_eq!(candidates.len(), 2);

        let none = status(
            "not_connected",
            "The Alhambra II isn't detected. Connect it by USB, then try again.",
            "connect_board",
        );
        let (err, candidates) = pick_device(&list(json!([]), none)).unwrap_err();
        assert_eq!(err["action"]["code"], "connect_board");
        // The engine's message, without its action's description.
        assert_eq!(err["action"]["description"], Value::Null);
        assert_eq!(
            err["message"],
            "The Alhambra II isn't detected. Connect it by USB, then try again."
        );
        assert!(candidates.is_empty());

        let locked = super::super::devices::parse_devices(&json!({"devices": [], "unreachable": [
            {"vid": "0403", "pid": "6010", "action": {"code": "fix_device_permissions", "description": "For agents."},
             "fix": "Allow it."}
        ], "status": status("unreachable", "The Alhambra II was found but can't be opened. Allow it.", "fix_device_permissions")})).unwrap();
        let (err, _) = pick_device(&locked).unwrap_err();
        assert_eq!(err["action"]["code"], "fix_device_permissions");
        assert!(err["message"].as_str().unwrap().contains("Allow it."));
    }

    #[test]
    fn a_fix_for_people_replaces_the_agents_action() {
        let error = json!({"message": "The UPduino v3.1 was found but can't be opened.",
            "action": {"code": "install_drivers", "description": "Install it with install_driver (ask the user first)."},
            "data": {"fix": "It needs its driver first, so it can be programmed."}});
        assert_eq!(
            message(&error),
            "The UPduino v3.1 was found but can't be opened. It needs its driver first, so it can be programmed."
        );
    }

    // Linux: a board without a udev rule can't be opened. Upload picks it,
    // to offer the rule (Logix Engine's driver has no interface there).
    #[test]
    fn upload_offers_the_udev_rule_a_board_needs() {
        let locked = super::super::devices::parse_devices(&json!({"devices": [], "unreachable": [
            {"id": "usb:1-2:1d50:602b:", "label": "USB device (1d50:602b)", "vid": "1d50", "pid": "602b",
             "action": {"code": "fix_device_permissions", "description": "Add a udev rule."},
             "who": "the iCESugar v1.5",
             "driver": {"needed": "udev-rule", "ready": false, "can_add": true,
                        "add": {"title": "T", "lead": "L", "steps": [], "confirm": "Add Rule",
                                "busy": "Adding the board's udev rule…", "cancelled": "C"}}}
        ]})).unwrap();
        let id = pick_device(&locked).unwrap();
        let needs = driver_needed(&locked, &id).unwrap();
        assert_eq!(needs.driver.needed, UDEV_RULE);
        assert_eq!((needs.driver.interface, needs.driver.current), (None, None));
        // The engine's name and question, as it gave them.
        assert_eq!(needs.who, "the iCESugar v1.5");
        assert_eq!(
            needs.driver.add.unwrap().busy,
            "Adding the board's udev rule…"
        );
    }

    // Windows: a board whose interface has another driver (such as FTDI's)
    // is one the engine may not open. Upload picks it, to offer WinUSB.
    #[test]
    fn upload_offers_the_driver_a_board_needs() {
        let driver = |current: Option<&str>, ready: bool| json!({"needed": "winusb", "interface": 0, "current": current, "ready": ready});
        let unreachable = super::super::devices::parse_devices(&json!({"devices": [], "unreachable": [
            {"id": "usb:1-2:0403:6010:", "label": "USB device (0403:6010)", "vid": "0403", "pid": "6010",
             "action": {"code": "install_drivers", "description": "Install the driver."},
             "driver": driver(Some("ftdibus"), false)}
        ]})).unwrap();
        let id = pick_device(&unreachable).unwrap();
        assert_eq!(id, "usb:1-2:0403:6010:");
        let needs = driver_needed(&unreachable, &id).unwrap();
        assert_eq!(needs.driver.interface, Some(0));
        assert_eq!(needs.driver.current.as_deref(), Some("ftdibus"));
        assert_eq!(needs.label, "USB device (0403:6010)");

        // An open device whose driver is ready, or that has none (macOS, or a
        // board that needs no driver): nothing to install.
        let open = |d: serde_json::Value| {
            super::super::devices::parse_devices(&json!({"devices": [
                {"id": "a", "kind": "usb", "label": "Alhambra II", "vid": "0403", "pid": "6010", "driver": d}
            ]})).unwrap()
        };
        assert_eq!(
            driver_needed(&open(driver(Some("winusb"), true)), "a"),
            None
        );
        assert_eq!(driver_needed(&open(serde_json::Value::Null), "a"), None);
        let needs = driver_needed(&open(driver(None, false)), "a").unwrap();
        assert_eq!(
            (needs.label.as_str(), needs.driver.current),
            ("Alhambra II", None)
        );
    }

    #[test]
    fn same_ids_refusals_are_told_apart() {
        let refused = json!({"category": "request", "message": "Another device (0403:6010) is connected.",
            "action": {"code": "confirm_same_ids"},
            "data": {"consent": {"title": "Other devices of the same kind are connected",
                "lead": "Other connected devices have the same USB IDs.", "steps": [],
                "note": "Unplug them.", "confirm": "Continue for All", "busy": "B", "cancelled": "C"}}});
        assert_eq!(
            super::super::devices::same_ids(&refused).unwrap().confirm,
            "Continue for All"
        );
        // program_board's own disconnect_devices isn't this refusal.
        let program = json!({"category": "setup", "message": "Unplug the others.", "action": {"code": "disconnect_devices"}});
        assert_eq!(super::super::devices::same_ids(&program), None);
        let other = json!({"category": "setup", "message": "No permission.", "action": {"code": "install_drivers"}});
        assert_eq!(super::super::devices::same_ids(&other), None);
        assert_eq!(
            super::super::devices::install_result(
                &json!({"device": "new", "installed": true, "summary": ["Added a udev rule for the Alhambra II."]}),
                "old"
            ),
            super::super::DriverInstall::Done {
                device: "new".into(),
                installed: true,
                summary: vec!["Added a udev rule for the Alhambra II.".into()],
            }
        );
    }

    /// The default configuration of the test boards.

    #[test]
    fn picks_design_files() {
        let files: Vec<String> = ["main.v", "main_tb.v", "uart.sv", "defs.vh", "pinout.pcf"]
            .map(String::from)
            .into();
        assert_eq!(design_files(&files), ["main.v", "uart.sv"]);
    }

    #[test]
    fn reads_engine_diagnostics() {
        let list = json!([
            {"file": "main.v", "line": 25, "column": 3, "severity": "error", "text": "syntax error", "tool": "yosys"},
            {"severity": "info", "text": "note"},
            {"severity": "warning"}
        ]);
        let found = diagnostics(&list);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].file.as_deref(), Some("main.v"));
        assert_eq!((found[0].line, found[0].column), (Some(25), Some(3)));
        assert_eq!(found[0].severity, Severity::Error);
        assert_eq!(found[1].severity, Severity::Warning);
        assert!(diagnostics(&Value::Null).is_empty());
    }

    #[test]
    fn reads_the_build_report() {
        let build = json!({
            "resources": [
                {"name": "ICESTORM_LC", "description": "Logic cell", "used": 27, "available": 7680, "percent": 0.4, "display_percent": "1%"},
                {"name": "odd", "used": 5, "available": 0, "percent": null}
            ],
            "clocks_summary": [
                {"name": "sys_clk", "net": "sys_clk$SB_IO_IN_$glb_clk", "max_mhz": 194.36,
                 "known_mhz": 100, "known_from": "board", "target_mhz": 100, "margin_percent": 20,
                 "required_mhz": 120, "result": "ok"}
            ],
            "clock_check": "passed",
            "unused_clocks": [],
            "report": "The design uses 27 of 7680 logic cells (0.4%).",
            "report_summary": "Uses 0.4% of logic cells."
        });
        let r = report(&build);
        assert_eq!(
            r.resources,
            [
                Resource {
                    name: "ICESTORM_LC".into(),
                    description: Some("Logic cell".into()),
                    used: 27,
                    available: 7680,
                    percent: Some(0.4),
                    display_percent: Some("1%".into())
                },
                Resource {
                    name: "odd".into(),
                    description: None,
                    used: 5,
                    available: 0,
                    percent: None,
                    display_percent: None
                }
            ]
        );
        assert_eq!(
            r.clocks,
            [Clock {
                name: "sys_clk".into(),
                net: "sys_clk$SB_IO_IN_$glb_clk".into(),
                max_mhz: 194.36,
                known_mhz: Some(100.0),
                known_from: Some("board".into()),
                target_mhz: Some(100.0),
                margin_percent: 20.0,
                required_mhz: Some(120.0),
                result: Some("ok".into()),
            }]
        );
        assert_eq!(r.text, "The design uses 27 of 7680 logic cells (0.4%).");
        assert_eq!(r.summary_line, "Uses 0.4% of logic cells.");
    }

    #[test]
    fn failures_keep_their_message_and_action() {
        let mut outcome = TaskOutcome {
            ok: true,
            diagnostics: Vec::new(),
            testbenches: Vec::new(),
            report: None,
            cancelled: false,
            diagram_page: None,
            seconds: 0.0,
            action: None,
            devices: Vec::new(),
            driver_device: None,
            same_ids: None,
            uart_ports: Vec::new(),
            wave_page: None,
            checked_files: Vec::new(),
            debug_session: None,
            debug_url: None,
        };
        let lines = Mutex::new(Vec::new());
        let e = json!({
            "category": "setup",
            "message": "No Alhambra II is connected.",
            "action": {"code": "connect_board", "description": "Connect the Alhambra II by USB, then retry."},
            "diagnostics": []
        });
        failed(&mut outcome, &e, &|l| lines.lock().unwrap().push(l));
        assert!(!outcome.ok);
        assert_eq!(outcome.action.as_deref(), Some("connect_board"));
        // A damaged package: Logix IDE's hint, not the engine's.
        let damaged = |data: Value| {
            message(&json!({
                "category": "setup",
                "message": "Can't start yosys.",
                "action": {"code": "download_packages", "description": "Download the logix-core package again."},
                "data": data
            }))
        };
        assert_eq!(
            damaged(json!({"package": "logix-core"})),
            "Can't start yosys. logix-core may be damaged. Do the same again (such as Build), and Logix IDE downloads it again."
        );
        assert_eq!(
            damaged(json!({})),
            "Can't start yosys. One of Logix Engine's packages may be damaged. Do the same again (such as Build), and Logix IDE downloads it again."
        );
        assert!(outcome.uart_ports.is_empty());
        // Debug's choose_debug_uart: the ports on the debugger's UART pins.
        let mut debug = outcome.clone();
        let uart = json!({
            "category": "design",
            "message": "The design uses the debugger's UART.",
            "action": {"code": "choose_debug_uart", "description": "Choose another UART."},
            "data": {"ports": ["uart_tx", "uart_rx"], "pins": {"uart_rx": "62", "uart_tx": "61"}, "roles": {"uart_rx": "RX", "uart_tx": "TX"}, "tx": "61", "rx": "62"}
        });
        failed(&mut debug, &uart, &|_| {});
        let port = |port: &str, pin: &str, role: &str| crate::outcome::UartPort {
            port: port.into(),
            pin: Some(pin.into()),
            role: Some(role.into()),
        };
        assert_eq!(
            debug.uart_ports,
            [port("uart_tx", "61", "TX"), port("uart_rx", "62", "RX")]
        );
        assert_eq!(
            outcome.diagnostics[0].message,
            "No Alhambra II is connected. Connect the Alhambra II by USB, then retry."
        );
        // The closing line shows it ("Upload failed: …"): not printed too.
        assert!(lines.lock().unwrap().is_empty());
        // After another error, the closing line shows that one: printed.
        failed(&mut outcome, &e, &|l| lines.lock().unwrap().push(l));
        assert_eq!(lines.lock().unwrap().len(), 1);
        // A design error's located diagnostics are enough.
        let mut outcome2 = outcome.clone();
        outcome2.diagnostics.clear();
        let e = json!({
            "category": "design",
            "message": "The design has errors. main.v:25: syntax error",
            "diagnostics": [{"file": "main.v", "line": 25, "severity": "error", "text": "syntax error"}]
        });
        failed(&mut outcome2, &e, &|_| {});
        assert_eq!(outcome2.diagnostics.len(), 1);
        assert_eq!(outcome2.diagnostics[0].file.as_deref(), Some("main.v"));
        // A setup error's details are shown: such as the commands to run
        // when Linux can't ask for the password.
        let lines = Mutex::new(Vec::new());
        let e = json!({
            "category": "setup",
            "message": "Linux can't ask for your password here (no password dialog). Run these commands in a terminal instead: sudo asks for your password.",
            "data": {"terminal_commands": ["sudo tee /etc/udev/rules.d/70-logix-engine-0403-6010.rules", "sudo udevadm control --reload-rules"]},
            "action": {"code": "fix_device_permissions", "description": "Run the commands."}
        });
        failed(&mut outcome.clone(), &e, &|l| lines.lock().unwrap().push(l));
        let lines = lines.into_inner().unwrap();
        assert!(lines.ends_with(&[
            "sudo tee /etc/udev/rules.d/70-logix-engine-0403-6010.rules".to_string(),
            "sudo udevadm control --reload-rules".to_string(),
        ]));
        // Other errors' details are the tools' output, already shown.
        let lines = Mutex::new(Vec::new());
        let e =
            json!({"category": "tool", "message": "icepack failed.", "details": "icepack: oops"});
        failed(&mut outcome.clone(), &e, &|l| lines.lock().unwrap().push(l));
        assert!(!lines
            .into_inner()
            .unwrap()
            .iter()
            .any(|l| l.contains("oops")));
    }

    fn out(tool: &str, kind: OutputKind, level: OutputLevel, text: &str) -> OutputLine {
        OutputLine {
            tool: tool.into(),
            kind,
            level,
            text: text.into(),
            redraw: false,
            location: None,
        }
    }

    /// A line the tool prints over (`redraw`).
    fn redraw(tool: &str, text: &str) -> OutputLine {
        OutputLine {
            redraw: true,
            ..out(tool, OutputKind::Output, OutputLevel::Info, text)
        }
    }

    #[test]
    fn console_colors_lines_and_keeps_their_tool_and_redraw() {
        let got = Arc::new(Mutex::new(Vec::new()));
        let console = {
            let got = got.clone();
            Console::new(move |e| {
                if let TaskEvent::Line {
                    line, tool, redraw, ..
                } = e
                {
                    got.lock().unwrap().push((line, tool, redraw))
                }
            })
        };
        let sink = console.sink();
        use OutputKind::*;
        use OutputLevel::*;
        sink(out("iceprog", Command, Info, "iceprog hardware.bin"));
        sink(redraw("iceprog", "addr 0x000000   0%"));
        sink(out("iceprog", Output, Info, "done."));
        sink(out("logix-engine", Message, Info, "Programmed."));
        sink(out(
            "yosys",
            Output,
            Error,
            "main.v:25: ERROR: syntax error",
        ));
        sink(out("yosys", Output, Warning, "a warning"));
        let tool = |t: &str| Some(t.to_string());
        assert_eq!(
            *got.lock().unwrap(),
            [
                (
                    "\x1b[2m$ iceprog hardware.bin\x1b[0m".to_string(),
                    None,
                    false
                ),
                ("addr 0x000000   0%".to_string(), tool("iceprog"), true),
                ("done.".to_string(), tool("iceprog"), false),
                ("Programmed.".to_string(), None, false),
                (
                    "\x1b[31mmain.v:25: ERROR: syntax error\x1b[0m".to_string(),
                    tool("yosys"),
                    false
                ),
                ("\x1b[33ma warning\x1b[0m".to_string(), tool("yosys"), false),
            ]
        );
    }

    /// Verify, Upload, Run Tests, Simulate, Show Project Diagram and Auto Format
    /// against a real engine, on the alhambra-ii blinky example (no board
    /// needed: Upload fails with `connect_board` unless one is plugged in):
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> LOGIX_IDE_TEST_ENGINE_FOLDER=<engine folder with packages> cargo test real_engine_build -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_engine_build() {
        let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("set {k}"));
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            Path::new(&var("LOGIX_IDE_TEST_ENGINE_FOLDER")),
        )
        .await
        .unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("build");
        let files = example_files("alhambra-ii", "blinky", &dir);
        let constraint = crate::build_dir::constraint_file_name(&files).map(str::to_owned);
        let events = Arc::new(Mutex::new(Vec::new()));
        let sink = {
            let events = events.clone();
            move |e: TaskEvent| events.lock().unwrap().push(e)
        };
        let settings = BuildSettings::default();
        let mut input = TaskInput {
            board: "alhambra-ii",
            board_variant: None,
            settings: &settings,
            custom_boards: None,
            source_folder: &dir,
            files: &files,
            constraint_file: constraint.as_deref(),
            lint: true,
            target: None,
            device: None,
            debug_port: None,
            install_driver: false,
            allow_same_ids: false,
            redraw_diagram: false,
            diagram_module: None,
            diagram_parameters: Default::default(),
        };
        let cancel = CancellationToken::new();
        let good = run(&engine, Task::Build, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        for e in events.lock().unwrap().iter() {
            println!("{e:?}");
        }
        assert!(good.ok, "{good:?}");
        assert!(good.report.as_ref().unwrap().resources.len() > 3);
        // The files Verify read: the design and the pin file, not the
        // testbench.
        assert!(
            good.checked_files.contains(&"pinout.pcf".to_string()),
            "{good:?}"
        );
        assert!(!good.checked_files.contains(&"main_tb.v".to_string()));

        // The language server, as the engine runs it.
        let ls = super::super::language_server(&engine).await.unwrap();
        assert!(ls.command.is_file(), "{}", ls.command.display());
        assert!(ls.args.iter().any(|a| a == "--ruleset=none"), "{ls:?}");

        // A syntax error is marked at its line.
        let main = dir.join("main.v");
        let text = std::fs::read_to_string(&main).unwrap();
        std::fs::write(&main, format!("{text}\noops\n")).unwrap();
        let bad = run(&engine, Task::Build, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        println!("{bad:?}");
        assert!(!bad.ok);
        assert!(bad
            .diagnostics
            .iter()
            .any(|d| d.file.as_deref() == Some("main.v") && d.line.is_some()));
        // The design error names the files it read, and the tool's error
        // line comes with its place, for the console's link.
        assert!(bad.checked_files.contains(&"main.v".to_string()), "{bad:?}");
        assert!(events.lock().unwrap().iter().any(|e| matches!(
            e,
            TaskEvent::Line { location: Some(l), .. } if l.file == "main.v" && l.line > 0
        )));

        // Upload: builds, then looks for the board.
        std::fs::write(&main, text).unwrap();
        input.lint = false;
        let upload = run(&engine, Task::Upload, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        println!("{upload:?}");
        // The build ran either way. Without a board, the engine's words name
        // it; on a machine that may not list USB devices (GitHub's Linux
        // runners), it asks to fix the device permissions instead.
        assert!(upload.report.is_some(), "{upload:?}");
        let no_usb = upload.action.as_deref() == Some("fix_device_permissions");
        assert!(
            upload.ok || no_usb || upload.action.as_deref() == Some("connect_board"),
            "{upload:?}"
        );
        assert!(
            upload.ok
                || no_usb
                || upload
                    .diagnostics
                    .iter()
                    .any(|d| d.message.contains("Alhambra II")),
            "{upload:?}"
        );

        // Run Tests: all testbenches, then one that fails.
        events.lock().unwrap().clear();
        let test = run(&engine, Task::Test, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        for e in events.lock().unwrap().iter() {
            println!("{e:?}");
        }
        println!("{test:?}");
        assert!(test.ok, "{test:?}");
        assert!(
            test.checked_files.contains(&"main_tb.v".to_string()),
            "{test:?}"
        );
        assert!(!test.checked_files.contains(&"pinout.pcf".to_string()));
        assert_eq!(test.testbenches.len(), 1);
        assert!(test.testbenches[0].passed);
        let tb = dir.join("main_tb.v");
        let tb_text = std::fs::read_to_string(&tb).unwrap();
        // Expect LED 0 off where the example expects it lit, so the test fails.
        let wrong = tb_text.replacen("`EXPECT_EQ(led[0], 1'b1)", "`EXPECT_EQ(led[0], 1'b0)", 1);
        assert_ne!(wrong, tb_text, "the example's testbench changed");
        std::fs::write(&tb, wrong).unwrap();
        input.target = Some("main_tb.v");
        let failed = run(&engine, Task::Test, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        println!("{failed:?}");
        assert!(!failed.ok);
        assert!(!failed.testbenches[0].passed);
        assert!(failed
            .diagnostics
            .iter()
            .any(|d| d.file.as_deref() == Some("main_tb.v") && d.line.is_some()));
        std::fs::write(&tb, tb_text).unwrap();

        // Simulate: the engine writes the viewer's page and opens nothing.
        let simulated = run(&engine, Task::Simulate, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        assert!(simulated.ok, "{simulated:?}");
        assert!(simulated.wave_page.is_some());

        // Show Project Diagram: the engine's page, with every module.
        input.target = None;
        let diagram = run(&engine, Task::Diagram, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        assert!(diagram.ok, "{diagram:?}");
        let page = diagram.diagram_page.unwrap();
        assert!(
            page.contains(r#""top":"main""#) && page.contains("<svg"),
            "{page}"
        );
        // Verify with the Diagram window open draws it again.
        input.redraw_diagram = true;
        let verified = run(&engine, Task::Build, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        assert!(
            verified.ok && verified.diagram_page.is_some(),
            "{verified:?}"
        );
        input.redraw_diagram = false;
        let verified = run(&engine, Task::Build, &input, sink.clone(), &cancel)
            .await
            .unwrap();
        assert!(verified.diagram_page.is_none());

        // A Code Wizard's module on its own, with an example value.
        std::fs::write(
            input.source_folder.join("wizards.sv"),
            "\n\nmodule d #(\n    parameter integer N  // required\n) (\n    input clk,\n    output reg [N-1:0] q = 0\n);\n  always @(posedge clk) q <= q + 1;\nendmodule\n",
        )
        .unwrap();
        let files =
            crate::build_dir::without_other_designs([&files[..], &["wizards.sv".into()]].concat());
        let mut alone = TaskInput {
            files: &files,
            diagram_module: Some("d".into()),
            diagram_parameters: BTreeMap::from([("N".into(), "8".into())]),
            ..input
        };
        let drawn = run(&engine, Task::Diagram, &alone, sink.clone(), &cancel)
            .await
            .unwrap();
        assert!(drawn.ok, "{drawn:?}");
        assert!(drawn.diagram_page.unwrap().contains(r#""top":"d""#));
        // Without it, the problem in plain words, at the parameter's line.
        alone.diagram_parameters.clear();
        let problem = run(&engine, Task::Diagram, &alone, sink, &cancel)
            .await
            .unwrap();
        let d = &problem.diagnostics[0];
        assert_eq!((d.file.as_deref(), d.line), (Some("wizards.sv"), Some(4)));
        assert!(d.message.contains("N has no default value"), "{d:?}");

        // Auto Format: a messy file is formatted, a broken one reports
        // where the problem is.
        let format_dir = tmp.path().join("format");
        std::fs::create_dir_all(&format_dir).unwrap();
        let messy = format_dir.join("alu.v");
        std::fs::write(
            &messy,
            "module alu(input a,output b);assign b=a;\n  endmodule\n",
        )
        .unwrap();
        let ok =
            super::super::format_file(&engine, &format_dir, "alu.v", &[], |l| println!("{l:?}"))
                .await
                .unwrap();
        assert!(ok.ok);
        assert!(std::fs::read_to_string(&messy)
            .unwrap()
            .contains("assign b = a;"));
        std::fs::write(
            format_dir.join("bad.v"),
            "module x;\ninitial begin\nend end\nendmodule\n",
        )
        .unwrap();
        let bad =
            super::super::format_file(&engine, &format_dir, "bad.v", &[], |l| println!("{l:?}"))
                .await
                .unwrap();
        println!("{bad:?}");
        assert!(!bad.ok);
        assert!(bad
            .diagnostics
            .iter()
            .any(|d| d.file.as_deref() == Some("bad.v") && d.line == Some(3)));
        assert_eq!(bad.checked_files, ["bad.v"]);
    }

    /// Writes an example into `dir` and returns its project file names.
    fn example_files(board: &str, name: &str, dir: &Path) -> Vec<String> {
        crate::examples::write(board, name, dir).unwrap();
        crate::project::load(dir)
            .unwrap()
            .files
            .into_iter()
            .map(|f| f.name)
            .collect()
    }

    /// Warnings an example can't avoid: (example, or `*/<name>` for every
    /// board's, part of the warning's text, why it's inevitable). Logix IDE still shows them; they just
    /// don't fail `real_examples_build`. A warning is listed here only when
    /// no change to the example avoids it without changing what it does:
    /// avoidable warnings are fixed in the example, and Logix Engine never
    /// hides one (the user's rule, 2026-11-11).
    const EXPECTED_WARNINGS: &[(&str, &str, &str)] = &[
        (
            "sipeed-tang-nano-9k/forth-engine",
            "brams_map.v:114",
            WHY_GOWIN_BRAMS,
        ),
        (
            "sipeed-tang-nano-20k/forth-engine",
            "brams_map.v:114",
            WHY_GOWIN_BRAMS,
        ),
        (
            "sipeed-tang-primer-20k-dock/forth-engine",
            "brams_map.v:114",
            WHY_GOWIN_BRAMS,
        ),
        (
            "*/random-dice",
            "Clock net 'random_numbers.g_ring[",
            WHY_RINGS,
        ),
    ];

    const WHY_RINGS: &str = "The random seed comes from rings that oscillate by themselves. \
        nextpnr-xilinx takes each of their signals for a clock, and warns that it has no \
        timing constraint. They have no speed to reach, so there's none to give.";

    const WHY_GOWIN_BRAMS: &str = "yosys's Gowin block RAM map (brams_map.v) selects \
        data bits past the end of a RAM port narrower than 9 bits, as Forth's 4096-cell \
        RAM gets; the bits it sets to undef are unused. Reported upstream: \
        https://github.com/YosysHQ/yosys/issues/6618 (remove these entries once it's fixed)";

    /// Every example verifies (lint, then build) with no warnings and passes
    /// its tests on a real engine, and so does every board's Bare Minimum
    /// (slow: hundreds of projects):
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> LOGIX_IDE_TEST_ENGINE_FOLDER=<engine folder with packages> cargo test real_examples_build -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_examples_build() {
        let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("set {k}"));
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            Path::new(&var("LOGIX_IDE_TEST_ENGINE_FOLDER")),
        )
        .await
        .unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let cancel = CancellationToken::new();
        let mut failed = Vec::new();
        let all = crate::examples::all();
        let run_one = |board: String, label: String, dir: PathBuf, files: Vec<String>| {
            let engine = &engine;
            let cancel = &cancel;
            async move {
                let constraint = crate::build_dir::constraint_file_name(&files).map(str::to_owned);
                // With the example's own settings, such as its clock check.
                let settings = project::load(&dir).unwrap().build;
                let mut input = TaskInput {
                    board: &board,
                    board_variant: None,
                    settings: &settings,
                    custom_boards: None,
                    source_folder: &dir,
                    files: &files,
                    constraint_file: constraint.as_deref(),
                    // Verify as Logix IDE runs it: lint, then build.
                    lint: true,
                    target: None,
                    device: None,
                    debug_port: None,
                    install_driver: false,
                    allow_same_ids: false,
                    redraw_diagram: false,
                    diagram_module: None,
                    diagram_parameters: Default::default(),
                };
                let mut problems = Vec::new();
                let build = run(engine, Task::Build, &input, |_| {}, cancel)
                    .await
                    .unwrap();
                if !build.ok {
                    problems.push(format!("build: {:?}", build.diagnostics));
                }
                // Examples verify and build with no warnings (the user's
                // rule, 2026-11-11), apart from the inevitable ones listed in
                // EXPECTED_WARNINGS, which Logix IDE still shows.
                // Matched on the file, line and message together: Logix
                // Engine puts the yosys file's path in the file on Windows,
                // and leaves it in the message on macOS and Linux.
                for d in build.diagnostics.iter().filter(|d| {
                    let full = format!(
                        "{}:{} {}",
                        d.file.as_deref().unwrap_or(""),
                        d.line.unwrap_or(0),
                        d.message
                    );
                    d.severity != Severity::Error
                        && !EXPECTED_WARNINGS.iter().any(|(e, text, _)| {
                            let named = match e.strip_prefix('*') {
                                Some(name) => label.ends_with(name),
                                None => *e == label,
                            };
                            named && full.contains(text)
                        })
                }) {
                    problems.push(format!(
                        "warning: {}:{} {}",
                        d.file.as_deref().unwrap_or("-"),
                        d.line.unwrap_or(0),
                        d.message.replace('\n', " | ")
                    ));
                }
                if files.iter().any(|f| project::is_testbench(f)) {
                    input.target = None;
                    let test = run(engine, Task::Test, &input, |_| {}, cancel)
                        .await
                        .unwrap();
                    if !test.ok {
                        problems.push(format!("test: {:?}", test.diagnostics));
                    }
                }
                println!(
                    "{label}: {}",
                    if problems.is_empty() { "ok" } else { "FAILED" }
                );
                (problems.is_empty(), format!("{label}: {problems:?}"))
            }
        };
        for (i, e) in all.iter().enumerate() {
            let dir = tmp.path().join(format!("e{i}"));
            let files = example_files(&e.board, &e.name, &dir);
            let label = format!("{}/{}", e.board, e.name);
            let (ok, why) = run_one(e.board.clone(), label, dir, files).await;
            if !ok {
                failed.push(why);
            }
        }
        // Every board's Bare Minimum.
        for (i, board) in crate::examples::bare_minimum_boards()
            .into_iter()
            .enumerate()
        {
            let dir = tmp.path().join(format!("b{i}"));
            let files = example_files(&board, crate::examples::BARE_MINIMUM, &dir);
            let label = format!("{board}/{}", crate::examples::BARE_MINIMUM);
            let (ok, why) = run_one(board.clone(), label, dir, files).await;
            if !ok {
                failed.push(why);
            }
        }
        for f in &failed {
            println!("{f}");
        }
        assert!(failed.is_empty(), "{} failed", failed.len());
    }

    /// Old projects whose missed clock (Logix Engine's "Max frequency ...
    /// (FAIL at ...)") real_old_projects_build prints and accepts, by label
    /// (the user's decision, 2026-12-20). The first forth-engine had almost
    /// no speed to spare at 100 MHz, and Logix Engine flattens Xilinx designs
    /// since 2026-12-17 (openlogix/logix-engine#218), which made it a little
    /// slower. Its cpu.v is faster since openlogix/logix-ide#339, so the
    /// current example passes. Four more boards' miss it since the FPGA tools
    /// of 2026-12-25, whose Xilinx timing is stricter (the user's decision,
    /// 2026-12-29). Any other error in them still fails the test.
    const OLD_MISSED_CLOCKS: &[&str] = &[
        "2026-12-12/alchitry-au/forth-engine",
        "2026-12-12/alchitry-au-plus/forth-engine",
        "2026-12-12/arty-a7-35t/forth-engine",
        "2026-12-12/arty-a7-100t/forth-engine",
        "2026-12-12/basys3/forth-engine",
        "2026-12-12/nexys-a7-50t/forth-engine",
        "2026-12-12/nexys-a7-100t/forth-engine",
    ];

    /// Old projects (backward compatibility, in the website repo's
    /// CLAUDE.md): every project of older `logix-ide-examples` packages,
    /// such as those of the stable releases users have, opens in this
    /// Logix IDE and verifies (lint, then build) and passes its tests on a
    /// real engine, as a user's project made from one would. The folder
    /// holds one unpacked package per subfolder (`<release>/<board>/<name>/`;
    /// the test-slow workflow's old-projects step). Warnings are printed,
    /// not failures: a newer tool may warn about old code that still works.
    /// So is a missed clock in OLD_MISSED_CLOCKS.
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> LOGIX_IDE_TEST_ENGINE_FOLDER=<engine folder with packages> LOGIX_IDE_TEST_OLD_EXAMPLES_FOLDER=<folder> cargo test real_old_projects_build -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_old_projects_build() {
        let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("set {k}"));
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            Path::new(&var("LOGIX_IDE_TEST_ENGINE_FOLDER")),
        )
        .await
        .unwrap();
        let old = PathBuf::from(var("LOGIX_IDE_TEST_OLD_EXAMPLES_FOLDER"));
        let subdirs = |dir: &Path| {
            let mut list: Vec<PathBuf> = std::fs::read_dir(dir)
                .unwrap()
                .flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.is_dir() && !p.file_name().unwrap().to_string_lossy().starts_with('.')
                })
                .collect();
            list.sort();
            list
        };
        let tmp = tempfile::tempdir().unwrap();
        let cancel = CancellationToken::new();
        let mut failed = Vec::new();
        let mut count = 0;
        for release in subdirs(&old) {
            for board in subdirs(&release) {
                for example in subdirs(&board) {
                    // With / on Windows too, as OLD_MISSED_CLOCKS has them.
                    let label = example
                        .strip_prefix(&old)
                        .unwrap()
                        .display()
                        .to_string()
                        .replace('\\', "/");
                    count += 1;
                    // A copy, as a user's project made from it: the build
                    // writes into the project folder.
                    let dir = tmp.path().join(format!("p{count}"));
                    crate::examples::copy_dir(&example, &dir).unwrap();
                    let opened = match crate::project::load(&dir) {
                        Ok(p) => p,
                        Err(e) => {
                            println!("{label}: FAILED");
                            failed.push(format!("{label}: open: {e:#}"));
                            continue;
                        }
                    };
                    let Some(board) = opened.board.clone() else {
                        println!("{label}: FAILED");
                        failed.push(format!("{label}: open: no board"));
                        continue;
                    };
                    let files: Vec<String> = opened.files.iter().map(|f| f.name.clone()).collect();
                    let constraint =
                        crate::build_dir::constraint_file_name(&files).map(str::to_owned);
                    let variant = (!opened.variant.is_empty()).then_some(&opened.variant);
                    let mut input = TaskInput {
                        board: &board,
                        board_variant: variant,
                        settings: &opened.build,
                        custom_boards: None,
                        source_folder: &dir,
                        files: &files,
                        constraint_file: constraint.as_deref(),
                        lint: true,
                        target: None,
                        device: None,
                        debug_port: None,
                        install_driver: false,
                        allow_same_ids: false,
                        redraw_diagram: false,
                        diagram_module: None,
                        diagram_parameters: Default::default(),
                    };
                    let mut problems = Vec::new();
                    let build = run(&engine, Task::Build, &input, |_| {}, &cancel)
                        .await
                        .unwrap();
                    let errors: Vec<_> = build
                        .diagnostics
                        .iter()
                        .filter(|d| d.severity == Severity::Error)
                        .collect();
                    let only_missed_clock = !errors.is_empty()
                        && errors.iter().all(|d| {
                            d.message.starts_with("Max frequency for clock")
                                && d.message.contains("(FAIL at")
                        });
                    if !build.ok && only_missed_clock && OLD_MISSED_CLOCKS.contains(&label.as_str())
                    {
                        println!("{label}: missed clock, accepted: {}", errors[0].message);
                    } else if !build.ok {
                        problems.push(format!("build: {:?}", build.diagnostics));
                    }
                    for d in build
                        .diagnostics
                        .iter()
                        .filter(|d| d.severity != Severity::Error)
                    {
                        println!(
                            "{label}: warning: {}:{} {}",
                            d.file.as_deref().unwrap_or("-"),
                            d.line.unwrap_or(0),
                            d.message.replace('\n', " | ")
                        );
                    }
                    if files.iter().any(|f| project::is_testbench(f)) {
                        input.target = None;
                        let test = run(&engine, Task::Test, &input, |_| {}, &cancel)
                            .await
                            .unwrap();
                        if !test.ok {
                            problems.push(format!("test: {:?}", test.diagnostics));
                        }
                    }
                    println!(
                        "{label}: {}",
                        if problems.is_empty() { "ok" } else { "FAILED" }
                    );
                    if !problems.is_empty() {
                        failed.push(format!("{label}: {problems:?}"));
                    }
                }
            }
        }
        for f in &failed {
            println!("{f}");
        }
        assert!(count > 0, "no project in {}", old.display());
        assert!(failed.is_empty(), "{} of {count} failed", failed.len());
    }

    /// Every example's and every board's Bare Minimum's Verilog files open
    /// in the editor with no language server problems (Verible's, run as
    /// Logix Engine gives it, as Logix IDE runs it). Its parser differs from
    /// the build's: an example that builds can still show an error in the
    /// editor (an instance named `units`, which Verible takes for a keyword,
    /// 2026-11-28). Fast, and no board needed:
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> LOGIX_IDE_TEST_ENGINE_FOLDER=<engine folder with packages> cargo test real_examples_language_server -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_examples_language_server() {
        use crate::language_server::LanguageServer;
        use std::time::Duration;
        let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("set {k}"));
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            Path::new(&var("LOGIX_IDE_TEST_ENGINE_FOLDER")),
        )
        .await
        .unwrap();
        let info = super::super::info::engine_info(&engine).await.unwrap();
        let command = super::super::info::parse_language_server(&info).unwrap();
        let (sources, includes) = super::super::info::hdl_extensions(&info).unwrap();
        let verilog = |name: &str| {
            Path::new(name)
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| sources.iter().chain(&includes).any(|x| x == e))
        };
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<String>();
        let mut server = LanguageServer::start(
            &command,
            move |m| {
                let _ = tx.send(m);
            },
            || {},
        )
        .unwrap();
        let send = |v: Value| v.to_string();
        server
            .send(&send(
                json!({"jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {"processId": null, "rootUri": null, "capabilities": {}}}),
            ))
            .await
            .unwrap();
        server
            .send(&send(
                json!({"jsonrpc": "2.0", "method": "initialized", "params": {}}),
            ))
            .await
            .unwrap();

        // Every project: the examples, then each board's Bare Minimum.
        let mut projects: Vec<(String, String)> = crate::examples::all()
            .into_iter()
            .map(|e| (e.board, e.name))
            .collect();
        projects.extend(
            crate::examples::bare_minimum_boards()
                .into_iter()
                .map(|b| (b, crate::examples::BARE_MINIMUM.to_string())),
        );
        assert!(!projects.is_empty(), "no examples");
        let tmp = tempfile::tempdir().unwrap();
        let mut failed = Vec::new();
        let mut opened = 0;
        for (i, (board, name)) in projects.iter().enumerate() {
            let dir = tmp.path().join(format!("p{i}"));
            for file in example_files(board, name, &dir)
                .into_iter()
                .filter(|f| verilog(f))
            {
                let path = dir.join(&file);
                let uri = format!(
                    "file://{}{}",
                    if cfg!(windows) { "/" } else { "" },
                    path.display().to_string().replace('\\', "/")
                );
                let text = std::fs::read_to_string(&path).unwrap();
                server
                    .send(&send(
                        json!({"jsonrpc": "2.0", "method": "textDocument/didOpen",
                        "params": {"textDocument": {"uri": uri, "languageId": "verilog",
                            "version": 1, "text": text}}}),
                    ))
                    .await
                    .unwrap();
                opened += 1;
                // Its diagnostics, published once the server has parsed it
                // (an empty list when it's clean).
                let diagnostics = loop {
                    let message = tokio::time::timeout(Duration::from_secs(20), rx.recv())
                        .await
                        .unwrap_or_else(|_| panic!("no diagnostics for {board}/{name}/{file}"))
                        .expect("the language server stopped");
                    let m: Value = serde_json::from_str(&message).unwrap();
                    if m["method"] == "textDocument/publishDiagnostics"
                        && m["params"]["uri"] == uri.as_str()
                    {
                        break m["params"]["diagnostics"]
                            .as_array()
                            .cloned()
                            .unwrap_or_default();
                    }
                };
                for d in &diagnostics {
                    failed.push(format!(
                        "{board}/{name}/{file}:{} {}",
                        d["range"]["start"]["line"].as_u64().map_or(0, |l| l + 1),
                        d["message"].as_str().unwrap_or("?")
                    ));
                }
                server
                    .send(&send(
                        json!({"jsonrpc": "2.0", "method": "textDocument/didClose",
                        "params": {"textDocument": {"uri": uri}}}),
                    ))
                    .await
                    .unwrap();
            }
        }
        server.stop().await;
        println!("{opened} files in {} projects", projects.len());
        for f in &failed {
            println!("{f}");
        }
        assert!(opened > 0, "no Verilog files");
        assert!(failed.is_empty(), "{} problems", failed.len());
    }

    /// The board the fake backend's fixtures are captured for, and the line
    /// its build error comes from (with its ";" removed).
    const FIXTURES_BOARD: &str = "icesugar-1-5";
    const FIXTURES_BROKEN: &str = "reg [N-1:0] counter = {N{1'b0}};";

    /// Recaptures the fake backend's fixtures (`ui/e2e/fixtures/`) from a
    /// real engine, for the iCESugar v1.5 Blinky (the fake's, `fakeBackend.ts`):
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> LOGIX_IDE_TEST_ENGINE_FOLDER=<engine folder with packages> LOGIX_IDE_TEST_FIXTURES_OUT=../ui/e2e/fixtures cargo test capture_fixtures -- --ignored`
    #[tokio::test]
    #[ignore]
    async fn capture_fixtures() {
        let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("set {k}"));
        let out = PathBuf::from(var("LOGIX_IDE_TEST_FIXTURES_OUT"));
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            Path::new(&var("LOGIX_IDE_TEST_ENGINE_FOLDER")),
        )
        .await
        .unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().canonicalize().unwrap().join("build");
        std::fs::create_dir_all(&dir).unwrap();
        // The iCESugar v1.5's Blinky, as Logix IDE ships it (the canonical
        // board, the website repo's CLAUDE.md).
        let files: Vec<String> = example_files(FIXTURES_BOARD, "blinky", &dir)
            .into_iter()
            .filter(|f| f != "logix-ide.toml")
            .collect();
        let blinky: &'static str = std::fs::read_to_string(dir.join("main.v")).unwrap().leak();
        // Scratch paths as they are in Logix IDE.
        let home = std::env::var("HOME").unwrap();
        let tidy = |line: &str| {
            line.replace(&dir.to_string_lossy().into_owned(), "~/.logix/build")
                .replace(&home, "~")
        };
        let settings = BuildSettings::default();
        let settings = &settings;
        let capture = |task: Task, target: Option<&'static str>, main: &'static str, name: &str| {
            std::fs::write(dir.join("main.v"), main).unwrap();
            let lines = Arc::new(Mutex::new(Vec::new()));
            let sink = {
                let lines = lines.clone();
                move |e: TaskEvent| {
                    if matches!(e, TaskEvent::Line { .. }) {
                        lines.lock().unwrap().push(e)
                    }
                }
            };
            let input = TaskInput {
                board: FIXTURES_BOARD,
                board_variant: None,
                settings,
                custom_boards: None,
                source_folder: &dir,
                files: &files,
                constraint_file: Some("pinout.pcf"),
                lint: true,
                target,
                device: None,
                debug_port: None,
                install_driver: false,
                allow_same_ids: false,
                redraw_diagram: false,
                diagram_module: None,
                diagram_parameters: Default::default(),
            };
            let engine = &engine;
            let path = out.join(name);
            let tidy = &tidy;
            async move {
                let outcome = run(engine, task, &input, sink, &CancellationToken::new())
                    .await
                    .unwrap();
                // The console's events, as the UI gets them (with each
                // line's tool, redraw flag and location).
                let events: Vec<TaskEvent> = lines
                    .lock()
                    .unwrap()
                    .iter()
                    .cloned()
                    .map(|mut e| {
                        if let TaskEvent::Line { line, .. } = &mut e {
                            *line = tidy(line);
                        }
                        e
                    })
                    .collect();
                std::fs::write(path, serde_json::to_string_pretty(&events).unwrap() + "\n")
                    .unwrap();
                outcome
            }
        };
        // The ";" missing after "reg [N-1:0] counter = 0".
        assert!(blinky.contains(FIXTURES_BROKEN));
        let broken = blinky
            .replace(FIXTURES_BROKEN, FIXTURES_BROKEN.trim_end_matches(';'))
            .leak();
        // The boards and FPGAs, as get_boards and get_fpga_families give
        // them, and the examples for those boards, as get_examples does.
        let catalog = super::super::catalog(&engine).await.unwrap();
        let all = crate::examples::all();
        let total = all.len();
        let examples: Vec<_> = all
            .into_iter()
            .filter(|e| catalog.boards.iter().any(|b| b.id == e.board))
            .collect();
        let hidden = total - examples.len();
        let json = |v: serde_json::Value| serde_json::to_string_pretty(&v).unwrap() + "\n";
        std::fs::write(
            out.join("catalog.json"),
            json(json!({"boards": catalog.boards, "examples": examples, "hidden": hidden})),
        )
        .unwrap();
        std::fs::write(out.join("fpgas.json"), json(json!(catalog.families))).unwrap();
        // Built from scratch, so each command line is shown.
        let _ = std::fs::remove_dir_all(dir.join("_build"));
        let verified = capture(Task::Build, None, blinky, "verify.json").await;
        assert!(verified.ok);
        // Its report, as Board Utilization shows it.
        std::fs::write(
            out.join("verify-report.json"),
            serde_json::to_string_pretty(&verified.report).unwrap() + "\n",
        )
        .unwrap();
        assert!(
            !capture(Task::Build, None, broken, "verify-error.json")
                .await
                .ok
        );
        assert!(capture(Task::Test, None, blinky, "test.json").await.ok);
        let diagram = capture(Task::Diagram, None, blinky, "diagram.json").await;
        std::fs::write(out.join("diagram.html"), diagram.diagram_page.unwrap()).unwrap();
        // The Waveforms window's page (the docs' waveforms screenshot).
        let simulated = capture(Task::Simulate, Some("main_tb.v"), blinky, "simulate.json").await;
        std::fs::write(out.join("waveforms.html"), simulated.wave_page.unwrap()).unwrap();
    }
}

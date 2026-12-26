//! Debug's engine calls besides the task's own (`task.rs` builds with the
//! debug file, programs, then `open_debug` and `open_debug_panel`):
//! Logix Engine's `list_nets`, for the net picker; `edit_debug_file`, which
//! reads and writes the debug file for the picker and the Debugger window
//! (the IDE never edits its TOML itself); `check_debug_file` with the
//! design, for the picker's problems; and `close_debug`, for Stop and
//! closing the debug window (its docs/tool-api.md, Debugger).

use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::client::{Engine, ToolFailure};
use super::{boards_fields, BoardsFolder, Variant};

/// A net the debug file can name, as `list_nets` gives it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Net {
    /// Its path from the top module, such as `main.count`.
    pub path: String,
    /// Its width in bits.
    pub width: u32,
    /// input, output or inout for a port of the top module; internal
    /// otherwise.
    pub kind: String,
    /// Whether a debug file may watch it.
    pub can_watch: bool,
    /// Whether a debug file may drive it.
    pub can_drive: bool,
    /// Why it can't be watched or driven, when either is false.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why_not: Option<String>,
    /// The pin file's pin for a one-bit port.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pin: Option<String>,
    /// The board clock's frequency in MHz, when `pin` is the board's clock.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clock_mhz: Option<f64>,
    /// How the debug file names it as the debugger's clock (a top module
    /// input by its port name, any other net by its path), for a one-bit
    /// net.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clock_name: Option<String>,
}

/// A net the debugger's clock may be, as `list_nets`' `clock_candidates`
/// gives them, the engine's choice first: `clock` is what the debug file
/// says, `clock_mhz` the board clock's frequency on its pin.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClockCandidate {
    pub net: String,
    pub clock: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clock_mhz: Option<f64>,
}

/// One of the board's UART resources, as `list_nets`' `uarts` gives them.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Uart {
    pub resource: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tx: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rx: Option<String>,
}

/// One of the board's pins, as `list_nets`' `board_pins` gives it: for the
/// net picker's pin menus (test points, the debugger's TX and RX), header
/// and PMOD pins first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BoardPin {
    /// The FPGA pin, as the pin file names it.
    pub pin: String,
    /// The header or PMOD it's on, and its position there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<String>,
    /// The board's resources on it, such as `uart.tx` or `pmod1[2]`.
    #[serde(default)]
    pub on: Vec<String>,
    /// The I/O standard the board gives it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub io_standard: Option<String>,
    /// The design's port already on it, in the pin file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub port: Option<String>,
    /// The pin's function, where the FPGA tools' database gives one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub function: Option<String>,
}

/// `list_nets`' answer: the design's nets and the board's pins, and the
/// debugger's settings to offer: its clocks, the board's UARTs, the default
/// baud and the bauds to suggest.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DebugNets {
    pub nets: Vec<Net>,
    pub board_pins: Vec<BoardPin>,
    pub clock_candidates: Vec<ClockCandidate>,
    pub uarts: Vec<Uart>,
    pub default_baud: u32,
    pub suggested_bauds: Vec<u32>,
}

/// `edit_debug_file`'s answer: the new text, whether it changed, what the
/// engine took out (settings it refuses, lines that weren't TOML), and
/// what the file says, for the net picker.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Edited {
    pub text: String,
    #[serde(default)]
    pub changed: bool,
    #[serde(default)]
    pub removed: Vec<String>,
    #[serde(default)]
    pub clock: Option<String>,
    #[serde(default)]
    pub clock_mhz: Option<f64>,
    #[serde(default)]
    pub uplink: Option<Uplink>,
    #[serde(default)]
    pub watch: Vec<String>,
    #[serde(default)]
    pub drive: Vec<String>,
    #[serde(default)]
    pub test_points: Vec<EditedTestPoint>,
    #[serde(default)]
    pub net_lists: Vec<EditedNetList>,
    #[serde(default)]
    pub has_nets: bool,
}

/// The debug file's uplink, as `edit_debug_file` reads it.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Uplink {
    #[serde(default)]
    pub resource: Option<String>,
    #[serde(default)]
    pub tx: Option<String>,
    #[serde(default)]
    pub rx: Option<String>,
    #[serde(default)]
    pub baud: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EditedTestPoint {
    pub net: String,
    #[serde(default)]
    pub pins: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EditedNetList {
    pub section: String,
    pub nets: Vec<String>,
}

/// Why `edit_debug_file` couldn't edit a text.
#[derive(Debug)]
pub enum EditError {
    /// The text isn't TOML, and too little of it reads to edit it (the
    /// engine's `fix_debug_file` action): its message, for people.
    NotToml(String),
    Other(anyhow::Error),
}

/// Logix Engine's edit of a debug file's text (None for a new file) with
/// `operations` (its docs/tool-api.md, `edit_debug_file`); none just reads it.
pub async fn edit_file(
    engine: &Engine,
    text: Option<&str>,
    operations: Vec<Value>,
) -> std::result::Result<Edited, EditError> {
    let args = json!({ "text": text.unwrap_or(""), "operations": operations });
    match engine.call("edit_debug_file", args, None).await {
        Err(e) => Err(EditError::Other(e)),
        Ok(Err(e)) if e["action"]["code"] == "fix_debug_file" => Err(EditError::NotToml(
            e["message"].as_str().unwrap_or("").to_string(),
        )),
        Ok(Err(e)) => Err(EditError::Other(ToolFailure::from_value(&e).into())),
        Ok(Ok(out)) => serde_json::from_value(out).map_err(|e| EditError::Other(e.into())),
    }
}

/// A problem `check_debug_file` finds, at its place in the file: `place`
/// is the setting or section (`clock`, `clock_mhz`, `uplink`, `watch`,
/// `drive`, `test_point`, `file`), `index` its entry in a section, and
/// `net`, `pin` and `port` what it's about.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Problem {
    pub code: String,
    pub place: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub index: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub net: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pin: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub port: Option<String>,
    pub message: String,
}

/// The design a debug file is checked against, as for `list_nets`.
pub struct Design<'a> {
    pub board: &'a str,
    pub variant: &'a Variant,
    pub custom_boards: Option<&'a BoardsFolder>,
    pub source_folder: &'a std::path::Path,
    pub files: &'a [String],
    pub constraint_file: Option<&'a str>,
    /// The project's macros, as `defines`.
    pub defines: Value,
}

impl Design<'_> {
    pub(super) fn args(&self) -> Value {
        let mut args = json!({
            "board": self.board,
            "board_variant": self.variant,
            "custom_boards_folder": boards_fields(self.custom_boards).0,
            "top_module": super::TOP_MODULE,
            "source_folder": self.source_folder,
            "source_files": super::task::design_files(self.files),
            "defines": self.defines,
        });
        // Each port's pin, and the board clock's MHz.
        if let Some(file) = self.constraint_file {
            args["constraint_file"] = json!(file);
        }
        args
    }
}

/// Logix Engine's check of a debug file's text against the design: every
/// problem a debug build would refuse, at its place.
pub async fn check_design(
    engine: &Engine,
    text: &str,
    design: &Design<'_>,
) -> Result<Vec<Problem>> {
    let mut args = design.args();
    args["text"] = json!(text);
    let out = call(engine, "check_debug_file", args).await?;
    Ok(match out.get("problems") {
        Some(p) => serde_json::from_value(p.clone())?,
        None => Vec::new(),
    })
}

async fn call(engine: &Engine, tool: &str, args: Value) -> Result<Value> {
    engine
        .call(tool, args, None)
        .await?
        .map_err(|e| anyhow::Error::from(ToolFailure::from_value(&e)))
}

/// The design's nets: yosys reads and elaborates it only, so it's quick.
pub async fn list_nets(engine: &Engine, design: &Design<'_>) -> Result<DebugNets> {
    let result = call(engine, "list_nets", design.args()).await?;
    Ok(serde_json::from_value(result)?)
}

/// Ends a debug session: the engine releases its driven nets and its port.
pub async fn close(engine: &Engine, session: &str) -> Result<()> {
    call(engine, "close_debug", json!({ "session": session })).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_the_engine_says_is_kept() {
        let net: Net = serde_json::from_value(json!({
            "path": "main.rgb", "width": 3, "kind": "internal",
            "can_watch": false, "can_drive": false, "why_not": "Pin only."
        }))
        .unwrap();
        assert_eq!((net.can_watch, net.can_drive), (false, false));
        assert_eq!(net.why_not.as_deref(), Some("Pin only."));
    }

    #[test]
    fn can_watch_and_can_drive_are_required() {
        let missing = serde_json::from_value::<Net>(
            json!({"path": "main.led", "width": 1, "kind": "output"}),
        );
        assert!(missing.is_err());
    }

    #[test]
    fn list_nets_gives_the_settings_to_offer() {
        let nets: DebugNets = serde_json::from_value(json!({
            "nets": [{"path": "main.clk", "width": 1, "kind": "input",
                      "can_watch": true, "can_drive": false, "clock_name": "clk"}],
            "board_pins": [],
            "clock_candidates": [{"net": "main.clk", "clock": "clk", "clock_mhz": 12.0}],
            "uarts": [{"resource": "uart", "tx": "6", "rx": "4", "io_standard": "LVCMOS33"}],
            "default_baud": 115200,
            "suggested_bauds": [9600, 115200]
        }))
        .unwrap();
        assert_eq!(nets.nets[0].clock_name.as_deref(), Some("clk"));
        assert_eq!(nets.clock_candidates[0].clock_mhz, Some(12.0));
        assert_eq!(nets.uarts[0].tx.as_deref(), Some("6"));
        assert_eq!(nets.suggested_bauds, [9600, 115200]);
        assert_eq!(nets.default_baud, 115_200);
        // An engine without the debugger's settings is too old.
        assert!(
            serde_json::from_value::<DebugNets>(json!({"nets": [], "board_pins": []})).is_err()
        );
    }

    /// The debug file's engine calls against a real engine, on the
    /// alhambra-ii blinky example (no board needed):
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> LOGIX_IDE_TEST_ENGINE_FOLDER=<engine folder with packages> cargo test real_engine_debug_file -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_engine_debug_file() {
        use crate::debug_file::{self, Settings, TestPoint};
        let folder = std::env::var("LOGIX_IDE_TEST_ENGINE_FOLDER")
            .expect("set LOGIX_IDE_TEST_ENGINE_FOLDER");
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            std::path::Path::new(&folder),
        )
        .await
        .unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("design");
        crate::examples::write("alhambra-ii", "blinky", &dir).unwrap();
        let files: Vec<String> = crate::project::load(&dir)
            .unwrap()
            .files
            .into_iter()
            .map(|f| f.name)
            .collect();
        let constraint = crate::build_dir::constraint_file_name(&files).map(str::to_owned);
        let variant = Variant::default();
        let design = Design {
            board: "alhambra-ii",
            variant: &variant,
            custom_boards: None,
            source_folder: &dir,
            files: &files,
            constraint_file: constraint.as_deref(),
            defines: json!({}),
        };
        let nets = list_nets(&engine, &design).await.unwrap();
        println!("{:?} {:?}", nets.clock_candidates, nets.uarts);
        let clock = nets.clock_candidates.first().expect("a clock").clone();
        let watched = nets
            .nets
            .iter()
            .find(|n| n.can_watch && n.path != clock.net)
            .expect("a net to watch")
            .path
            .clone();
        assert!(!nets.suggested_bauds.is_empty());

        // The picker's choice, written into a new file.
        let settings = Settings {
            clock: clock.clock.clone(),
            uart: nets.uarts.first().map(|u| u.resource.clone()),
            ..Settings::default()
        };
        let ops = debug_file::operations(&settings, std::slice::from_ref(&watched), &[], &[], &[]);
        let text = edit_file(&engine, None, ops).await.unwrap().text;
        assert!(text.starts_with("#:schema "), "{text}");
        // Read back as the picker sees it.
        let read = edit_file(&engine, Some(&text), Vec::new()).await.unwrap();
        let config = debug_file::config(true, read);
        assert_eq!(config.settings.clock, clock.clock);
        assert_eq!(config.watch, std::slice::from_ref(&watched));
        // No problem with the design.
        let problems = check_design(&engine, &text, &design).await.unwrap();
        assert!(
            problems
                .iter()
                .all(|p| p.code == "uart_in_use" || p.code == "no_uart"),
            "{problems:?}"
        );

        // A net the design doesn't have, and a test point on the clock's pin.
        let pin = nets
            .nets
            .iter()
            .find(|n| n.path == clock.net)
            .and_then(|n| n.pin.clone());
        let tps: Vec<TestPoint> = pin
            .iter()
            .map(|p| TestPoint {
                net: watched.clone(),
                pins: vec![p.clone()],
            })
            .collect();
        let ops = debug_file::operations(&settings, &["main.gone".into()], &[], &tps, &[]);
        let bad = edit_file(&engine, Some(&text), ops).await.unwrap().text;
        let problems = check_design(&engine, &bad, &design).await.unwrap();
        println!("{problems:?}");
        assert!(problems.iter().any(|p| p.code == "net_not_in_design"
            && p.place == "watch"
            && p.net.as_deref() == Some("main.gone")));
        if pin.is_some() {
            assert!(problems.iter().any(|p| p.code == "test_point_pin_in_use"));
        }

        // The Debugger window's layout.
        let layout = json!({"op": "set_layout", "layout": {"watch": [watched], "drive": [], "refreshMs": 200, "windowS": null, "formats": null, "colors": null}});
        let laid = edit_file(&engine, Some(&text), vec![layout]).await.unwrap();
        assert!(
            laid.changed && laid.text.contains("refresh_ms = 200"),
            "{}",
            laid.text
        );

        // Too broken to edit.
        match edit_file(&engine, Some("= =\n"), Vec::new()).await {
            Err(EditError::NotToml(why)) => assert!(why.contains("isn't valid TOML"), "{why}"),
            other => panic!("{other:?}"),
        }
    }
}

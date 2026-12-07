//! Debug's engine calls besides the task's own (`task.rs` builds with the
//! debug file, programs, then `open_debug` and `open_debug_panel`):
//! Logix Engine's `list_nets`, for the net picker, `check_debug_file`, for
//! the debug file the picker reads and writes, and `close_debug`, for Stop
//! and closing the debug window (its docs/tool-api.md, Debugger).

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
    /// Whether a debug file may watch it. Logix Engine releases before
    /// 2026-11-28 don't say (None until `list_nets` fills it in).
    #[serde(default)]
    pub can_watch: Option<bool>,
    /// Whether a debug file may drive it (the same).
    #[serde(default)]
    pub can_drive: Option<bool>,
    /// Why it can't be watched or driven, when either is false.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why_not: Option<String>,
    /// The pin file's pin for a one-bit port (engines since 2026-12-04).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pin: Option<String>,
    /// The board clock's frequency in MHz, when `pin` is the board's clock.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub clock_mhz: Option<f64>,
}

/// One of the board's pins, as `list_nets`' `board_pins` gives it (Logix
/// Engine since 2026-12-05): for the net picker's pin menus (test points,
/// the debugger's TX and RX), header and PMOD pins first.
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

/// `list_nets`' answer: the design's nets and the board's pins (none from
/// engines before 2026-12-05).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DebugNets {
    pub nets: Vec<Net>,
    pub board_pins: Vec<BoardPin>,
}

impl Net {
    /// Fills in what an older engine doesn't say, as its rules were: any
    /// net can be watched, and only internal nets driven, except a word of
    /// an array yosys splits into nets (`main.mem[3]`), which debug files
    /// can't name.
    fn with_defaults(mut self) -> Self {
        let word = self
            .path
            .rsplit('.')
            .next()
            .is_some_and(|last| last.contains('['));
        if word && self.can_watch.is_none() {
            let array = self
                .path
                .rsplit_once('[')
                .map_or(self.path.as_str(), |(a, _)| a);
            self.why_not = Some(format!(
                "It is one word of the array {array}: debug files can't name a word of an array yet."
            ));
            self.can_watch = Some(false);
            self.can_drive = Some(false);
        }
        self.can_watch.get_or_insert(true);
        let internal = self.kind == "internal";
        self.can_drive.get_or_insert(internal);
        if !internal && self.why_not.is_none() && self.can_drive == Some(false) {
            self.why_not = Some(
                "It is a port of the top module: debug files can watch it, but drive internal nets only."
                    .into(),
            );
        }
        self
    }
}

/// `check_debug_file`'s answer, as far as the IDE needs it: the file with
/// what the engine would refuse taken out (None when there was nothing to
/// take out, or the text isn't TOML), and what it took out, for people.
#[derive(Debug, Default, Deserialize)]
pub struct FileCheck {
    #[serde(default)]
    pub cleaned: Option<String>,
    #[serde(default)]
    pub removed: Vec<String>,
}

/// Logix Engine's check of a debug file's text, with the cleaned copy.
pub async fn check_file(engine: &Engine, text: &str) -> Result<FileCheck> {
    let out = call(engine, "check_debug_file", json!({ "text": text })).await?;
    Ok(serde_json::from_value(out)?)
}

async fn call(engine: &Engine, tool: &str, args: Value) -> Result<Value> {
    engine
        .call(tool, args, None)
        .await?
        .map_err(|e| anyhow::Error::from(ToolFailure::from_value(&e)))
}

/// The design's nets: yosys reads and elaborates it only, so it's quick.
pub async fn list_nets(
    engine: &Engine,
    board: &str,
    variant: &Variant,
    custom_boards: Option<&BoardsFolder>,
    source_folder: &std::path::Path,
    files: &[String],
    constraint_file: Option<&str>,
) -> Result<DebugNets> {
    let sources = super::task::design_files(files);
    let mut args = json!({
        "board": board,
        "board_variant": variant,
        "custom_boards_folder": boards_fields(custom_boards).0,
        "top_module": super::TOP_MODULE,
        "source_folder": source_folder,
        "source_files": sources,
    });
    // Each port's pin, and the board clock's MHz, for Debug's settings
    // (Logix Engine since 2026-12-04).
    if let Some(file) = constraint_file {
        args["constraint_file"] = json!(file);
    }
    let result = call(engine, "list_nets", args).await?;
    let nets: Vec<Net> = serde_json::from_value(result["nets"].clone())?;
    let board_pins: Vec<BoardPin> = match result.get("board_pins") {
        Some(pins) => serde_json::from_value(pins.clone())?,
        None => Vec::new(),
    };
    Ok(DebugNets {
        nets: nets.into_iter().map(Net::with_defaults).collect(),
        board_pins,
    })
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
    fn older_engines_get_the_old_rule() {
        let nets: Vec<Net> = serde_json::from_value(json!([
            {"path": "main.led", "width": 1, "kind": "output"},
            {"path": "main.count", "width": 8, "kind": "internal"},
        ]))
        .unwrap();
        let nets: Vec<Net> = nets.into_iter().map(Net::with_defaults).collect();
        assert_eq!(nets[0].can_watch, Some(true));
        assert_eq!(nets[0].can_drive, Some(false));
        assert!(nets[0]
            .why_not
            .as_deref()
            .unwrap()
            .contains("port of the top module"));
        assert_eq!(
            (nets[1].can_watch, nets[1].can_drive),
            (Some(true), Some(true))
        );
        assert_eq!(nets[1].why_not, None);
    }

    #[test]
    fn older_engines_words_of_an_array_are_neither() {
        let nets: Vec<Net> = serde_json::from_value(json!([
            {"path": "main.mem[13]", "width": 16, "kind": "internal"},
            {"path": "main.gen[0].u.count", "width": 8, "kind": "internal"},
        ]))
        .unwrap();
        let nets: Vec<Net> = nets.into_iter().map(Net::with_defaults).collect();
        assert_eq!(
            (nets[0].can_watch, nets[0].can_drive),
            (Some(false), Some(false))
        );
        assert!(nets[0]
            .why_not
            .as_deref()
            .unwrap()
            .contains("array main.mem"));
        assert_eq!(
            (nets[1].can_watch, nets[1].can_drive),
            (Some(true), Some(true))
        );
    }

    #[test]
    fn what_the_engine_says_is_kept() {
        let net: Net = serde_json::from_value(json!({
            "path": "main.rgb", "width": 3, "kind": "internal",
            "can_watch": false, "can_drive": false, "why_not": "Pin only."
        }))
        .unwrap();
        let net = net.with_defaults();
        assert_eq!((net.can_watch, net.can_drive), (Some(false), Some(false)));
        assert_eq!(net.why_not.as_deref(), Some("Pin only."));
    }
}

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

/// `list_nets`' answer: the design's nets and the board's pins.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DebugNets {
    pub nets: Vec<Net>,
    pub board_pins: Vec<BoardPin>,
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
    // Each port's pin, and the board clock's MHz, for Debug's settings.
    if let Some(file) = constraint_file {
        args["constraint_file"] = json!(file);
    }
    let result = call(engine, "list_nets", args).await?;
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
    fn list_nets_answer_parses() {
        let got: DebugNets = serde_json::from_value(json!({
            "nets": [{
                "path": "main.rgb", "width": 3, "kind": "internal",
                "can_watch": false, "can_drive": false, "why_not": "Pin only."
            }],
            "board_pins": [{"pin": "35", "on": ["clk"]}],
        }))
        .unwrap();
        let net = &got.nets[0];
        assert_eq!((net.can_watch, net.can_drive), (false, false));
        assert_eq!(net.why_not.as_deref(), Some("Pin only."));
        assert_eq!(got.board_pins[0].pin, "35");
    }

    #[test]
    fn can_watch_and_can_drive_are_required() {
        let missing = serde_json::from_value::<DebugNets>(json!({
            "nets": [{"path": "main.led", "width": 1, "kind": "output"}],
            "board_pins": [],
        }));
        assert!(missing.is_err());
        let no_pins = serde_json::from_value::<DebugNets>(json!({ "nets": [] }));
        assert!(no_pins.is_err());
    }
}

//! The project's debug file, `debug.toml`: the nets Debug watches and drives.
//!
//! A project file held in memory like the sources (`project::is_debug_file`),
//! so these work on its text. Logix Engine reads it in a debug build
//! (`build`'s `debug_file`, from the build folder's copy) and owns its
//! format (its `docs/debugger.md`, schema `logix-debug-v1.json`), and its
//! `edit_debug_file` tool reads and edits it for the IDE (Engine first: the
//! IDE never edits the TOML itself). This module turns the net picker's
//! choice into the tool's operations (`operations`: its Debugger settings,
//! `clock`, `clock_mhz` and the `uplink`'s UART or pins and baud rate; the
//! `[[watch]]`, `[[drive]]` and `[[test_point]]` entries), and the tool's
//! answer into what the picker shows (`config`). The engine keeps the
//! user's comments and other settings (triggers, counters, formats, names),
//! and writes the Debugger window's layout the same way (its `set_layout`).
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::engine::debug::Edited;
use crate::engine::DEBUG_FILE;

/// The net picker's Debugger settings (the user's request, 2026-12-04):
/// what the debugger runs on and how it reaches the computer.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// The clock: a top-level port (`clk`) or an internal net's path from
    /// the top module (`main.u_pll.clk_out`); empty when unset.
    pub clock: String,
    /// The clock's frequency in MHz: needed for an internal clock, else
    /// the board's clock pin gives it.
    pub clock_mhz: Option<f64>,
    /// The board's UART, by its resource name (`uart`); None with pins.
    pub uart: Option<String>,
    /// Instead of `uart`, the FPGA pins the debugger transmits and
    /// receives on, such as a USB serial adapter's.
    pub tx: Option<String>,
    pub rx: Option<String>,
    /// Bits per second; None is the engine's default, 115200.
    pub baud: Option<u32>,
}

/// A test point the picker shows: one net wired to FPGA pins (R20 of
/// Logix Engine's `docs/debugger.md`), its pins most significant bit first.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
pub struct TestPoint {
    pub net: String,
    pub pins: Vec<String>,
}

/// An entry naming a list of nets (`net = ["main.a", "main.b"]`, read as
/// one value), which the picker doesn't show but checks: a list with a net
/// the design no longer has can only be dropped.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq)]
pub struct NetList {
    /// `watch`, `drive` or `test_point`.
    pub section: String,
    pub nets: Vec<String>,
}

/// What the IDE needs from a project's debug file.
#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DebugConfig {
    /// Whether the project has a debug file.
    pub exists: bool,
    /// Why the file can't be read (it isn't valid TOML), or None: the
    /// picker then starts empty, and Debug writes a new file in its place.
    pub error: Option<String>,
    /// Its Debugger settings.
    #[serde(flatten)]
    pub settings: Settings,
    /// The watched nets, by path (only entries with one net).
    pub watch: Vec<String>,
    /// The driven nets, by path (only entries with one net).
    pub drive: Vec<String>,
    /// The test points (only entries with one net; no pins when the
    /// entry has none).
    pub test_points: Vec<TestPoint>,
    /// The entries naming a list of nets.
    pub net_lists: Vec<NetList>,
    /// What the file has that Logix Engine would refuse and Debug leaves
    /// out when it writes the file (an entry without a net, an unknown
    /// setting, a value of the wrong kind), each said for people.
    pub unusable: Vec<String>,
    /// Whether any net is chosen at all, including entries the picker
    /// doesn't show (a net list).
    pub has_nets: bool,
}

/// What the picker shows from `edit_debug_file`'s reading of a file
/// (`text` None: there's none).
pub fn config(exists: bool, edited: Edited) -> DebugConfig {
    let uplink = edited.uplink.unwrap_or_default();
    DebugConfig {
        exists,
        error: None,
        settings: Settings {
            clock: edited.clock.unwrap_or_default(),
            clock_mhz: edited.clock_mhz,
            uart: uplink.resource,
            tx: uplink.tx,
            rx: uplink.rx,
            baud: uplink.baud,
        },
        watch: edited.watch,
        drive: edited.drive,
        test_points: edited
            .test_points
            .into_iter()
            .map(|t| TestPoint {
                net: t.net,
                pins: t.pins,
            })
            .collect(),
        net_lists: edited
            .net_lists
            .into_iter()
            .map(|l| NetList {
                section: l.section,
                nets: l.nets,
            })
            .collect(),
        unusable: edited.removed,
        has_nets: edited.has_nets,
    }
}

/// A file that isn't TOML, too broken to edit: the picker starts empty and
/// shows `message` (the engine's), and Debug writes a new file.
pub fn broken(message: &str) -> DebugConfig {
    let why = message.trim();
    DebugConfig {
        exists: true,
        error: Some(if why.is_empty() {
            format!("{DEBUG_FILE} isn't valid TOML.")
        } else {
            why.replacen("The debug file", DEBUG_FILE, 1)
        }),
        ..DebugConfig::default()
    }
}

/// `edit_debug_file`'s operations that write the picker's choice: drop the
/// net lists the user dropped, set the Debugger settings, and set the
/// watched and driven nets and the test points (a test point without any
/// pin yet is left out: it isn't one). Settings `clock_mhz`, `baud` and
/// pins the engine would refuse as values are left out too (the picker
/// says what's wrong with them first).
pub fn operations(
    settings: &Settings,
    watch: &[String],
    drive: &[String],
    test_points: &[TestPoint],
    drop_lists: &[NetList],
) -> Vec<Value> {
    let mut ops = Vec::new();
    if !drop_lists.is_empty() {
        ops.push(json!({"op": "drop_net_lists", "net_lists": drop_lists}));
    }
    ops.push(json!({"op": "set_clock", "clock": settings.clock}));
    let mhz = settings
        .clock_mhz
        .filter(|m| m.is_finite() && *m > 0.0 && *m <= 1000.0);
    ops.push(json!({"op": "set_clock_mhz", "mhz": mhz}));
    let mut uplink = json!({"op": "set_uplink", "baud": settings.baud.filter(|b| *b > 0)});
    match (&settings.uart, given(&settings.tx), given(&settings.rx)) {
        (Some(uart), _, _) if !uart.trim().is_empty() => uplink["resource"] = json!(uart),
        (_, Some(tx), Some(rx)) if tx != rx => {
            uplink["tx"] = json!(tx);
            uplink["rx"] = json!(rx);
        }
        _ => {}
    }
    ops.push(uplink);
    ops.push(json!({"op": "set_watch", "nets": watch}));
    ops.push(json!({"op": "set_drive", "nets": drive}));
    let points: Vec<&TestPoint> = test_points
        .iter()
        .filter(|t| t.pins.iter().any(|p| !p.trim().is_empty()))
        .collect();
    ops.push(json!({"op": "set_test_points", "test_points": points}));
    ops
}

/// A pin given: trimmed, and not empty.
fn given(p: &Option<String>) -> Option<&str> {
    p.as_deref().map(str::trim).filter(|p| !p.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> Settings {
        Settings {
            clock: "clk".into(),
            clock_mhz: None,
            uart: Some("uart".into()),
            tx: None,
            rx: None,
            baud: None,
        }
    }

    #[test]
    fn the_choice_becomes_the_engines_operations() {
        let ops = operations(
            &settings(),
            &["main.led".into()],
            &["main.go".into()],
            &[TestPoint {
                net: "main.count".into(),
                pins: vec!["10".into(), "".into()],
            }],
            &[],
        );
        let names: Vec<&str> = ops.iter().map(|o| o["op"].as_str().unwrap()).collect();
        assert_eq!(
            names,
            [
                "set_clock",
                "set_clock_mhz",
                "set_uplink",
                "set_watch",
                "set_drive",
                "set_test_points"
            ]
        );
        assert_eq!(ops[1]["mhz"], Value::Null);
        assert_eq!(ops[2]["resource"], "uart");
        assert_eq!(ops[2]["baud"], Value::Null);
        assert_eq!(ops[5]["test_points"][0]["pins"], json!(["10", ""]));
    }

    #[test]
    fn user_pins_and_dropped_lists() {
        let s = Settings {
            uart: None,
            tx: Some(" 2 ".into()),
            rx: Some("3".into()),
            baud: Some(921_600),
            clock_mhz: Some(48.0),
            ..settings()
        };
        let list = NetList {
            section: "watch".into(),
            nets: vec!["main.a".into(), "main.gone".into()],
        };
        let ops = operations(&s, &[], &[], &[], std::slice::from_ref(&list));
        assert_eq!(ops[0]["op"], "drop_net_lists");
        assert_eq!(ops[0]["net_lists"][0]["nets"][1], "main.gone");
        assert_eq!(ops[2]["mhz"], 48.0);
        assert_eq!(
            (&ops[3]["tx"], &ops[3]["rx"], &ops[3]["baud"]),
            (&json!("2"), &json!("3"), &json!(921_600))
        );
        assert!(ops[3].get("resource").is_none());
    }

    #[test]
    fn values_the_engine_refuses_are_left_out() {
        let s = Settings {
            uart: None,
            tx: Some("2".into()),
            rx: Some("2".into()),
            clock_mhz: Some(0.0),
            ..settings()
        };
        let tp = TestPoint {
            net: "main.led".into(),
            pins: vec!["".into()],
        };
        let ops = operations(&s, &[], &[], &[tp], &[]);
        assert_eq!(ops[1]["mhz"], Value::Null);
        assert!(ops[2].get("tx").is_none() && ops[2].get("resource").is_none());
        assert_eq!(ops[5]["test_points"], json!([]));
    }

    #[test]
    fn the_engines_reading_is_the_pickers_config() {
        let edited: Edited = serde_json::from_value(json!({
            "text": "clock = \"clk\"\n",
            "changed": false,
            "removed": ["the unknown setting `speed`"],
            "clock": "clk",
            "uplink": {"tx": "2", "rx": "3", "baud": 9600},
            "watch": ["main.led"],
            "drive": [],
            "test_points": [{"net": "main.count", "pins": ["10", ""]}],
            "net_lists": [{"section": "watch", "nets": ["main.a", "main.b"]}],
            "panel": {},
            "has_nets": true
        }))
        .unwrap();
        let c = config(true, edited);
        assert_eq!(c.settings.clock, "clk");
        assert_eq!(c.settings.uart, None);
        assert_eq!(c.settings.tx.as_deref(), Some("2"));
        assert_eq!(c.settings.baud, Some(9600));
        assert_eq!(c.unusable, ["the unknown setting `speed`"]);
        assert_eq!(c.net_lists[0].nets, ["main.a", "main.b"]);
        assert_eq!(c.test_points[0].pins, ["10", ""]);
        assert!(c.has_nets && c.exists);
    }

    #[test]
    fn a_file_too_broken_to_edit_says_why() {
        let c = broken("The debug file isn't valid TOML, and too little of it reads to edit it: x");
        assert!(c.exists);
        assert_eq!(
            c.error.as_deref(),
            Some("debug.toml isn't valid TOML, and too little of it reads to edit it: x")
        );
    }
}

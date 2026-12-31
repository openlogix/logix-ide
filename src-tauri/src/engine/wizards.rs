//! Wizards (Project > Add Wizard Module): Logix Engine's `get_wizards` lists the
//! Wizards for the project's board, each with its parameters, and
//! `run_wizard` makes a Wizard's text from the values the user gave. The
//! engine writes no files: Logix IDE shows the text, copies it, or adds the
//! file it names to the project. The Wizards themselves are data in Logix
//! Catalog, so a new one shows up here with no change to Logix IDE.

use std::collections::BTreeMap;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::catalog::{boards_fields, BoardsFolder, Variant};
use super::client::{Engine, ToolFailure};

/// A group of Wizards, such as Clocks: a submenu of Project > Add Wizard Module.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardGroup {
    pub id: String,
    pub name: String,
    pub description: String,
}

/// One choice of a `choice` parameter.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardChoice {
    pub value: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub help: Option<String>,
}

/// One of a Wizard's parameters: a field of its dialog.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardParameter {
    pub id: String,
    pub label: String,
    /// number, net, choice, text or boolean.
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub default: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub help: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub choices: Vec<WizardChoice>,
    /// The group of fields it's in, by its name for people (such as
    /// Handshake), which the dialog shows above the group's first field.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    /// The field shows only while each choice named has one of the values
    /// listed (such as the Clock Divider's Frequency, only when dividing
    /// by a frequency); the dialog leaves a hidden field out of the run.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub shown_when: BTreeMap<String, Vec<String>>,
    /// A number's mode (fixed, optional or required: such as the FIFO's
    /// Width as a module parameter), naming the number it's for; the
    /// dialog shows it as a menu in that number's row.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mode_for: Option<String>,
    /// A number's unit by other values (such as a count in bytes when
    /// another value makes each item 8 bits): the first entry whose values
    /// all hold gives the unit, otherwise unit does.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub unit_when: Vec<WizardUnitWhen>,
    /// A number that must be a power of 2 (such as a FIFO's depth): the
    /// dialog's arrows go to the next power of 2.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub power_of_2: bool,
    /// A number's usual values (the board's clocks, a UART's baud rates),
    /// each with its label: the dialog offers them in a menu.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub suggestions: Vec<WizardSuggestion>,
    /// False for a number whose steps of 1 mean nothing (a frequency, a
    /// time): the dialog shows no arrows. Left out when true.
    #[serde(default = "yes", skip_serializing_if = "is_true")]
    pub arrows: bool,
}

fn yes() -> bool {
    true
}

fn is_true(b: &bool) -> bool {
    *b
}

/// One of a number's suggestions, as get_wizards gives it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardSuggestion {
    pub value: f64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub label: String,
}

/// One entry of a number's unit_when.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardUnitWhen {
    pub when: BTreeMap<String, Vec<Value>>,
    pub unit: String,
}

/// One Wizard for the board, available or not (with the reason).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub group: String,
    /// Goes up when a parameter is renamed or changes meaning, so a block
    /// of an older version opens with defaults for what changed.
    #[serde(default = "first_version")]
    pub version: u32,
    pub available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default)]
    pub parameters: Vec<WizardParameter>,
}

fn first_version() -> u32 {
    1
}

/// A Wizard's code in a text (Logix Engine's `find_wizard_code` fields, as
/// `edit_wizards_file` and `update_wizard_code` give them): the lines
/// between its marker lines, and the values it was made with.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardCode {
    pub wizard: String,
    pub name: String,
    pub version: u32,
    #[serde(default)]
    pub parameters: serde_json::Map<String, Value>,
    /// Its begin and end lines, counted from 1.
    pub first_line: usize,
    pub last_line: usize,
    /// The begin line's indentation, for the lines that replace it.
    pub indent: String,
    /// Whether its code was changed by hand since the Wizard wrote it.
    pub edited: bool,
    /// Why the block can't be opened (broken markers or values).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
    /// Its code without its marks and values, which the Wizards page shows.
    #[serde(default)]
    pub module_text: String,
}

/// `get_wizards`' answer.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct WizardList {
    pub groups: Vec<WizardGroup>,
    pub wizards: Vec<WizardInfo>,
}

/// One computed result, such as the frequency the PLL gives.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardResult {
    pub id: String,
    pub label: String,
    pub value: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    /// True when people should notice it, such as a frequency other than
    /// the one asked for: the Wizard dialog shows it in the warning color.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub emphasize: bool,
}

/// Other values a Wizard suggests for a parameter, such as exact
/// frequencies near one the PLL can't make: the dialog shows them after the
/// results, each a click away.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BetterValues {
    pub parameter: String,
    pub label: String,
    pub values: Vec<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
}

/// `run_wizard`'s answer: the text, and for a module its file name and how
/// to instantiate it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardOutput {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub instantiation: Option<String>,
    /// The values the instantiation gives the module's Verilog parameters:
    /// examples for those without a default, to draw its diagram.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub instantiation_parameters: BTreeMap<String, String>,
    #[serde(default)]
    pub results: Vec<WizardResult>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub better_values: Vec<BetterValues>,
    /// How the module's signals follow each other: a row per signal, for
    /// the dialog's timing table.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub timing: Vec<WizardTimingRow>,
    #[serde(default)]
    pub warnings: Vec<String>,
    /// The module name the Wizard suggests for these values, such as
    /// clock_divider_1khz; the dialog's Module name field follows it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub module_name: Option<String>,
    /// The code without its marks and values, which the dialog shows.
    #[serde(default)]
    pub module_text: String,
    /// The module's ports, for the dialog's symbol.
    #[serde(default)]
    pub ports: Vec<ModulePort>,
}

/// A signal's row in a module's timing: a value per clock cycle.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardTimingRow {
    /// The part of the module it's for, such as Send: a table of its own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
    pub signal: String,
    pub values: Vec<String>,
}

/// The Wizards for `board` (with the variant chosen, and the project's own
/// boards in `file`).
pub async fn get_wizards(
    engine: &Engine,
    board: &str,
    variant: &Variant,
    file: Option<&BoardsFolder>,
) -> Result<WizardList> {
    let (boards_file, _) = boards_fields(file);
    let answer = engine
        .call(
            "get_wizards",
            json!({
                "board": board,
                "board_variant": variant,
                "custom_boards_folder": boards_file,
            }),
            None,
        )
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer).context("Logix Engine's get_wizards answer isn't readable")
}

/// Runs the Wizard `wizard` for `board` with the values the user gave. A
/// value the engine refuses (out of range, a bad net name) comes back as
/// the engine's own message, for the dialog.
pub async fn run_wizard(
    engine: &Engine,
    wizard: &str,
    board: &str,
    variant: &Variant,
    file: Option<&BoardsFolder>,
    parameters: &BTreeMap<String, Value>,
) -> Result<WizardOutput> {
    let (boards_file, _) = boards_fields(file);
    let answer = engine
        .call(
            "run_wizard",
            json!({
                "wizard": wizard,
                "board": board,
                "board_variant": variant,
                "custom_boards_folder": boards_file,
                "parameters": parameters,
            }),
            None,
        )
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer).context("Logix Engine's run_wizard answer isn't readable")
}

/// One of a module's values, for people (the Wizards page).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModuleValue {
    pub id: String,
    pub label: String,
    pub text: String,
}

/// One port of a module, read from its code.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModulePort {
    pub name: String,
    /// input, output or inout.
    pub direction: String,
    pub width: u32,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub range: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub comment: String,
    /// The group of ports it's in, such as "SD card"; empty before the first.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub group: String,
}

/// One module of the project's Wizards file, `wizards.sv`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardModule {
    /// Its place in the file, from 0; every edit can change it.
    pub index: usize,
    /// False when it's off: in the file but not built.
    pub on: bool,
    pub module_name: String,
    pub code: WizardCode,
    /// The Wizard's group, such as clocks; empty when unknown.
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub values: Vec<ModuleValue>,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub ports: Vec<ModulePort>,
}

/// The Wizards file after an edit (Logix Engine's `edit_wizards_file`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardsFile {
    /// The file's new text.
    pub text: String,
    pub modules: Vec<WizardModule>,
    /// Modules turned off because another of their name was turned on.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub turned_off: Vec<usize>,
}

/// Lists or edits the modules of a Wizards file's text (Logix Engine's
/// `edit_wizards_file`): `list`, `add` (`block`), `replace` (`index`,
/// `block`), `set_on` (`index`, `on`), `duplicate` or `delete` (`index`).
/// The engine writes nothing: the caller puts the text in the file.
pub async fn edit_wizards_file(
    engine: &Engine,
    text: &str,
    operation: &str,
    index: Option<usize>,
    on: Option<bool>,
    block: Option<&str>,
) -> Result<WizardsFile> {
    let mut args = json!({ "text": text, "operation": operation });
    if let Some(index) = index {
        args["index"] = json!(index);
    }
    if let Some(on) = on {
        args["on"] = json!(on);
    }
    if let Some(block) = block {
        args["block"] = json!(block);
    }
    let answer = engine
        .call("edit_wizards_file", args, None)
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer).context("Logix Engine's edit_wizards_file answer isn't readable")
}

/// One block of a file's text, made again with the Wizard the catalog has
/// now (Logix Engine's `update_wizard_code`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BlockUpdate {
    /// Its place among the text's blocks, from 0.
    pub index: usize,
    pub code: WizardCode,
    /// The Wizard's version now, when the catalog has it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_version: Option<u32>,
    /// The values it's made again with, for the current version.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parameters: Option<serde_json::Map<String, Value>>,
    /// True when the Wizard now makes other code from its values.
    #[serde(default)]
    pub outdated: bool,
    /// True when it was made again in the answer's text.
    #[serde(default)]
    pub updated: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub warnings: Vec<String>,
    /// Why it can't be made again, for people.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
}

/// `update_wizard_code`'s answer: the text, with the chosen blocks made
/// again, and every block's state.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardCodeUpdate {
    pub text: String,
    pub blocks: Vec<BlockUpdate>,
}

/// Tells which Wizard blocks of `text` the catalog's Wizards now make
/// differently for the board, and makes the blocks in `update` (indexes)
/// again (Logix Engine's `update_wizard_code`). The engine writes nothing.
pub async fn update_wizard_code(
    engine: &Engine,
    text: &str,
    board: &str,
    variant: &Variant,
    file: Option<&BoardsFolder>,
    update: &[usize],
) -> Result<WizardCodeUpdate> {
    let (boards_file, _) = boards_fields(file);
    let answer = engine
        .call(
            "update_wizard_code",
            json!({
                "text": text,
                "board": board,
                "board_variant": variant,
                "custom_boards_folder": boards_file,
                "update": update,
            }),
            None,
        )
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer)
        .context("Logix Engine's update_wizard_code answer isn't readable")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_engines_answers() {
        let list: WizardList = serde_json::from_value(json!({
            "groups": [{"id": "clocks", "name": "Clocks", "description": "Clocks."}],
            "wizards": [{
                "id": "pll", "name": "PLL Wizard", "description": "A PLL.",
                "group": "clocks", "available": false,
                "reason": "The iCE40 LP384 has no PLL.",
                "parameters": [{"id": "simulation", "label": "Simulation",
                    "type": "choice", "default": "bypass",
                    "choices": [{"value": "bypass", "label": "Bypass"}]},
                    {"id": "divisor", "label": "Number", "type": "number",
                    "default": 1000, "shown_when": {"divide_by": ["number"]},
                    "unit": "words", "power_of_2": true, "arrows": false,
                    "suggestions": [{"value": 12.0, "label": "clk"}, {"value": 25.0}],
                    "unit_when": [{"when": {"width": [8]}, "unit": "bytes"}]},
                   {"id": "width_mode", "label": "Width as", "type": "choice",
                    "default": "hard_coded", "mode_for": "width", "group": "Size",
                    "choices": [{"value": "hard_coded", "label": "Hard-coded"}]}]
            }]
        }))
        .unwrap();
        assert_eq!(list.wizards[0].parameters[0].kind, "choice");
        // The dialog hides a field by its shown_when, so it must reach the UI.
        let to_ui = serde_json::to_value(&list).unwrap();
        assert_eq!(
            to_ui["wizards"][0]["parameters"][1]["shown_when"],
            json!({"divide_by": ["number"]})
        );
        assert!(to_ui["wizards"][0]["parameters"][0]
            .get("shown_when")
            .is_none());
        // And a number's mode by its mode_for, to draw it in the number's row.
        assert_eq!(to_ui["wizards"][0]["parameters"][2]["mode_for"], "width");
        assert!(to_ui["wizards"][0]["parameters"][0]
            .get("mode_for")
            .is_none());
        // And a field's group, for its heading.
        assert_eq!(to_ui["wizards"][0]["parameters"][2]["group"], "Size");
        assert!(to_ui["wizards"][0]["parameters"][0].get("group").is_none());
        // And a number's unit by other values.
        assert_eq!(
            to_ui["wizards"][0]["parameters"][1]["unit_when"],
            json!([{"when": {"width": [8]}, "unit": "bytes"}])
        );
        assert!(to_ui["wizards"][0]["parameters"][0]
            .get("unit_when")
            .is_none());
        // And a number that must be a power of 2, for the dialog's arrows.
        assert_eq!(to_ui["wizards"][0]["parameters"][1]["power_of_2"], true);
        assert!(to_ui["wizards"][0]["parameters"][0]
            .get("power_of_2")
            .is_none());
        // And a number's suggestions and arrows, for its menu (every field
        // the engine gives must reach the UI: the e2e tests' fake backend
        // skips this code, found 2026-12-18).
        assert_eq!(
            to_ui["wizards"][0]["parameters"][1]["suggestions"],
            json!([{"value": 12.0, "label": "clk"}, {"value": 25.0}])
        );
        assert_eq!(to_ui["wizards"][0]["parameters"][1]["arrows"], false);
        assert!(to_ui["wizards"][0]["parameters"][0].get("arrows").is_none());
        assert!(to_ui["wizards"][0]["parameters"][0]
            .get("suggestions")
            .is_none());
        assert_eq!(
            list.wizards[0].reason.as_deref(),
            Some("The iCE40 LP384 has no PLL.")
        );
        let out: WizardOutput = serde_json::from_value(json!({
            "text": "module pll;\nendmodule\n", "file": "pll.v",
            "results": [
                {"id": "output_mhz", "label": "You get", "value": 48.5, "unit": "MHz", "emphasize": true},
                {"id": "vco_mhz", "label": "VCO", "value": 776.0, "unit": "MHz"}
            ],
            "timing": [
                {"signal": "a, b", "values": ["#1", ""]},
                {"group": "Send", "signal": "tx", "values": ["1"]}
            ],
            "better_values": [
                {"parameter": "output_mhz", "label": "Exact nearby", "values": [48, 49.5], "unit": "MHz"}
            ],
            "module_name": "pll_48mhz", "module_text": "module pll;\nendmodule",
            "ports": [{"name": "d", "direction": "inout", "width": 4, "range": "[3:0]", "group": "SD card"}]
        }))
        .unwrap();
        assert_eq!(out.file.as_deref(), Some("pll.v"));
        // The dialog shows an emphasized result in the warning color, so the
        // flag must reach the UI.
        assert!(out.results[0].emphasize && !out.results[1].emphasize);
        let to_ui = serde_json::to_value(&out).unwrap();
        assert_eq!(to_ui["results"][0]["emphasize"], true);
        assert_eq!(
            to_ui["timing"],
            json!([
                {"signal": "a, b", "values": ["#1", ""]},
                {"group": "Send", "signal": "tx", "values": ["1"]}
            ])
        );
        assert_eq!(
            to_ui["better_values"],
            json!([{"parameter": "output_mhz", "label": "Exact nearby", "values": [48, 49.5], "unit": "MHz"}])
        );
        assert!(out.warnings.is_empty());
        // The dialog's Module name follows the suggested name, and it shows
        // the code without its marks.
        assert_eq!(to_ui["module_name"], "pll_48mhz");
        assert_eq!(to_ui["module_text"], "module pll;\nendmodule");
        // The symbol draws the ports in their groups.
        assert_eq!(to_ui["ports"][0]["group"], "SD card");
        // An engine without versions: the first.
        assert_eq!(list.wizards[0].version, 1);
        let code: WizardCode = serde_json::from_value(json!({
            "wizard": "pll", "name": "PLL Wizard", "version": 1,
            "parameters": {"input_mhz": 12, "output_mhz": 48},
            "first_line": 3, "last_line": 30, "indent": "  ", "edited": true,
            "module_text": "module pll;\nendmodule"
        }))
        .unwrap();
        assert_eq!(code.parameters["output_mhz"], 48);
        assert_eq!(code.module_text, "module pll;\nendmodule");
        assert!(code.edited && code.problem.is_none());
        let file: WizardsFile = serde_json::from_value(json!({
            "text": "// wizards\n",
            "modules": [{
                "index": 0, "on": false, "module_name": "pll",
                "code": {"wizard": "pll", "name": "PLL", "version": 1,
                    "parameters": {"output_mhz": 48},
                    "first_line": 4, "last_line": 30, "indent": "", "edited": false},
                "group": "clocks",
                "values": [{"id": "output_mhz", "label": "Output frequency", "text": "48 MHz"}],
                "summary": "Output frequency: 48 MHz",
                "ports": [{"name": "clock_in", "direction": "input", "width": 1},
                          {"name": "count", "direction": "output", "width": 8, "range": "[7:0]"}]
            }],
            "turned_off": [0]
        }))
        .unwrap();
        assert!(!file.modules[0].on);
        assert_eq!(file.modules[0].ports[1].range, "[7:0]");
        assert_eq!(file.turned_off, vec![0]);
    }
}

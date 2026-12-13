//! Wizards (Tools > Wizards): Logix Engine's `get_wizards` lists the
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

/// A group of Wizards, such as Clocks: a submenu of Tools > Wizards.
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
}

/// One Wizard for the board, available or not (with the reason).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WizardInfo {
    pub id: String,
    pub name: String,
    pub description: String,
    pub group: String,
    pub available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default)]
    pub parameters: Vec<WizardParameter>,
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
    #[serde(default)]
    pub results: Vec<WizardResult>,
    #[serde(default)]
    pub warnings: Vec<String>,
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
                    "choices": [{"value": "bypass", "label": "Bypass"}]}]
            }]
        }))
        .unwrap();
        assert_eq!(list.wizards[0].parameters[0].kind, "choice");
        assert_eq!(
            list.wizards[0].reason.as_deref(),
            Some("The iCE40 LP384 has no PLL.")
        );
        let out: WizardOutput = serde_json::from_value(json!({
            "text": "module pll;\nendmodule\n", "file": "pll.v",
            "results": [{"id": "output_mhz", "label": "You get", "value": 48.0, "unit": "MHz"}]
        }))
        .unwrap();
        assert_eq!(out.file.as_deref(), Some("pll.v"));
        assert!(out.warnings.is_empty());
    }
}

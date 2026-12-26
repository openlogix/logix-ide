//! Rename (Edit > Rename): Logix Engine's `find_name_uses` finds every use
//! of the name at a place in the project's files, and checks the new name.
//! It changes nothing: the UI replaces the name in the project in memory.

use std::path::Path;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::client::{Engine, ToolFailure};
use super::{DEBUG_FILE, TOP_MODULE};
use crate::build_dir;
use crate::project::{self, ProjectFile};

/// The project's Wizards file (the UI's `WIZARDS_FILE`).
const WIZARDS_FILE: &str = "wizards.sv";

/// One use of the name. The line and column start at 1, the column in
/// characters.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NameUse {
    pub file: String,
    pub line: u32,
    pub column: u32,
}

/// A name and every place it's used.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NameUses {
    pub name: String,
    /// The module it's in; none for a module's own name.
    #[serde(default)]
    pub module: Option<String>,
    pub uses: Vec<NameUse>,
    /// How many comments mention it: a rename leaves them.
    pub comments: u32,
    /// Why the new name can't be used, for people.
    #[serde(default)]
    pub problem: Option<String>,
}

/// The request for the project's files, written in `folder`.
fn arguments(
    folder: &Path,
    files: &[ProjectFile],
    at: &NameUse,
    new_name: Option<&str>,
    pin_extension: Option<&str>,
) -> serde_json::Value {
    let named = |wanted: &dyn Fn(&str) -> bool| -> Vec<&str> {
        let names = files.iter().map(|f| f.name.as_str());
        names.filter(|n| wanted(n)).collect()
    };
    let mut args = json!({
        "source_folder": folder.to_string_lossy(),
        "source_files": named(&project::is_hdl_source),
        "file": at.file,
        "line": at.line,
        "column": at.column,
        "top_module": TOP_MODULE,
        "view_files": named(&project::is_layout),
    });
    if let Some(name) = new_name {
        args["new_name"] = json!(name);
    }
    if let Some(pins) = build_dir::constraint_file(files, pin_extension) {
        args["constraint_file"] = json!(pins);
    }
    for (field, name) in [("debug_file", DEBUG_FILE), ("wizards_file", WIZARDS_FILE)] {
        if files.iter().any(|f| f.name == name) {
            args[field] = json!(name);
        }
    }
    args
}

/// Every use of the name at `at` in the project's files, written in `folder`.
/// A name that can't be renamed is a `ToolFailure` with the reason.
pub async fn find_name_uses(
    engine: &Engine,
    folder: &Path,
    files: &[ProjectFile],
    at: &NameUse,
    new_name: Option<&str>,
    pin_extension: Option<&str>,
) -> Result<NameUses> {
    let args = arguments(folder, files, at, new_name, pin_extension);
    let answer = engine
        .call("find_name_uses", args, None)
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer).context("Logix Engine's find_name_uses answer isn't readable")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sends_each_file_as_what_it_is() {
        let files: Vec<ProjectFile> = [
            "main.v",
            "main_tb.v",
            "wizards.sv",
            "old.lpf",
            "pinout.pcf",
            "debug.toml",
            "main_tb.view",
        ]
        .iter()
        .map(|n| ProjectFile {
            name: n.to_string(),
            text: String::new(),
        })
        .collect();
        let at = NameUse {
            file: "main.v".into(),
            line: 2,
            column: 3,
        };
        assert_eq!(
            arguments(Path::new("/p"), &files, &at, Some("clock"), Some("pcf")),
            json!({
                "source_folder": "/p",
                "source_files": ["main.v", "main_tb.v", "wizards.sv"],
                "file": "main.v", "line": 2, "column": 3,
                "new_name": "clock",
                "top_module": "main",
                "constraint_file": "pinout.pcf",
                "debug_file": "debug.toml",
                "wizards_file": "wizards.sv",
                "view_files": ["main_tb.view"],
            })
        );
        // Without them, they're left out.
        let args = arguments(Path::new("/p"), &files[..1], &at, None, None);
        for field in ["new_name", "constraint_file", "debug_file", "wizards_file"] {
            assert!(args.get(field).is_none(), "{field}");
        }
    }
}

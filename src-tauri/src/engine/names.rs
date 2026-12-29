//! Rename (Edit > Rename): Logix Engine's `find_name_uses` finds every use
//! of the name at a place in the project's files, and checks the new name.
//! It changes nothing: the UI replaces the name in the project in memory.
//! Go to Definition too: its `find_definition` finds where a name is declared.

use std::path::Path;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::client::{Engine, ToolFailure};
use super::{DEBUG_FILE, TOP_MODULE};
use crate::build_dir;
use crate::project::{self, ProjectFile};

/// The project's Wizards file (the UI's `WIZARDS_FILE`).
pub const WIZARDS_FILE: &str = "wizards.sv";

/// One use of the name. The line and column start at 1, the column in
/// characters.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NameUse {
    pub file: String,
    pub line: u32,
    pub column: u32,
}

/// Where a name is declared, with the declaration's text and comment, which
/// the editor shows over the name.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Definition {
    #[serde(flatten)]
    pub at: NameUse,
    #[serde(default)]
    pub declaration: Option<String>,
    #[serde(default)]
    pub comment: Option<String>,
}

/// Which name is meant: the one at a place, or a port of `main` by its name
/// (the pin file's form shows ports, not places).
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(untagged)]
pub enum NameAt {
    Place(NameUse),
    Port { port: String },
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
    /// With a new name: the request's clocks after the rename, in its order.
    #[serde(default)]
    pub nets: Vec<String>,
}

/// The request for the project's files, written in `folder`.
fn arguments(
    folder: &Path,
    files: &[ProjectFile],
    at: &NameAt,
    new_name: Option<&str>,
    clocks: &[String],
    pin_extension: Option<&str>,
) -> serde_json::Value {
    let names = files.iter().map(|f| f.name.as_str());
    let views: Vec<&str> = names.filter(|n| project::is_layout(n)).collect();
    let mut args = json!({
        "source_folder": folder.to_string_lossy(),
        "source_files": hdl_files(files),
        "top_module": TOP_MODULE,
        "view_files": views,
    });
    match at {
        NameAt::Place(at) => {
            args["file"] = json!(at.file);
            args["line"] = json!(at.line);
            args["column"] = json!(at.column);
        }
        NameAt::Port { port } => args["port"] = json!(port),
    }
    if let Some(name) = new_name {
        args["new_name"] = json!(name);
        if !clocks.is_empty() {
            args["nets"] = json!(clocks);
        }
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

/// Every use of the name `at` means in the project's files, written in `folder`.
/// A name that can't be renamed is a `ToolFailure` with the reason.
pub async fn find_name_uses(
    engine: &Engine,
    folder: &Path,
    files: &[ProjectFile],
    at: &NameAt,
    new_name: Option<&str>,
    clocks: &[String],
    pin_extension: Option<&str>,
) -> Result<NameUses> {
    let args = arguments(folder, files, at, new_name, clocks, pin_extension);
    let answer = engine
        .call("find_name_uses", args, None)
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer).context("Logix Engine's find_name_uses answer isn't readable")
}

/// Where the name at `at` is declared, in the project's files, written in
/// `folder`. A name with no definition in them is a `ToolFailure` with the
/// reason.
pub async fn find_definition(
    engine: &Engine,
    folder: &Path,
    files: &[ProjectFile],
    at: &NameUse,
) -> Result<Definition> {
    let args = json!({
        "source_folder": folder.to_string_lossy(),
        "source_files": hdl_files(files),
        "file": at.file,
        "line": at.line,
        "column": at.column,
    });
    let answer = engine
        .call("find_definition", args, None)
        .await?
        .map_err(|e| anyhow::Error::new(ToolFailure::from_value(&e)))?;
    serde_json::from_value(answer).context("Logix Engine's find_definition answer isn't readable")
}

/// The names of the project's Verilog and SystemVerilog files.
fn hdl_files(files: &[ProjectFile]) -> Vec<&str> {
    let names = files.iter().map(|f| f.name.as_str());
    names.filter(|n| project::is_hdl_source(n)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Go to Definition against a real engine, in unfinished code (no board
    /// needed):
    /// `LOGIX_DEV_ENGINE_FOLDER=<folder with logix-engine> cargo test real_engine_definition -- --ignored`
    #[tokio::test]
    #[ignore]
    async fn real_engine_definition() {
        let tmp = tempfile::tempdir().unwrap();
        let engine = Engine::start(
            &crate::engine::test_engine_exe(),
            &tmp.path().join("engine"),
        )
        .await
        .unwrap();
        let files: Vec<ProjectFile> = [
            ("main.v", "module main(input clk);\n  wire tick = clk;\n  assign = ;\n  blink b(.clk(tick));\nendmodule\n"),
            ("blink.v", "module blink(input clk);\nendmodule\n"),
            ("pinout.pcf", "set_io clk 35\n"),
        ]
        .iter()
        .map(|(name, text)| ProjectFile {
            name: name.to_string(),
            text: text.to_string(),
        })
        .collect();
        let dir = build_dir::prepare_texts(&tmp.path().join("design (1)"), &files).unwrap();
        let place = |file: &str, line, column| NameUse {
            file: file.into(),
            line,
            column,
        };
        for (column, declared, declaration) in [
            (16, place("main.v", 2, 8), "wire tick = clk"),
            (3, place("blink.v", 1, 8), "module blink(input clk)"),
            (12, place("blink.v", 1, 20), "input clk"),
        ] {
            let at = place("main.v", 4, column);
            let found = find_definition(&engine, &dir, &files, &at).await;
            let found = found.unwrap();
            assert_eq!(found.at, declared);
            assert_eq!(found.declaration.as_deref(), Some(declaration));
        }
        let none = find_definition(&engine, &dir, &files, &place("main.v", 5, 1)).await;
        let why = none.unwrap_err().to_string();
        assert!(why.contains("a word of the Verilog language"), "{why}");
    }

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
        let at = NameAt::Place(NameUse {
            file: "main.v".into(),
            line: 2,
            column: 3,
        });
        assert_eq!(
            arguments(
                Path::new("/p"),
                &files,
                &at,
                Some("clock"),
                &["clk".into()],
                Some("pcf")
            ),
            json!({
                "source_folder": "/p",
                "source_files": ["main.v", "main_tb.v", "wizards.sv"],
                "file": "main.v", "line": 2, "column": 3,
                "new_name": "clock",
                "nets": ["clk"],
                "top_module": "main",
                "constraint_file": "pinout.pcf",
                "debug_file": "debug.toml",
                "wizards_file": "wizards.sv",
                "view_files": ["main_tb.view"],
            })
        );
        // Without them, they're left out.
        let args = arguments(Path::new("/p"), &files[..1], &at, None, &[], None);
        for field in ["new_name", "constraint_file", "debug_file", "wizards_file"] {
            assert!(args.get(field).is_none(), "{field}");
        }
        // A port by its name, as the UI sends it.
        let at: NameAt = serde_json::from_value(json!({"port": "led"})).unwrap();
        let args = arguments(Path::new("/p"), &files[..1], &at, None, &[], None);
        assert_eq!(args["port"], "led");
        for field in ["file", "line", "column"] {
            assert!(args.get(field).is_none(), "{field}");
        }
    }
}

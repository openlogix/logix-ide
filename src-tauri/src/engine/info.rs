//! What `get_engine_info` tells the IDE beyond versions: how to run
//! Verible's language server (`language_server`: its command, arguments
//! and environment, so the IDE runs it exactly as the engine says), and
//! which files are Verilog sources and includes (`hdl_extensions`).

use std::collections::BTreeMap;
use std::path::PathBuf;

use anyhow::{Context, Result};
use serde::Deserialize;
use serde_json::{json, Value};

use super::client::{tool_error, Engine};

/// A program the IDE runs itself, as the engine gives it: the program's
/// absolute path, its arguments in order, and environment variables to set
/// on top of the IDE's own.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ServerCommand {
    pub command: PathBuf,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

/// The engine's `get_engine_info` answer.
pub async fn engine_info(engine: &Engine) -> Result<Value> {
    engine
        .call("get_engine_info", json!({}), None)
        .await?
        .map_err(|e| tool_error("get_engine_info", &e))
}

/// Verible's language server, as the engine runs it: `get_engine_info`'s
/// `language_server` (there once the FPGA tools are downloaded). Read
/// afresh each time the server starts, since `check_updates` may have
/// switched logix-core, which holds it, to another release.
pub async fn language_server(engine: &Engine) -> Result<ServerCommand> {
    parse_language_server(&engine_info(engine).await?)
}

pub(crate) fn parse_language_server(info: &Value) -> Result<ServerCommand> {
    let server = info
        .get("language_server")
        .filter(|s| s.is_object())
        .context("Logix Engine's language server isn't downloaded yet")?;
    serde_json::from_value(server.clone()).context("Logix Engine's language_server isn't readable")
}

/// The extensions of Verilog sources and includes, without the dot, from
/// a `get_engine_info` answer (`hdl_extensions`): (source, include).
/// Logix IDE reads them from the answer it gets when the engine starts
/// (`setup::start`).
pub fn hdl_extensions(info: &Value) -> Result<(Vec<String>, Vec<String>)> {
    let list = |key: &str| -> Result<Vec<String>> {
        info["hdl_extensions"][key]
            .as_array()
            .with_context(|| format!("get_engine_info has no hdl_extensions.{key}"))?
            .iter()
            .map(|e| {
                e.as_str()
                    .map(String::from)
                    .with_context(|| format!("get_engine_info's hdl_extensions.{key} isn't text"))
            })
            .collect()
    };
    Ok((list("source")?, list("include")?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_language_server() {
        let info = json!({"language_server": {
            "command": "/Users/you/.logix/ide/engine-data/packages/logix-core/2026-11-10/verible/bin/verible-verilog-ls",
            "args": ["--ruleset=none", "--lsp_enable_hover=true"],
            "env": {}
        }});
        let server = parse_language_server(&info).unwrap();
        assert!(server.command.ends_with("verible-verilog-ls"));
        assert_eq!(server.args, ["--ruleset=none", "--lsp_enable_hover=true"]);
        assert!(server.env.is_empty());
        // Before logix-core is downloaded, the engine has none.
        assert!(parse_language_server(&json!({"packages": []})).is_err());
    }

    #[test]
    fn reads_the_hdl_extensions() {
        let info = json!({"hdl_extensions": {"source": ["v", "sv"], "include": ["vh", "svh"]}});
        let (source, include) = hdl_extensions(&info).unwrap();
        assert_eq!(source, ["v", "sv"]);
        assert_eq!(include, ["vh", "svh"]);
        assert!(hdl_extensions(&json!({})).is_err());
    }
}

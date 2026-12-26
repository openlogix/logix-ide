//! The pin file's form (the UI's `PinForm.svelte`): Logix Engine names the
//! board's pins (`get_board_pins`), lists the design's ports (`list_ports`)
//! and reads and edits the pin file's text (`edit_constraint_file`). The
//! answers go to the UI as they are: its types (`BoardPins`, `DesignPort`
//! and `PinFile` in `backend.ts`) say what's in them.

use anyhow::Result;
use serde_json::{json, Value};

use super::catalog::{boards_fields, BoardsFolder};
use super::client::{Engine, ToolFailure};
use super::debug::Design;
use super::Variant;

async fn call(engine: &Engine, tool: &str, args: Value) -> Result<Value> {
    engine
        .call(tool, args, None)
        .await?
        .map_err(|e| anyhow::Error::from(ToolFailure::from_value(&e)))
}

/// The board, as each of the tools takes it.
fn board_args(board: &str, variant: &Variant, custom_boards: Option<&BoardsFolder>) -> Value {
    json!({
        "board": board,
        "board_variant": variant,
        "custom_boards_folder": boards_fields(custom_boards).0,
    })
}

/// The board's pins, named and grouped, and its pin file's settings.
pub async fn board_pins(
    engine: &Engine,
    board: &str,
    variant: &Variant,
    custom_boards: Option<&BoardsFolder>,
) -> Result<Value> {
    call(
        engine,
        "get_board_pins",
        board_args(board, variant, custom_boards),
    )
    .await
}

/// The ports of the design's top module.
pub async fn list_ports(engine: &Engine, design: &Design<'_>) -> Result<Value> {
    let mut args = design.args();
    // The pin file has no part in it, and the tool doesn't take one.
    if let Some(fields) = args.as_object_mut() {
        fields.remove("constraint_file");
    }
    let mut out = call(engine, "list_ports", args).await?;
    Ok(out["ports"].take())
}

/// The pin file's text with `operations` applied (none: only read), and
/// what it says, checked against the design's `ports` when they're known.
pub async fn edit_pin_file(
    engine: &Engine,
    board: &str,
    variant: &Variant,
    custom_boards: Option<&BoardsFolder>,
    text: &str,
    ports: Option<&Value>,
    operations: &Value,
) -> Result<Value> {
    let mut args = board_args(board, variant, custom_boards);
    args["text"] = json!(text);
    args["operations"] = operations.clone();
    if let Some(ports) = ports {
        args["ports"] = ports.clone();
    }
    call(engine, "edit_constraint_file", args).await
}

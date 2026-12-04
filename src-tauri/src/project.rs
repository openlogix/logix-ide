//! The Logix IDE project model, independent of Tauri.
//!
//! A project is a folder (any name) containing:
//! - `main.v` (or `main.sv` for SystemVerilog): the main file, whose top
//!   module is `main`;
//! - optionally more source files (Verilog, pin constraints, testbenches),
//!   which the IDE shows as tabs;
//! - optionally anything else (subfolders, docs, images), kept as is;
//! - `logix-ide.toml`: the project's settings, such as its board and the
//!   board's variant (TOML, so it can hold comments; Logix IDE keeps them when
//!   it updates a value);
//! - optionally `boards/`: the project's own boards, a file per board named
//!   by its ID (`boards/my-board.json`), in Logix Catalog's format, edited
//!   outside Logix IDE (no tabs); Logix IDE passes the folder's path to the engine,
//!   which reads it and reports its problems at file, line and column.
//!
//! The UI holds the files in memory. Creating, renaming and deleting files
//! take effect on save, like text edits.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

/// The main file of new projects.
pub const MAIN_FILE: &str = "main.v";
/// Accepted main file names, in order of preference.
pub const MAIN_FILES: &[&str] = &["main.v", "main.sv"];
pub const SETTINGS_FILE: &str = "logix-ide.toml";
/// The project's own boards: a folder of board files in Logix Catalog's
/// format, one board each, named by board ID (`boards/my-board.json`),
/// edited outside Logix IDE. Logix Engine reads it as `custom_boards_folder`.
pub const CUSTOM_BOARDS_FOLDER: &str = "boards";

/// The custom boards folder of the project in `folder` (or of the example a
/// new project starts from), when there is one: the path Logix IDE passes to
/// the engine as `custom_boards_folder`.
pub fn custom_boards_folder(folder: &Path) -> Option<PathBuf> {
    let dir = folder.join(CUSTOM_BOARDS_FOLDER);
    dir.is_dir().then_some(dir)
}

/// A value that changes whenever a board file in the custom boards folder
/// of `folder` is added, changed or removed on disk (each `.json` file's
/// name, size and modification time), polled by the UI to notice edits made
/// outside Logix IDE. None without the folder.
pub fn custom_boards_stamp(folder: &Path) -> Option<String> {
    let dir = custom_boards_folder(folder)?;
    let mut parts: Vec<String> = std::fs::read_dir(&dir)
        .ok()?
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().ends_with(".json"))
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            Some(format!(
                "{}:{}:{modified}",
                e.file_name().to_string_lossy(),
                meta.len()
            ))
        })
        .collect();
    parts.sort();
    Some(parts.join("|"))
}

/// The address of Logix Catalog's board schema, which a project's board
/// files name in `$schema`.
pub const BOARD_SCHEMA: &str = "https://www.openlogix.org/schemas/logix-board-v1.json";

/// What `save_board_file` did.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BoardFileSaved {
    Written,
    /// Nothing was left to say (a board built on another, with no
    /// changes), so the file was deleted, or never written.
    Deleted,
}

/// Writes the project's board file `boards/<id>.json` (Board Setup): the
/// text `board_file_text` gives, or, when it says nothing, deletes the file.
/// Without Logix Engine's check (`commands::save_board_file` has it), so for
/// tests.
#[cfg(test)]
pub fn save_board_file(
    folder: &Path,
    id: &str,
    from: Option<&str>,
    fields: &serde_json::Map<String, serde_json::Value>,
    new_board: bool,
) -> Result<BoardFileSaved> {
    let text = board_file_text(folder, id, from, None, fields, new_board)?;
    write_board_file(folder, id, text.as_deref(), new_board)
}

/// The text of the project's board file `boards/<id>.json`, or None when
/// there's none: Board Setup reads it itself when Logix Engine found
/// problems in the boards folder (it then gives no boards from it).
pub fn read_board_file(folder: &Path, id: &str) -> Result<Option<String>> {
    if id.is_empty() || id.contains(['/', '\\', '.']) {
        bail!("{id} isn't a board ID.");
    }
    let path = folder.join(CUSTOM_BOARDS_FOLDER).join(format!("{id}.json"));
    match std::fs::read_to_string(&path) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e).with_context(|| format!("Couldn't read {}", path.display())),
    }
}

/// The text of the project's board file `boards/<id>.json` after Board
/// Setup's changes, from the file of board `from` (`id` when None; Save as
/// New Board starts from the board being set up) when it exists: `fields`
/// replaces its top-level fields, a `null` removing one, and every other
/// field it has stays as it is, in its order. `start`, when given, is the
/// file to start from in place of `from`'s: Save as New Board starts from
/// the board's complete file as Logix Engine merges it (`get_board_file`),
/// so the new board stands alone, without `base`. A new file starts with
/// `$schema`. With `new_board`, the file mustn't exist yet. None when a
/// board built on another (`base`) is left with nothing but `$schema`,
/// `base` and no resources: it says nothing, so its file goes.
pub fn board_file_text(
    folder: &Path,
    id: &str,
    from: Option<&str>,
    start: Option<serde_json::Map<String, serde_json::Value>>,
    fields: &serde_json::Map<String, serde_json::Value>,
    new_board: bool,
) -> Result<Option<String>> {
    use serde_json::Value;
    let valid = |s: &str| {
        !s.is_empty()
            && !s.starts_with('-')
            && s.chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    };
    if !valid(id) {
        bail!("A board ID uses lowercase letters, digits and dashes, such as my-board.");
    }
    let dir = folder.join(CUSTOM_BOARDS_FOLDER);
    let path = dir.join(format!("{id}.json"));
    if new_board && path.exists() {
        bail!("This project already has a board {id} ({CUSTOM_BOARDS_FOLDER}/{id}.json).");
    }
    let source = dir.join(format!("{}.json", from.unwrap_or(id)));
    let mut doc = match start {
        Some(doc) => doc,
        None => match std::fs::read_to_string(&source) {
            Ok(text) => match serde_json::from_str::<Value>(&text) {
                Ok(Value::Object(o)) => o,
                _ => bail!(
                    "{} isn't a JSON object Logix IDE can change. Fix it in an editor first.",
                    source.display()
                ),
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => serde_json::Map::new(),
            Err(e) => return Err(e).with_context(|| format!("Couldn't read {}", source.display())),
        },
    };
    if !doc.contains_key("$schema") {
        let mut with = serde_json::Map::new();
        with.insert("$schema".into(), Value::from(BOARD_SCHEMA));
        with.extend(doc);
        doc = with;
    }
    for (k, v) in fields {
        if v.is_null() {
            doc.remove(k);
        } else {
            doc.insert(k.clone(), v.clone());
        }
    }
    let says_nothing = doc.contains_key("base")
        && doc.iter().all(|(k, v)| match k.as_str() {
            "$schema" | "base" => true,
            "resources" => v.as_object().is_some_and(|r| r.is_empty()),
            _ => false,
        });
    if says_nothing {
        return Ok(None);
    }
    let mut text = serde_json::to_string_pretty(&Value::Object(doc))?;
    text.push('\n');
    Ok(Some(text))
}

/// Writes `text` as the project's board file `boards/<id>.json`, or with
/// None deletes it (a new board's is then never written).
pub fn write_board_file(
    folder: &Path,
    id: &str,
    text: Option<&str>,
    new_board: bool,
) -> Result<BoardFileSaved> {
    let dir = folder.join(CUSTOM_BOARDS_FOLDER);
    let path = dir.join(format!("{id}.json"));
    let Some(text) = text else {
        if !new_board && path.exists() {
            std::fs::remove_file(&path)
                .with_context(|| format!("Couldn't delete {}", path.display()))?;
        }
        return Ok(BoardFileSaved::Deleted);
    };
    std::fs::create_dir_all(&dir).with_context(|| format!("Couldn't create {}", dir.display()))?;
    std::fs::write(&path, text).with_context(|| format!("Couldn't write {}", path.display()))?;
    Ok(BoardFileSaved::Written)
}

/// The resource line `line` (1-based) of a board file's text is in, as
/// `board_file_text` writes it (pretty printed, two spaces a level): the
/// name of the `resources` entry around it. None outside `resources`.
pub fn resource_at_line(text: &str, line: u32) -> Option<String> {
    let lines: Vec<&str> = text.lines().collect();
    let upto = lines.get(..usize::try_from(line).ok()?)?;
    let key_at = |l: &str, depth: usize| {
        let rest = l.strip_prefix(&" ".repeat(depth * 2))?.strip_prefix('"')?;
        Some(rest.split('"').next()?.to_string())
    };
    let mut name = None;
    for l in upto.iter().rev() {
        if name.is_none() {
            name = key_at(l, 2);
        }
        if let Some(top) = key_at(l, 1) {
            return if top == "resources" { name } else { None };
        }
    }
    None
}

/// Prepares `scratch` for Logix Engine to check board file `<id>.json`
/// before Board Setup writes it: a copy of the project's boards folder (in
/// `folder`) with `text` in place of that file, so the engine reads it as it
/// will be, with the project's other boards around it.
pub fn board_check_folder(folder: &Path, scratch: &Path, id: &str, text: &str) -> Result<()> {
    if scratch.exists() {
        std::fs::remove_dir_all(scratch)
            .with_context(|| format!("Couldn't clear {}", scratch.display()))?;
    }
    std::fs::create_dir_all(scratch)
        .with_context(|| format!("Couldn't create {}", scratch.display()))?;
    if let Some(dir) = custom_boards_folder(folder) {
        copy_project_contents(&dir, scratch, &[], CopyMode::All)?;
    }
    std::fs::write(scratch.join(format!("{id}.json")), text)
        .with_context(|| format!("Couldn't write in {}", scratch.display()))?;
    Ok(())
}

/// Board Setup in a project never saved (the user's request, 2026-12-04:
/// its board files are kept until the project is saved, like its other
/// files): makes `scratch` a folder whose boards folder is a copy of
/// `source`'s (the example the project starts from; none: empty), where
/// Board Setup then saves, and which Logix Engine reads as the project's
/// boards folder. Save As copies it into the project (`replace_boards`).
pub fn stage_boards(source: Option<&Path>, scratch: &Path) -> Result<()> {
    if scratch.exists() {
        std::fs::remove_dir_all(scratch)
            .with_context(|| format!("Couldn't clear {}", scratch.display()))?;
    }
    let dir = scratch.join(CUSTOM_BOARDS_FOLDER);
    std::fs::create_dir_all(&dir).with_context(|| format!("Couldn't create {}", dir.display()))?;
    if let Some(from) = source.and_then(custom_boards_folder) {
        copy_project_contents(&from, &dir, &[], CopyMode::All)?;
    }
    Ok(())
}

/// Save As of a project whose board files Board Setup kept in `staged`
/// (`stage_boards`): the project's boards folder in `target` becomes a copy
/// of `staged`'s, or goes when that has no board file.
pub fn replace_boards(target: &Path, staged: &Path) -> Result<()> {
    let dir = target.join(CUSTOM_BOARDS_FOLDER);
    if dir.exists() {
        std::fs::remove_dir_all(&dir)
            .with_context(|| format!("Couldn't replace {}", dir.display()))?;
    }
    let Some(from) = custom_boards_folder(staged) else {
        return Ok(());
    };
    let any = std::fs::read_dir(&from)
        .with_context(|| format!("Couldn't read {}", from.display()))?
        .filter_map(|e| e.ok())
        .any(|e| e.file_name().to_string_lossy().ends_with(".json"));
    if any {
        std::fs::create_dir_all(&dir)
            .with_context(|| format!("Couldn't create {}", dir.display()))?;
        copy_project_contents(&from, &dir, &[], CopyMode::All)?;
    }
    Ok(())
}

/// Waveform views (`.view`: what the waveform viewer shows for a testbench,
/// in place of GTKWave's `.gtkw` layouts, Milestone 5) are project files
/// like the sources: loaded, held in memory, unsaved when they change and
/// saved with the project, but not shown as tabs, nor created or edited in
/// Logix IDE (the user's decision, 2026-11-17, for layouts). The viewer's
/// page saves them through its window (`wave_window`).
pub fn is_layout(name: &str) -> bool {
    Path::new(name)
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("view"))
}

/// The debug file, `debug.toml`: the nets Debug watches and drives
/// (`debug_file`). A project file like the waveform views (loaded, held
/// in memory, saved with the project, copied into builds), so Debug works
/// in an unsaved project too; not a tab: the net picker writes it, and
/// people may edit it outside Logix IDE.
pub fn is_debug_file(name: &str) -> bool {
    name.eq_ignore_ascii_case(crate::engine::DEBUG_FILE)
}

/// Whether a file in the project folder is a project file: a tab's, a
/// waveform view, or the debug file.
pub fn is_project_file(name: &str) -> bool {
    is_editable(name) || is_layout(name) || is_debug_file(name)
}

/// Names that belong to the IDE or the build, never project files.
pub(crate) const RESERVED_NAMES: &[&str] = &[SETTINGS_FILE, "_build", "_build_debug"];

/// The first lines of a new project file.
const SETTINGS_HEADER: &str = "# Logix IDE project settings.\n";

/// Whether `dir` is a Logix IDE project folder (it has a project file).
pub fn is_project_dir(dir: &Path) -> bool {
    dir.join(SETTINGS_FILE).is_file()
}

/// One source file of a project (a top-level file in the folder).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectFile {
    pub name: String,
    pub text: String,
}

/// A project as loaded from disk.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Project {
    pub dir: PathBuf,
    pub name: String,
    /// `main.v` first, then the other source files by name.
    pub files: Vec<ProjectFile>,
    pub board: Option<String>,
    /// The board's variant, e.g. `{"memory": "ram"}`: the `[variant]`
    /// table. Empty means the board's default.
    pub variant: Variant,
    /// The Serial Monitor's speed for this project, bits per second: the
    /// `[serial]` table's `baud`. None means the default, 115200.
    pub serial_baud: Option<u32>,
}

/// The Serial Monitor's speed in the project settings (`[serial] baud`).
fn read_serial_baud(settings: &toml_edit::DocumentMut) -> Option<u32> {
    let baud = settings
        .get("serial")?
        .as_table_like()?
        .get("baud")?
        .as_integer()?;
    u32::try_from(baud).ok().filter(|b| *b > 0)
}

/// A board's variant: values of its dimensions, by dimension id.
pub type Variant = BTreeMap<String, String>;

/// The variant in the project settings (the `[variant]` table; values that
/// aren't text are ignored).
fn read_variant(settings: &toml_edit::DocumentMut) -> Variant {
    settings
        .get("variant")
        .and_then(|v| v.as_table_like())
        .map(|table| {
            table
                .iter()
                .filter_map(|(k, v)| Some((k.to_string(), v.as_str()?.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

/// The project's display name: its folder name.
pub fn project_name(dir: &Path) -> String {
    dir.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| dir.display().to_string())
}

/// Whether a file with this name is shown as an editor tab: Verilog
/// sources and includes, and pin files of any FPGA family's format, by
/// Logix Engine (`formats`; not board files, which are edited outside
/// Logix IDE).
pub fn is_editable(name: &str) -> bool {
    let formats = crate::formats::current();
    formats.is_hdl(name) || formats.is_pin_file(name)
}

/// Whether a file is Verilog or SystemVerilog source (what Auto Format takes).
pub fn is_hdl_source(name: &str) -> bool {
    crate::formats::current().is_hdl(name)
}

/// Whether `name` is a plain Verilog identifier (e.g. a module name).
pub fn is_verilog_identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

/// Whether a file is a testbench: `*_tb.v` or `*_tb.sv`.
pub fn is_testbench(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with("_tb.v") || lower.ends_with("_tb.sv")
}

/// Checks a name for a new or renamed file. `existing` holds the names of
/// the project's other files. Returns a message for the user if invalid.
pub fn check_new_file_name(name: &str, existing: &[String]) -> Result<(), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Enter a file name.".into());
    }
    check_plain_name(name)?;
    // Spaces work in folder names, but tool command lines may split on them.
    if name.contains(char::is_whitespace) {
        return Err("A file name can't contain spaces.".into());
    }
    if !is_editable(name) {
        return Err(format!(
            "Use one of these extensions: {}.",
            crate::formats::current()
                .extensions()
                .iter()
                .map(|e| format!(".{e}"))
                .collect::<Vec<_>>()
                .join(" ")
        ));
    }
    if MAIN_FILES.iter().any(|m| m.eq_ignore_ascii_case(name)) {
        return Err(format!("\"{name}\" is reserved for the main file."));
    }
    if existing.iter().any(|e| e.eq_ignore_ascii_case(name)) {
        return Err(format!("There's already a file named \"{name}\"."));
    }
    Ok(())
}

/// Loads the project in `dir`.
/// Errors name the folder by its full path, so a project that moved or was
/// deleted can be found (the user's report, 2026-11-24: a deleted folder
/// was reported as "The folder \"blinky\" isn't a Logix IDE project").
pub fn load(dir: &Path) -> Result<Project> {
    if !dir.is_dir() {
        bail!("The project folder {} no longer exists.", dir.display());
    }
    let Some(main) = MAIN_FILES.iter().find(|m| dir.join(m).is_file()) else {
        bail!(
            "The folder {} isn't a Logix IDE project: it has no main.v or main.sv.",
            dir.display()
        );
    };
    let mut names = Vec::new();
    for entry in std::fs::read_dir(dir).with_context(|| format!("can't read {}", dir.display()))? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.file_type()?.is_file()
            && name != *main
            && check_plain_name(&name).is_ok()
            && is_project_file(&name)
        {
            names.push(name);
        }
    }
    names.sort_by_key(|n| n.to_lowercase());
    names.insert(0, main.to_string());

    let mut files = Vec::new();
    for name in names {
        let path = dir.join(&name);
        match std::fs::read_to_string(&path) {
            Ok(text) => files.push(ProjectFile { name, text }),
            // Not text (e.g. binary with a source extension): leave it alone.
            Err(e) if e.kind() == std::io::ErrorKind::InvalidData => {}
            Err(e) => return Err(e).with_context(|| format!("can't read {}", path.display())),
        }
    }
    if files.first().map(|f| f.name.as_str()) != Some(*main) {
        bail!("{main} isn't a text file.");
    }
    let settings = read_settings(dir)?;
    Ok(Project {
        dir: dir.to_path_buf(),
        name: project_name(dir),
        files,
        board: settings
            .get("board")
            .and_then(|b| b.as_str())
            .map(String::from),
        variant: read_variant(&settings),
        serial_baud: read_serial_baud(&settings),
    })
}

/// A project file as read after a change on disk (`read_changes`): its
/// text, or `None` when it's gone or isn't text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DiskFile {
    pub name: String,
    pub text: Option<String>,
}

/// The project file's values, as read after it changed on disk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskSettings {
    pub board: Option<String>,
    pub variant: Variant,
    pub serial_baud: Option<u32>,
}

/// What `read_changes` read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DiskChanges {
    pub files: Vec<DiskFile>,
    /// When the project file (`logix-ide.toml`) was among the names.
    pub settings: Option<DiskSettings>,
}

/// Reads the files `names` of the project in `dir` after the folder
/// watch reported them (`watch.rs`): each one's text, and the project
/// file's values when it's among them. The UI works out what changed.
pub fn read_changes(dir: &Path, names: &[String]) -> Result<DiskChanges> {
    let mut changes = DiskChanges {
        files: Vec::new(),
        settings: None,
    };
    for name in names {
        if name == SETTINGS_FILE {
            let settings = read_settings(dir)?;
            changes.settings = Some(DiskSettings {
                board: settings
                    .get("board")
                    .and_then(|b| b.as_str())
                    .map(String::from),
                variant: read_variant(&settings),
                serial_baud: read_serial_baud(&settings),
            });
            continue;
        }
        check_plain_file_name(name)?;
        if !is_project_file(name) {
            continue;
        }
        let path = dir.join(name);
        let text = if path.is_file() {
            std::fs::read_to_string(&path).ok()
        } else {
            None
        };
        changes.files.push(DiskFile {
            name: name.clone(),
            text,
        });
    }
    Ok(changes)
}

/// Saves into the existing project folder `dir`: deletes the `removed`
/// files (deleted or renamed in the IDE), then writes `files` and the
/// settings.
pub fn save(
    dir: &Path,
    files: &[ProjectFile],
    removed: &[String],
    board: Option<&str>,
    variant: &Variant,
    serial_baud: Option<u32>,
) -> Result<()> {
    if !dir.is_dir() {
        bail!("The project folder {} no longer exists.", dir.display());
    }
    // A save into the project's folder sends only the files that changed
    // (auto save, 2026-11-20), so the main file may be unchanged, on disk:
    // a save of only the testbench or its waveform view failed with "The
    // project has no main.v or main.sv." (the user's report, 2026-11-21).
    check_file_names(files)?;
    let main_sent = files.iter().any(|f| MAIN_FILES.contains(&f.name.as_str()));
    if !main_sent && !MAIN_FILES.iter().any(|m| dir.join(m).is_file()) {
        bail!("The project has no main.v or main.sv.");
    }
    for name in removed {
        check_plain_name(name).map_err(anyhow::Error::msg)?;
        if MAIN_FILES.contains(&name.as_str()) || files.iter().any(|f| &f.name == name) {
            continue;
        }
        let path = dir.join(name);
        if path.is_file() {
            std::fs::remove_file(&path)
                .with_context(|| format!("can't delete {}", path.display()))?;
        }
    }
    for f in files {
        write_atomic(&dir.join(&f.name), f.text.as_bytes())?;
    }
    // Only the values Logix IDE owns change; the user's comments, layout and
    // other settings stay.
    let path = dir.join(SETTINGS_FILE);
    let is_new = !path.exists();
    let mut settings = read_settings(dir).unwrap_or_default();
    match board {
        Some(b) => settings["board"] = toml_edit::value(b),
        None => {
            settings.remove("board");
        }
    }
    if variant.is_empty() {
        settings.remove("variant");
    } else {
        let mut table = toml_edit::Table::new();
        for (k, v) in variant {
            table[k] = toml_edit::value(v);
        }
        settings["variant"] = toml_edit::Item::Table(table);
    }
    match serial_baud {
        Some(baud) => {
            let mut table = toml_edit::Table::new();
            table["baud"] = toml_edit::value(i64::from(baud));
            settings["serial"] = toml_edit::Item::Table(table);
        }
        None => {
            settings.remove("serial");
        }
    }
    let mut text = settings.to_string();
    if is_new {
        text.insert_str(0, SETTINGS_HEADER);
    }
    // Written only when it changes: auto save runs often, and a write is a
    // change an AI agent or another editor watching the folder sees.
    if std::fs::read_to_string(&path).ok().as_deref() == Some(text.as_str()) {
        return Ok(());
    }
    write_atomic(&path, text.as_bytes())
}

/// Creates a new project folder `target` ("Save As") with `files`. If
/// `source` is given, its other contents are copied too, except the files
/// in `removed`. `target` must not exist yet.
pub fn create(
    target: &Path,
    source: Option<&Path>,
    files: &[ProjectFile],
    removed: &[String],
    board: Option<&str>,
    variant: &Variant,
    serial_baud: Option<u32>,
) -> Result<()> {
    if target.exists() {
        bail!(
            "A file or folder named \"{}\" already exists there. Choose another name.",
            project_name(target)
        );
    }
    // A project inside another one would be copied into its own builds
    // (and, inside `source`, into itself).
    let inside = source
        .filter(|s| target.starts_with(s))
        .map(Path::to_path_buf)
        .or_else(|| enclosing_project(target));
    if let Some(outer) = inside {
        bail!(
            "That location is inside the Logix IDE project \"{}\". Save the project outside \
             that project's folder, e.g. next to it.",
            project_name(&outer)
        );
    }
    check_files(files)?;
    std::fs::create_dir_all(target)
        .with_context(|| format!("can't create {}", target.display()))?;
    if let Some(source) = source {
        let skip: Vec<&str> = files
            .iter()
            .map(|f| f.name.as_str())
            .chain(removed.iter().map(String::as_str))
            .chain(RESERVED_NAMES.iter().copied())
            .collect();
        copy_project_contents(source, target, &skip, CopyMode::All)?;
    }
    save(target, files, &[], board, variant, serial_baud)?;
    // Every new project tells AI agents what it is (the user's decision,
    // 2026-11-20): AGENTS.md and CLAUDE.md, written only when missing, as
    // a project copied from another may already have its own. Not part of
    // the examples. A failure here doesn't fail the save.
    if let Err(e) = crate::agent_guide::add(target, crate::version::APP_COMMIT) {
        crate::log!("Couldn't write the AI agent guide: {e:#}");
    }
    Ok(())
}

/// Save As into `target`: the project's own folder (`source`) is saved in
/// place, as Save does (the user's decision: trashing it first would lose
/// the files Save As copies, such as data files, and in place gives the
/// same result); another existing folder, which the save dialog already
/// asked to replace, is checked (`check_replace`) and moved away with
/// `trash` first; then the project is created there with `source`'s other
/// files.
// The project's files and each of its settings, one argument each, as save's.
#[allow(clippy::too_many_arguments)]
pub fn save_as(
    target: &Path,
    source: Option<&Path>,
    files: &[ProjectFile],
    removed: &[String],
    board: Option<&str>,
    variant: &Variant,
    serial_baud: Option<u32>,
    trash: impl FnOnce(&Path) -> Result<()>,
) -> Result<()> {
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    if target.exists() && source.is_some_and(|source| real(target) == real(source)) {
        return save(target, files, removed, board, variant, serial_baud)
            .context("Couldn't save the project.");
    }
    if target.exists() {
        check_replace(target, source)?;
        trash(target)?;
    }
    create(target, source, files, removed, board, variant, serial_baud)
        .context("Couldn't save the project.")
}

/// Checks that Save As may replace the existing `target`, which the user
/// agreed to in the save dialog (the caller moves it to the Trash first).
/// Only a Logix IDE project or an empty folder is replaced, so a mistyped name
/// can't throw away other files, and never the project being saved
/// (`source`) or a folder containing it.
pub fn check_replace(target: &Path, source: Option<&Path>) -> Result<()> {
    let name = project_name(target);
    if !target.is_dir() {
        bail!("\"{name}\" there is a file, not a project. Choose another name.");
    }
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    if let Some(source) = source {
        if real(source).starts_with(real(target)) {
            bail!(
                "Can't replace \"{name}\": it holds the project you're saving. \
                 Choose another name."
            );
        }
    }
    let empty = std::fs::read_dir(target)
        .with_context(|| format!("can't read {}", target.display()))?
        .flatten()
        .all(|e| e.file_name().to_string_lossy().starts_with('.'));
    if !empty && !is_project_dir(target) {
        bail!(
            "The folder \"{name}\" isn't a Logix IDE project, so Logix IDE won't replace it. \
             Choose another name."
        );
    }
    Ok(())
}

/// The Logix IDE project folder (one with a project file) that contains
/// `path`, if any.
pub fn enclosing_project(path: &Path) -> Option<PathBuf> {
    path.ancestors()
        .skip(1)
        .find(|dir| is_project_dir(dir))
        .map(Path::to_path_buf)
}

/// The built-in projects folder, like Arduino's sketchbook:
/// `~/Documents/OpenLogix/IDE`: every Open Logix product that keeps projects
/// has its folder in `~/Documents/OpenLogix/`, in the OS's capitalization
/// (the website repo's `CLAUDE.md`, Folder names).
pub fn builtin_projects_root() -> Option<PathBuf> {
    dirs::document_dir().map(|d| d.join("OpenLogix").join("IDE"))
}

/// Where new projects go: the folder chosen in Settings, or else the
/// built-in one.
pub fn default_projects_root() -> Option<PathBuf> {
    let builtin = builtin_projects_root()?;
    let chosen = crate::settings::default_path()
        .ok()
        .map(|p| crate::settings::load(&p).preferences(&builtin).projects_dir);
    Some(chosen.unwrap_or(builtin))
}

/// Where the Save As dialog starts: next to the project's own folder
/// (`project`, the folder holding it), else the projects folder (`root`),
/// such as for a project never saved, even one copied from an example
/// (never next to the example); never inside a Logix IDE project, since a
/// project can't be saved there.
pub fn save_as_start(project: Option<&Path>, root: &Path) -> PathBuf {
    let start = project
        .and_then(Path::parent)
        .filter(|dir| dir.is_dir())
        .unwrap_or(root);
    // Step out of any project: to the folder that holds it, until no
    // project is around.
    let mut dir = start.to_path_buf();
    loop {
        let project = if is_project_dir(&dir) {
            Some(dir.clone())
        } else {
            enclosing_project(&dir)
        };
        match project.as_deref().and_then(Path::parent) {
            Some(outside) => dir = outside.to_path_buf(),
            None => return dir,
        }
    }
}

/// A name for a new project in `dir` that nothing there has yet: `base`,
/// else "`base` 2", "`base` 3"..., so accepting the suggestion never
/// replaces anything.
pub fn unique_name(dir: &Path, base: &str) -> String {
    if !dir.join(base).exists() {
        return base.to_string();
    }
    (2..)
        .map(|n| format!("{base} {n}"))
        .find(|name| !dir.join(name).exists())
        .unwrap_or_else(|| base.to_string())
}

/// Strips a `.v` the user may have typed in a "Save As" name.
pub fn normalize_new_project_path(path: &Path) -> PathBuf {
    match path.extension() {
        Some(ext) if ext.eq_ignore_ascii_case("v") => path.with_extension(""),
        _ => path.to_path_buf(),
    }
}

/// A plain file name: no folders, not hidden, not reserved.
fn check_plain_name(name: &str) -> Result<(), String> {
    if name.contains(['/', '\\', ':']) || name == "." || name == ".." {
        return Err("A file name can't contain / \\ or :.".into());
    }
    if name.starts_with('.') {
        return Err("A file name can't start with a dot.".into());
    }
    if RESERVED_NAMES.iter().any(|r| r.eq_ignore_ascii_case(name)) {
        return Err(format!("\"{name}\" is reserved for Logix IDE."));
    }
    Ok(())
}

/// Checks that a name sent by the UI is a plain file name (no folders).
pub(crate) fn check_plain_file_name(name: &str) -> Result<()> {
    check_plain_name(name).map_err(anyhow::Error::msg)
}

/// Validates the files sent by the UI before writing anything: all of a
/// project's files, so its main file is among them.
pub(crate) fn check_files(files: &[ProjectFile]) -> Result<()> {
    if !files.iter().any(|f| MAIN_FILES.contains(&f.name.as_str())) {
        bail!("The project has no main.v or main.sv.");
    }
    check_file_names(files)
}

/// Validates the names of files sent by the UI: plain names, each once.
fn check_file_names(files: &[ProjectFile]) -> Result<()> {
    for (i, f) in files.iter().enumerate() {
        check_plain_name(&f.name).map_err(anyhow::Error::msg)?;
        if files[..i]
            .iter()
            .any(|g| g.name.eq_ignore_ascii_case(&f.name))
        {
            bail!("The project has two files named \"{}\".", f.name);
        }
    }
    Ok(())
}

/// The project file, or an empty one if there's none yet.
fn read_settings(dir: &Path) -> Result<toml_edit::DocumentMut> {
    let path = dir.join(SETTINGS_FILE);
    if !path.exists() {
        return Ok(toml_edit::DocumentMut::new());
    }
    let text =
        std::fs::read_to_string(&path).with_context(|| format!("can't read {}", path.display()))?;
    text.parse()
        .with_context(|| format!("{} isn't valid TOML", path.display()))
}

/// Writes via a temporary file and rename, so a crash never leaves a
/// half-written file behind.
pub(crate) fn write_atomic(path: &Path, data: &[u8]) -> Result<()> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".logix-tmp");
    let tmp = PathBuf::from(tmp);
    std::fs::write(&tmp, data).with_context(|| format!("can't write {}", tmp.display()))?;
    std::fs::rename(&tmp, path).with_context(|| format!("can't write {}", path.display()))
}

/// What `copy_project_contents` copies.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CopyMode {
    /// Everything (Save As: the user's files).
    All,
    /// For a build: everything but a project nested in a subfolder (a
    /// folder with its own project file), which would be copied into every
    /// build (and, for Save As inside the source, into itself). The engine
    /// builds only the files Logix IDE lists, so other files can go along.
    Build,
}

/// Copies a project folder's top-level entries, except hidden ones and the
/// names in `skip`.
pub(crate) fn copy_project_contents(
    source: &Path,
    target: &Path,
    skip: &[&str],
    mode: CopyMode,
) -> Result<()> {
    for entry in
        std::fs::read_dir(source).with_context(|| format!("can't read {}", source.display()))?
    {
        let entry = entry?;
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if name_str.starts_with('.') || skip.contains(&name_str.as_ref()) {
            continue;
        }
        copy_recursive(&entry.path(), &target.join(&name), mode)?;
    }
    Ok(())
}

fn copy_recursive(from: &Path, to: &Path, mode: CopyMode) -> Result<()> {
    if from.is_dir() {
        if mode == CopyMode::Build && is_project_dir(from) {
            return Ok(());
        }
        std::fs::create_dir_all(to)?;
        for entry in std::fs::read_dir(from)? {
            let entry = entry?;
            copy_recursive(&entry.path(), &to.join(entry.file_name()), mode)?;
        }
    } else {
        std::fs::copy(from, to)
            .with_context(|| format!("can't copy {} to {}", from.display(), to.display()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_files_and_settings_changed_on_disk() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        std::fs::write(dir.join("adder.v"), "module adder; endmodule\n").unwrap();
        std::fs::write(
            dir.join(SETTINGS_FILE),
            "board = \"icesugar-1-5\"\n[serial]\nbaud = 9600\n",
        )
        .unwrap();
        let names = ["adder.v", "gone.v", "notes.txt", SETTINGS_FILE].map(String::from);
        let changes = read_changes(dir, &names).unwrap();
        assert_eq!(
            changes.files,
            [
                DiskFile {
                    name: "adder.v".into(),
                    text: Some("module adder; endmodule\n".into())
                },
                DiskFile {
                    name: "gone.v".into(),
                    text: None
                },
            ]
        );
        let settings = changes.settings.unwrap();
        assert_eq!(settings.board.as_deref(), Some("icesugar-1-5"));
        assert_eq!(settings.serial_baud, Some(9600));
        // Names must be plain file names.
        assert!(read_changes(dir, &["../x.v".to_string()]).is_err());
    }

    use super::*;

    #[test]
    fn pin_files_of_other_tools_are_refused() {
        assert!(check_new_file_name("pins.pdc", &[]).is_err());
        assert!(check_new_file_name("pins.cst", &[]).is_ok());
    }

    const NO_VARIANT: &Variant = &Variant::new();

    fn file(name: &str, text: &str) -> ProjectFile {
        ProjectFile {
            name: name.into(),
            text: text.into(),
        }
    }

    fn write(dir: &Path, name: &str, text: &str) {
        let path = dir.join(name);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }

    #[test]
    fn create_save_and_load_round_trip() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("my blinky");
        let files = [
            file("main.v", "module main; endmodule\n"),
            file("pinout.pcf", "pins"),
        ];
        create(
            &dir,
            None,
            &files,
            &[],
            Some("alhambra-ii"),
            NO_VARIANT,
            None,
        )
        .unwrap();

        let p = load(&dir).unwrap();
        assert_eq!(p.name, "my blinky");
        assert_eq!(p.files, files);
        assert_eq!(p.board.as_deref(), Some("alhambra-ii"));

        save(
            &dir,
            &[file("main.v", "changed\n")],
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        let p = load(&dir).unwrap();
        assert_eq!(p.files[0].text, "changed\n");
        assert_eq!(p.board, None);
        assert!(!dir.join("main.v.logix-tmp").exists());
    }

    #[test]
    fn load_lists_main_first_then_sources_by_name() {
        let tmp = tempfile::tempdir().unwrap();
        for name in [
            "Zeta.v",
            "main.v",
            "alpha.pcf",
            "notes.txt",
            ".hidden.v",
            "settings.ini",
        ] {
            write(tmp.path(), name, "x");
        }
        write(tmp.path(), "sub/inner.v", "x");
        let names: Vec<_> = load(tmp.path())
            .unwrap()
            .files
            .into_iter()
            .map(|f| f.name)
            .collect();
        assert_eq!(names, ["main.v", "alpha.pcf", "Zeta.v"]);
    }

    #[test]
    fn accepts_main_sv() {
        let tmp = tempfile::tempdir().unwrap();
        for name in ["main.sv", "util.sv"] {
            write(tmp.path(), name, "x");
        }
        let names: Vec<_> = load(tmp.path())
            .unwrap()
            .files
            .into_iter()
            .map(|f| f.name)
            .collect();
        assert_eq!(names, ["main.sv", "util.sv"]);
        assert!(save(
            tmp.path(),
            &[file("main.sv", "y")],
            &[],
            None,
            NO_VARIANT,
            None
        )
        .is_ok());
    }

    #[test]
    fn load_skips_binary_files() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), "main.v", "x");
        std::fs::write(tmp.path().join("blob.v"), [0xff, 0xfe, 0x00]).unwrap();
        assert_eq!(load(tmp.path()).unwrap().files.len(), 1);
    }

    #[test]
    fn load_rejects_folder_without_main() {
        let tmp = tempfile::tempdir().unwrap();
        let err = load(tmp.path()).unwrap_err().to_string();
        assert!(err.contains("isn't a Logix IDE project"));
        assert!(
            err.contains(&tmp.path().display().to_string()),
            "the full path: {err}"
        );
    }

    #[test]
    fn load_says_a_missing_folder_is_gone_with_its_full_path() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("blinky");
        let err = load(&dir).unwrap_err().to_string();
        assert_eq!(
            err,
            format!("The project folder {} no longer exists.", dir.display())
        );
    }

    #[test]
    fn save_applies_renames_and_deletes() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path();
        for name in ["main.v", "old.v", "gone.pcf", "keep.txt"] {
            write(dir, name, "x");
        }
        // old.v renamed to new.v, gone.pcf deleted.
        let files = [file("main.v", "m"), file("new.v", "n")];
        save(
            dir,
            &files,
            &["old.v".into(), "gone.pcf".into()],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        assert!(!dir.join("old.v").exists());
        assert!(!dir.join("gone.pcf").exists());
        assert_eq!(std::fs::read_to_string(dir.join("new.v")).unwrap(), "n");
        assert!(dir.join("keep.txt").exists());
    }

    #[test]
    fn save_handles_case_only_rename() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), "main.v", "x");
        write(tmp.path(), "Foo.v", "x");
        save(
            tmp.path(),
            &[file("main.v", "m"), file("foo.v", "f")],
            &["Foo.v".into()],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        let names: Vec<_> = load(tmp.path())
            .unwrap()
            .files
            .into_iter()
            .map(|f| f.name)
            .collect();
        assert_eq!(names, ["main.v", "foo.v"]);
    }

    #[test]
    fn save_rejects_unsafe_names() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), "main.v", "x");
        let err = save(
            tmp.path(),
            &[file("main.v", "m"), file("../x.v", "x")],
            &[],
            None,
            NO_VARIANT,
            None,
        );
        assert!(err.is_err());
        let err = save(
            tmp.path(),
            &[file("main.v", "m")],
            &["../../etc".into()],
            None,
            NO_VARIANT,
            None,
        );
        assert!(err.is_err());
        // Without main.v, sent or on disk: no project.
        let empty = tempfile::tempdir().unwrap();
        assert!(save(
            empty.path(),
            &[file("other.v", "x")],
            &[],
            None,
            NO_VARIANT,
            None
        )
        .is_err());
    }

    #[test]
    fn save_writes_only_the_changed_files_with_main_on_disk() {
        // Auto save sends only what changed: here a testbench's waveform
        // view, with main.v unchanged on disk.
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), "main.v", "m");
        save(
            tmp.path(),
            &[file("main_tb.view", "{}")],
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(tmp.path().join("main.v")).unwrap(),
            "m"
        );
        assert_eq!(
            std::fs::read_to_string(tmp.path().join("main_tb.view")).unwrap(),
            "{}"
        );
    }

    #[test]
    fn save_keeps_comments_and_unknown_settings() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), MAIN_FILE, "x");
        let text = "# My notes.\nboard = \"a\" # the old board\n\n[future]\nx = 1\n";
        write(tmp.path(), SETTINGS_FILE, text);
        save(
            tmp.path(),
            &[file("main.v", "y")],
            &[],
            Some("b"),
            NO_VARIANT,
            None,
        )
        .unwrap();
        let saved = std::fs::read_to_string(tmp.path().join(SETTINGS_FILE)).unwrap();
        assert!(saved.starts_with("# My notes.\nboard = \"b\""), "{saved}");
        assert!(saved.contains("[future]\nx = 1"), "{saved}");
        assert_eq!(load(tmp.path()).unwrap().board.as_deref(), Some("b"));
    }

    #[test]
    fn saves_and_loads_the_serial_baud() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), MAIN_FILE, "x");
        let files = [file("main.v", "y")];
        save(tmp.path(), &files, &[], None, NO_VARIANT, Some(9600)).unwrap();
        let saved = std::fs::read_to_string(tmp.path().join(SETTINGS_FILE)).unwrap();
        assert!(saved.contains("[serial]\nbaud = 9600\n"), "{saved}");
        assert_eq!(load(tmp.path()).unwrap().serial_baud, Some(9600));
        // The default: no [serial] table.
        save(tmp.path(), &files, &[], None, NO_VARIANT, None).unwrap();
        let saved = std::fs::read_to_string(tmp.path().join(SETTINGS_FILE)).unwrap();
        assert!(!saved.contains("serial"), "{saved}");
        assert_eq!(load(tmp.path()).unwrap().serial_baud, None);
    }

    #[test]
    fn saves_and_loads_the_variant() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), MAIN_FILE, "x");
        let ram = Variant::from([("memory".to_string(), "ram".to_string())]);
        save(
            tmp.path(),
            &[file("main.v", "y")],
            &[],
            Some("icesugar-pro"),
            &ram,
            None,
        )
        .unwrap();
        let saved = std::fs::read_to_string(tmp.path().join(SETTINGS_FILE)).unwrap();
        assert!(
            saved.ends_with("board = \"icesugar-pro\"\n\n[variant]\nmemory = \"ram\"\n"),
            "{saved}"
        );
        assert_eq!(load(tmp.path()).unwrap().variant, ram);
        // The board's default: no [variant] table.
        save(
            tmp.path(),
            &[file("main.v", "y")],
            &[],
            Some("icesugar-pro"),
            NO_VARIANT,
            None,
        )
        .unwrap();
        let saved = std::fs::read_to_string(tmp.path().join(SETTINGS_FILE)).unwrap();
        assert!(!saved.contains("variant"), "{saved}");
        assert!(load(tmp.path()).unwrap().variant.is_empty());
    }

    #[test]
    fn a_new_project_file_has_a_header() {
        let tmp = tempfile::tempdir().unwrap();
        write(tmp.path(), MAIN_FILE, "x");
        save(
            tmp.path(),
            &[file("main.v", "y")],
            &[],
            Some("alhambra-ii"),
            NO_VARIANT,
            None,
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(tmp.path().join(SETTINGS_FILE)).unwrap(),
            "# Logix IDE project settings.\nboard = \"alhambra-ii\"\n"
        );
    }

    #[test]
    fn replaces_only_projects_and_empty_folders() {
        let tmp = tempfile::tempdir().unwrap();
        let project = tmp.path().join("blinky");
        let files = [file("main.v", "module main; endmodule")];
        create(&project, None, &files, &[], Some("b"), NO_VARIANT, None).unwrap();
        assert!(check_replace(&project, None).is_ok());
        let empty = tmp.path().join("empty");
        std::fs::create_dir(&empty).unwrap();
        write(&empty, ".DS_Store", "x");
        assert!(check_replace(&empty, None).is_ok());
        let other = tmp.path().join("Documents");
        std::fs::create_dir(&other).unwrap();
        write(&other, "letter.txt", "hi");
        assert!(check_replace(&other, None).is_err());
        write(tmp.path(), "file.v", "x");
        assert!(check_replace(&tmp.path().join("file.v"), None).is_err());
        // Never the project being saved, or a folder that holds it.
        assert!(check_replace(&project, Some(&project)).is_err());
        let parent = tmp.path().join("work");
        create(&parent, None, &files, &[], None, NO_VARIANT, None).unwrap();
        let inner = parent.join("data");
        std::fs::create_dir(&inner).unwrap();
        assert!(check_replace(&parent, Some(&inner)).is_err());
    }

    #[test]
    fn save_as_suggests_a_free_name_outside_any_project() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("Logix");
        let files = [file("main.v", "m")];
        create(
            &root.join("untitled"),
            None,
            &files,
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        create(
            &root.join("untitled copy"),
            None,
            &files,
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();

        // A new project: the projects folder, with a name nothing has yet.
        assert_eq!(save_as_start(None, &root), root);
        assert_eq!(unique_name(&root, "untitled"), "untitled 2");
        assert_eq!(unique_name(&root, "untitled copy"), "untitled copy 2");
        assert_eq!(unique_name(&root, "blinky"), "blinky");

        // A saved project: next to it.
        let work = tmp.path().join("work");
        create(&work.join("pll"), None, &files, &[], None, NO_VARIANT, None).unwrap();
        assert_eq!(save_as_start(Some(&work.join("pll")), &root), work);

        // Never inside a project: a project folder in another project's
        // folder (a projects folder set inside a project) steps out.
        let outer = tmp.path().join("outer");
        create(&outer, None, &files, &[], None, NO_VARIANT, None).unwrap();
        let inner = outer.join("sub");
        std::fs::create_dir(&inner).unwrap();
        assert_eq!(save_as_start(None, &inner), tmp.path());
        assert_eq!(save_as_start(None, &outer), tmp.path());
    }

    #[test]
    fn a_new_project_gets_the_ai_agent_guide() {
        let tmp = tempfile::tempdir().unwrap();
        let first = tmp.path().join("first");
        create(
            &first,
            None,
            &[file("main.v", "m")],
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        let guide = std::fs::read_to_string(first.join("AGENTS.md")).unwrap();
        assert!(guide.contains("Logix IDE project"), "{guide}");
        assert_eq!(
            std::fs::read_to_string(first.join("CLAUDE.md")).unwrap(),
            "@AGENTS.md\n"
        );
        // A project made from another keeps the guide it brings along.
        write(&first, "AGENTS.md", "my own rules");
        let second = tmp.path().join("second");
        create(
            &second,
            Some(&first),
            &[file("main.v", "m")],
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(second.join("AGENTS.md")).unwrap(),
            "my own rules"
        );
        // Saving in place doesn't write it again.
        std::fs::remove_file(first.join("CLAUDE.md")).unwrap();
        save(&first, &[file("main.v", "n")], &[], None, NO_VARIANT, None).unwrap();
        assert!(!first.join("CLAUDE.md").exists());
    }

    #[test]
    fn save_as_onto_its_own_folder_saves_in_place() {
        let tmp = tempfile::tempdir().unwrap();
        let project = tmp.path().join("untitled copy");
        let files = [file("main.v", "old"), file("old.v", "x")];
        create(&project, None, &files, &[], Some("b"), NO_VARIANT, None).unwrap();
        write(&project, "data.hex", "00");
        std::fs::create_dir(project.join("docs")).unwrap();
        write(&project.join("docs"), "notes.md", "hi");

        // The same folder: saved as Save does, never trashed; other files stay.
        let edited = [file("main.v", "new")];
        save_as(
            &project,
            Some(&project),
            &edited,
            &["old.v".to_string()],
            Some("b"),
            NO_VARIANT,
            None,
            |_| panic!("the project's own folder must not be trashed"),
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(project.join("main.v")).unwrap(),
            "new"
        );
        assert!(!project.join("old.v").exists(), "removed in the IDE");
        assert!(project.join("data.hex").exists());
        assert!(project.join("docs/notes.md").exists());

        // Another project folder: replaced (trashed first), with the source's
        // other files copied.
        let other = tmp.path().join("blinky");
        create(
            &other,
            None,
            &[file("main.v", "theirs")],
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
        let mut trashed = None;
        save_as(
            &other,
            Some(&project),
            &edited,
            &[],
            Some("b"),
            NO_VARIANT,
            None,
            |old| {
                trashed = Some(old.to_path_buf());
                std::fs::remove_dir_all(old)?;
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(trashed.as_deref(), Some(other.as_path()));
        assert_eq!(
            std::fs::read_to_string(other.join("main.v")).unwrap(),
            "new"
        );
        assert!(other.join("data.hex").exists());

        // A folder holding the project is still refused.
        assert!(save_as(
            tmp.path(),
            Some(&project),
            &edited,
            &[],
            None,
            NO_VARIANT,
            None,
            |_| Ok(())
        )
        .is_err());
    }

    #[test]
    fn save_as_refuses_a_location_inside_a_project() {
        let tmp = tempfile::tempdir().unwrap();
        let outer = tmp.path().join("blinky");
        let files = [file("main.v", "module main; endmodule")];
        create(&outer, None, &files, &[], None, NO_VARIANT, None).unwrap();

        // Inside the project being saved, or inside any other project.
        let err = create(
            &outer.join("blinky"),
            Some(&outer),
            &files,
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap_err();
        assert!(
            err.to_string()
                .contains("inside the Logix IDE project \"blinky\""),
            "{err}"
        );
        let deep = outer.join("sub").join("copy");
        assert!(create(&deep, None, &files, &[], None, NO_VARIANT, None).is_err());
        assert!(!outer.join("blinky").exists());

        // Next to it is fine.
        create(
            &tmp.path().join("copy"),
            Some(&outer),
            &files,
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();
    }

    #[test]
    fn save_as_copies_other_contents_but_not_generated_or_removed() {
        let tmp = tempfile::tempdir().unwrap();
        let src = tmp.path().join("src");
        for (name, data) in [
            ("main.v", "old"),
            ("pinout.pcf", "pins"),
            ("removed.v", "r"),
            ("logix-ide.toml", "# mine\nboard = \"x\"\n"),
            (".DS_Store", "x"),
            ("_build/hardware.bin", "bin"),
            ("docs/readme.txt", "doc"),
        ] {
            write(&src, name, data);
        }

        let dst = tmp.path().join("copy");
        let files = [file("main.v", "new"), file("pinout.pcf", "edited")];
        create(
            &dst,
            Some(&src),
            &files,
            &["removed.v".into()],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap();

        assert_eq!(std::fs::read_to_string(dst.join("main.v")).unwrap(), "new");
        assert_eq!(
            std::fs::read_to_string(dst.join("pinout.pcf")).unwrap(),
            "edited"
        );
        assert_eq!(
            std::fs::read_to_string(dst.join("docs/readme.txt")).unwrap(),
            "doc"
        );
        for gone in ["removed.v", ".DS_Store", "_build"] {
            assert!(!dst.join(gone).exists(), "{gone} should not be copied");
        }
    }

    #[test]
    fn create_refuses_existing_target() {
        let tmp = tempfile::tempdir().unwrap();
        let err = create(
            tmp.path(),
            None,
            &[ProjectFile {
                name: MAIN_FILE.into(),
                text: "module main;\nendmodule\n".into(),
            }],
            &[],
            None,
            NO_VARIANT,
            None,
        )
        .unwrap_err();
        assert!(err.to_string().contains("already exists"));
    }

    #[test]
    fn checks_new_file_names() {
        let existing = vec!["main.v".to_string(), "pinout.pcf".to_string()];
        assert!(check_new_file_name("counter.v", &existing).is_ok());
        assert!(check_new_file_name("Pins.LPF", &existing).is_ok());
        assert!(check_new_file_name("", &existing).is_err());
        assert!(check_new_file_name("MAIN.V", &existing).is_err());
        assert!(check_new_file_name("notes.txt", &existing).is_err());
        assert!(check_new_file_name("a/b.v", &existing).is_err());
        assert!(check_new_file_name(".x.v", &existing).is_err());
        assert!(check_new_file_name("my file.v", &existing).is_err());
        assert!(check_new_file_name("main.sv", &existing).is_err());
    }

    #[test]
    fn checks_verilog_identifiers() {
        assert!(is_verilog_identifier("main"));
        assert!(is_verilog_identifier("_x$1"));
        assert!(!is_verilog_identifier("1x"));
        assert!(!is_verilog_identifier("-t"));
        assert!(!is_verilog_identifier("a b"));
        assert!(!is_verilog_identifier(""));
    }

    #[test]
    fn detects_hdl_sources() {
        assert!(is_hdl_source("main.v"));
        assert!(is_hdl_source("defs.SVH"));
        assert!(!is_hdl_source("pinout.pcf"));
        assert!(!is_hdl_source("notes"));
    }

    #[test]
    fn detects_testbenches() {
        assert!(is_testbench("main_tb.v"));
        assert!(is_testbench("Alu_TB.sv"));
        assert!(!is_testbench("main.v"));
        assert!(!is_testbench("tb.v"));
        assert!(!is_testbench("main_tb.vh"));
    }

    #[test]
    fn strips_typed_v_extension() {
        assert_eq!(
            normalize_new_project_path(Path::new("/a/blinky.v")),
            PathBuf::from("/a/blinky")
        );
        assert_eq!(
            normalize_new_project_path(Path::new("/a/blinky")),
            PathBuf::from("/a/blinky")
        );
    }

    #[test]
    fn the_custom_boards_folder_is_not_a_tab() {
        assert!(!is_editable("boards/mine.json"));
        // Waveform views are project files, but not tabs, and can't be
        // created as new files.
        assert!(is_layout("main_tb.view") && is_project_file("main_tb.view"));
        assert!(!is_editable("main_tb.view"));
        assert!(check_new_file_name("main_tb.view", &[]).is_err());
        assert!(!is_project_file("main_tb.gtkw"));
        // So is the debug file.
        assert!(is_project_file("debug.toml") && !is_editable("debug.toml"));
        assert!(!is_project_file("other.toml"));
        assert!(check_new_file_name("mine.json", &[]).is_err());
        let tmp = tempfile::tempdir().unwrap();
        assert_eq!(custom_boards_folder(tmp.path()), None);
        assert_eq!(custom_boards_stamp(tmp.path()), None);
        std::fs::write(tmp.path().join("main.v"), "m").unwrap();
        let dir = tmp.path().join("boards");
        std::fs::create_dir(&dir).unwrap();
        std::fs::write(dir.join("mine.json"), "{}").unwrap();
        std::fs::write(tmp.path().join("data.json"), "{}").unwrap();
        let names: Vec<_> = load(tmp.path())
            .unwrap()
            .files
            .into_iter()
            .map(|f| f.name)
            .collect();
        assert_eq!(names, ["main.v"]);
        assert_eq!(custom_boards_folder(tmp.path()), Some(dir.clone()));
        // Edits on disk change the stamp: a changed, added or removed board
        // file; other files don't count; removing the folder removes it.
        let before = custom_boards_stamp(tmp.path()).unwrap();
        std::fs::write(dir.join("mine.json"), "{ }").unwrap();
        let changed = custom_boards_stamp(tmp.path()).unwrap();
        assert_ne!(changed, before);
        std::fs::write(dir.join("README.md"), "notes").unwrap();
        assert_eq!(custom_boards_stamp(tmp.path()).unwrap(), changed);
        std::fs::write(dir.join("other.json"), "{}").unwrap();
        assert_ne!(custom_boards_stamp(tmp.path()).unwrap(), changed);
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(custom_boards_stamp(tmp.path()), None);
    }

    #[test]
    fn save_as_keeps_the_custom_boards_folder() {
        let tmp = tempfile::tempdir().unwrap();
        let (from, to) = (tmp.path().join("a"), tmp.path().join("b"));
        std::fs::create_dir(&from).unwrap();
        std::fs::write(from.join("main.v"), "m").unwrap();
        std::fs::create_dir(from.join("boards")).unwrap();
        std::fs::write(from.join("boards").join("mine.json"), "{}").unwrap();
        let files = load(&from).unwrap().files;
        save_as(
            &to,
            Some(&from),
            &files,
            &[],
            None,
            NO_VARIANT,
            None,
            |_| Ok(()),
        )
        .unwrap();
        assert_eq!(
            std::fs::read_to_string(to.join("boards").join("mine.json")).unwrap(),
            "{}"
        );
    }

    #[test]
    fn a_new_board_starts_from_the_given_file_without_base() {
        use serde_json::json;
        let tmp = tempfile::tempdir().unwrap();
        let boards = tmp.path().join("boards");
        std::fs::create_dir_all(&boards).unwrap();
        // The board's own file says little: the start (Logix Engine's
        // export) must be used in its place.
        std::fs::write(boards.join("upduino31.json"), r#"{"base": "upduino31"}"#).unwrap();
        let start = json!({"name": "UPduino v3.1", "fpga_id": "ice40up5k-sg48",
            "resources": {"sys_clk": {"type": "clock", "pins": ["35"]}}});
        let fields = json!({"name": "My UPduino", "base": null});
        let text = board_file_text(
            tmp.path(),
            "my-upduino",
            Some("upduino31"),
            Some(start.as_object().unwrap().clone()),
            fields.as_object().unwrap(),
            true,
        )
        .unwrap()
        .unwrap();
        let doc: serde_json::Value = serde_json::from_str(&text).unwrap();
        assert_eq!(doc["$schema"], BOARD_SCHEMA);
        assert_eq!(doc["name"], "My UPduino");
        assert_eq!(doc["fpga_id"], "ice40up5k-sg48");
        assert!(doc["resources"]["sys_clk"].is_object());
        assert!(doc.get("base").is_none());
        assert!(text.starts_with("{\n  \"$schema\""));
    }

    #[test]
    fn tells_the_resource_of_a_board_file_line() {
        use serde_json::json;
        let fields = json!({"base": "upduino3", "resources": {
            "led": null,
            "pmod1": {"type": "pmod", "pins": ["a", "b"], "io_standard": "LVCMOS33"},
        }});
        let tmp = tempfile::tempdir().unwrap();
        let text = board_file_text(
            tmp.path(),
            "mine",
            None,
            None,
            fields.as_object().unwrap(),
            false,
        )
        .unwrap()
        .unwrap();
        let line_of = |s: &str| text.lines().position(|l| l.contains(s)).unwrap() as u32 + 1;
        assert_eq!(
            resource_at_line(&text, line_of("\"b\"")).as_deref(),
            Some("pmod1")
        );
        assert_eq!(
            resource_at_line(&text, line_of("LVCMOS33")).as_deref(),
            Some("pmod1")
        );
        assert_eq!(
            resource_at_line(&text, line_of("\"led\"")).as_deref(),
            Some("led")
        );
        assert_eq!(resource_at_line(&text, line_of("upduino3")), None);
        assert_eq!(resource_at_line(&text, 999), None);
        assert_eq!(resource_at_line(&text, 0), None);
    }

    #[test]
    fn copies_the_boards_folder_to_check_a_board_file() {
        let tmp = tempfile::tempdir().unwrap();
        let (project, scratch) = (tmp.path().join("p"), tmp.path().join("check"));
        std::fs::create_dir_all(project.join("boards")).unwrap();
        std::fs::write(project.join("boards/other.json"), "{}").unwrap();
        std::fs::write(project.join("boards/mine.json"), "old").unwrap();
        std::fs::create_dir_all(&scratch).unwrap();
        std::fs::write(scratch.join("stale.json"), "{}").unwrap();
        board_check_folder(&project, &scratch, "mine", "new").unwrap();
        assert_eq!(
            std::fs::read_to_string(scratch.join("mine.json")).unwrap(),
            "new"
        );
        assert_eq!(
            std::fs::read_to_string(scratch.join("other.json")).unwrap(),
            "{}"
        );
        // The last check's files are gone, and the project's are untouched.
        assert!(!scratch.join("stale.json").exists());
        assert_eq!(
            std::fs::read_to_string(project.join("boards/mine.json")).unwrap(),
            "old"
        );
        // A project without a boards folder yet.
        let bare = tmp.path().join("bare");
        std::fs::create_dir_all(&bare).unwrap();
        board_check_folder(&bare, &scratch, "mine", "new").unwrap();
        assert!(!scratch.join("other.json").exists());
    }

    #[test]
    fn writes_board_files() {
        use serde_json::json;
        let fields = |v: serde_json::Value| v.as_object().unwrap().clone();
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join("boards/icesugar-1-5.json");
        // A new patch: $schema first, the folder created.
        let saved = save_board_file(
            tmp.path(),
            "icesugar-1-5",
            None,
            &fields(json!({"base": "icesugar-1-5", "resources": {"led_r": null}})),
            false,
        )
        .unwrap();
        assert_eq!(saved, BoardFileSaved::Written);
        let text = std::fs::read_to_string(&file).unwrap();
        assert!(text.starts_with(
            "{\n  \"$schema\": \"https://www.openlogix.org/schemas/logix-board-v1.json\""
        ));
        assert!(text.ends_with("}\n"));
        // Fields Logix IDE doesn't set stay, in their place.
        std::fs::write(
            &file,
            r#"{"$schema": "x", "base": "icesugar-1-5", "user_notes": "Mine.", "resources": {}}"#,
        )
        .unwrap();
        save_board_file(
            tmp.path(),
            "icesugar-1-5",
            None,
            &fields(json!({"resources": {"pmod_x": {"type": "pmod"}}})),
            false,
        )
        .unwrap();
        let doc: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
        let keys: Vec<_> = doc.as_object().unwrap().keys().cloned().collect();
        assert_eq!(keys, ["$schema", "base", "user_notes", "resources"]);
        // Save as New starts from the board's file, and won't overwrite.
        save_board_file(
            tmp.path(),
            "my-sugar",
            Some("icesugar-1-5"),
            &fields(json!({"name": "My Sugar"})),
            true,
        )
        .unwrap();
        let mine = std::fs::read_to_string(tmp.path().join("boards/my-sugar.json")).unwrap();
        assert!(mine.contains("Mine.") && mine.contains("My Sugar"));
        assert!(save_board_file(tmp.path(), "my-sugar", None, &fields(json!({})), true).is_err());
        assert!(save_board_file(tmp.path(), "My Board", None, &fields(json!({})), false).is_err());
        // A patch left with nothing to say is deleted.
        std::fs::write(
            &file,
            r#"{"$schema": "x", "base": "icesugar-1-5", "resources": {"a": null}}"#,
        )
        .unwrap();
        let saved = save_board_file(
            tmp.path(),
            "icesugar-1-5",
            None,
            &fields(json!({"resources": {}})),
            false,
        )
        .unwrap();
        assert_eq!(saved, BoardFileSaved::Deleted);
        assert!(!file.exists());
        // A file that isn't JSON isn't touched.
        std::fs::write(&file, "{ // a comment").unwrap();
        assert!(
            save_board_file(tmp.path(), "icesugar-1-5", None, &fields(json!({})), false).is_err()
        );
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "{ // a comment");
    }
}

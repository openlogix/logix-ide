//! Logix IDE's examples: the `logix-ide-examples` package its remote config
//! names, which setup downloads and unpacks in the data folder (`examples/`,
//! made from this repo's `examples/` folder by `scripts/pack-examples.py`):
//! `<board>/<name>/`, each a Logix IDE project (its files and a
//! `logix-ide.toml` with the board, a one-line `summary` and optional
//! `notes`). The tests read the repo's own folder. Plain Rust, no Tauri.

use std::path::{Path, PathBuf};
use std::sync::RwLock;

use anyhow::{bail, Context, Result};
use serde::Serialize;

/// The unpacked examples, once setup has them.
static ROOT: RwLock<Option<PathBuf>> = RwLock::new(None);

/// Uses the examples in `dir` (setup, after the package is in place).
pub fn set_root(dir: &Path) {
    *ROOT.write().unwrap() = Some(dir.to_path_buf());
}

/// The examples folder: the downloaded package, or for tests the repo's
/// own `examples/`.
fn root() -> Option<PathBuf> {
    if let Some(dir) = ROOT.read().unwrap().clone() {
        return Some(dir);
    }
    if cfg!(test) {
        return Some(Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples"));
    }
    None
}

/// The subfolders of `dir`, sorted, hidden ones left out.
fn subdirs(dir: &Path) -> Vec<PathBuf> {
    let mut list: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir() && !file_name(p).starts_with('.'))
        .collect();
    list.sort();
    list
}

fn file_name(p: &Path) -> String {
    p.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// The board of new projects until the user chooses one: the iCESugar v1.5
/// (a tie-break; the website repo's CLAUDE.md, Canonical board).
pub const DEFAULT_BOARD: &str = "icesugar-1-5";

/// Each catalog board's Bare Minimum, generated (`generate.rs`) like its
/// blinky: `examples/<board>/bare-minimum/`, the board's pins and a design
/// that does nothing yet. Not listed among the examples: the Examples
/// dialog shows it first for every board.
pub const BARE_MINIMUM: &str = "bare-minimum";

/// `main.v` for a board without a Bare Minimum (one the catalog doesn't
/// have): an empty design, which builds.
pub const EMPTY_MAIN: &str = "\
// The top module must be named 'main'.
//
// There's no Bare Minimum for this board to take its pins from. Add ports
// here, and a pin file (File > New File...) that assigns them to the
// FPGA's pins, in the format the board uses (such as a .pcf file for
// iCE40 boards). See the board's documentation for the pins.

module main;

  // Your design goes here.

endmodule
";

/// The examples Logix IDE offers, and how many others were hidden.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExampleList {
    pub examples: Vec<Example>,
    /// Examples left out because Logix Engine doesn't support their board.
    pub hidden: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Example {
    pub board: String,
    pub name: String,
    /// What it does, in one line (`summary` in its `logix-ide.toml`).
    pub summary: String,
    /// More about it, a line each, such as that it wasn't tried on the
    /// board yet (`notes`; empty when it has none).
    pub notes: Vec<String>,
}

/// Every example, sorted by board then name (none before setup has them).
pub fn all() -> Vec<Example> {
    let Some(root) = root() else {
        return Vec::new();
    };
    let mut list = Vec::new();
    for board in subdirs(&root) {
        for example in subdirs(&board)
            .into_iter()
            .filter(|d| !d.ends_with(BARE_MINIMUM))
        {
            let settings = std::fs::read_to_string(example.join(crate::project::SETTINGS_FILE))
                .ok()
                .and_then(|t| t.parse::<toml_edit::DocumentMut>().ok());
            let summary = settings
                .as_ref()
                .and_then(|d| d.get("summary")?.as_str().map(String::from))
                .unwrap_or_default();
            let notes = settings
                .as_ref()
                .and_then(|d| d.get("notes")?.as_array().cloned())
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            list.push(Example {
                board: file_name(&board),
                name: file_name(&example),
                summary,
                notes,
            });
        }
    }
    list.sort_by(|a, b| (&a.board, &a.name).cmp(&(&b.board, &b.name)));
    list
}

/// A plain name (a board ID or an example's name), never a path.
fn plain(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('.') && !name.contains(['/', '\\'])
}

/// Whether `board` has a Bare Minimum.
pub fn has_bare_minimum(board: &str) -> bool {
    plain(board) && root().is_some_and(|r| r.join(board).join(BARE_MINIMUM).is_dir())
}

/// The boards with a Bare Minimum, sorted (for tests).
#[cfg(test)]
pub fn bare_minimum_boards() -> Vec<String> {
    subdirs(&root().unwrap())
        .into_iter()
        .filter(|b| b.join(BARE_MINIMUM).is_dir())
        .map(|b| file_name(&b))
        .collect()
}

/// Writes an example's files into `dst` (replaced) and returns it, so it
/// can be loaded as a project and its other files copied on save.
pub fn write(board: &str, name: &str, dst: &Path) -> Result<PathBuf> {
    let Some(root) = root() else {
        bail!("the examples aren't downloaded yet");
    };
    let example = root.join(board).join(name);
    if !plain(board) || !plain(name) || !example.is_dir() {
        bail!("there's no example {board}/{name}");
    }
    if dst.exists() {
        std::fs::remove_dir_all(dst).with_context(|| format!("can't remove {}", dst.display()))?;
    }
    copy_dir(&example, dst)?;
    Ok(dst.to_path_buf())
}

/// Copies `src`'s files, and its subfolders' (such as `boards/`), into
/// `dst`.
pub(crate) fn copy_dir(src: &Path, dst: &Path) -> Result<()> {
    std::fs::create_dir_all(dst).with_context(|| format!("can't create {}", dst.display()))?;
    for entry in std::fs::read_dir(src).with_context(|| format!("can't read {}", src.display()))? {
        let path = entry?.path();
        let to = dst.join(path.file_name().expect("a named entry"));
        if path.is_dir() {
            copy_dir(&path, &to)?;
        } else {
            std::fs::copy(&path, &to).with_context(|| format!("can't write {}", to.display()))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project;

    /// Lines fit left of the editor's vertical line, and Auto Format, whose
    /// default is the same, doesn't wrap them (`spec/examples/COMMON.md`).
    #[test]
    fn verilog_lines_have_at_most_80_characters() {
        let mut long = Vec::new();
        for board in std::fs::read_dir(root().unwrap()).unwrap().flatten() {
            let Ok(examples) = std::fs::read_dir(board.path()) else {
                continue;
            };
            for example in examples.flatten() {
                let Ok(files) = std::fs::read_dir(example.path()) else {
                    continue;
                };
                for file in files.flatten() {
                    let name = file.file_name().into_string().unwrap();
                    // usb_serial.v holds another project's code, unchanged.
                    if !project::is_hdl_source(&name) || name == "usb_serial.v" {
                        continue;
                    }
                    let text = std::fs::read_to_string(file.path()).unwrap();
                    for (i, line) in text.lines().enumerate() {
                        if line.chars().count() > 80 {
                            long.push(format!("{}:{}", file.path().display(), i + 1));
                        }
                    }
                }
            }
        }
        assert!(long.is_empty(), "{long:#?}");
    }

    #[test]
    fn lists_the_examples_with_summaries_and_notes() {
        let list = all();
        assert!(list.len() > 100, "{}", list.len());
        let blinky = list
            .iter()
            .find(|e| e.board == DEFAULT_BOARD && e.name == "blinky")
            .unwrap();
        assert_eq!(
            blinky.summary,
            "Blinks the RGB LED in green about once a second."
        );
        // Its note, from the RGB LED's user_notes (older batches light blue).
        assert_eq!(blinky.notes.len(), 1);
        assert!(blinky.notes[0].contains("so the LED blinks blue"));
        // Every example has a one-line summary; qualifiers are notes.
        assert!(list
            .iter()
            .all(|e| !e.summary.is_empty() && !e.summary.contains('\n')));
        assert!(list.iter().all(|e| !e.summary.contains("(untested)")));
        let primer = list
            .iter()
            .find(|e| e.board == "sipeed-tang-primer-20k-lite" && e.name == "blinky")
            .unwrap();
        assert_eq!(primer.notes, ["Not yet tried on the board."]);
        // Bare Minimum isn't an example, but every catalog board has one.
        assert!(list.iter().all(|e| e.name != BARE_MINIMUM));
        assert!(has_bare_minimum(DEFAULT_BOARD));
        assert!(!has_bare_minimum("no-such-board"));
        assert!(bare_minimum_boards().len() >= 81);
    }

    /// No "template" examples (Apio's starting projects): Bare Minimum is
    /// the starting point for every board.
    #[test]
    fn no_template_examples() {
        assert!(all().iter().all(|e| e.name != "template"));
    }

    /// Boards whose one FTDI channel both programs them and is their serial
    /// port lose the port after an upload (on Windows, or on Linux too), so
    /// they get no example that needs it (spec/examples/COMMON.md).
    #[test]
    fn no_serial_examples_on_boards_that_lose_the_port() {
        let boards = [
            "icepi-zero",
            "ulx3s-12f",
            "ulx3s-25f",
            "ulx3s-45f",
            "ulx3s-85f",
            "upduino3",
            "upduino31",
            "vsdsquadron-fm",
        ];
        let names = [
            "serial",
            "serial-plot",
            "random-dice",
            "mandelbrot",
            "sd-card",
            "debugger-demo",
            "forth-engine",
        ];
        for e in all() {
            assert!(
                !(boards.contains(&e.board.as_str()) && names.contains(&e.name.as_str())),
                "{}/{}",
                e.board,
                e.name
            );
        }
    }

    /// `serial` and `serial-plot` need the same from a board, its serial port,
    /// so a board has both or neither (the user's rule, 2026-12-27).
    /// `random-dice` is on every one of them too (the user's request,
    /// 2026-12-28), and so is `mandelbrot`, the Multiplier Wizard's example,
    /// but on two whose FPGAs have no DSP blocks: a multiplier built in logic
    /// is too slow for the Alchitry Cu's 100 MHz clock, and too large for the
    /// Tang Nano.
    #[test]
    fn serial_and_serial_plot_are_on_the_same_boards() {
        let boards = |name: &str| {
            let mut found: Vec<String> = all()
                .into_iter()
                .filter(|e| e.name == name)
                .map(|e| e.board)
                .collect();
            found.sort();
            found
        };
        assert_eq!(boards("serial"), boards("serial-plot"));
        assert_eq!(boards("serial"), boards("random-dice"));
        let mut multiplier_fits = boards("serial");
        multiplier_fits.retain(|b| b != "alchitry-cu" && b != "sipeed-tang-nano");
        assert_eq!(multiplier_fits, boards("mandelbrot"));
    }

    /// `sd-card` only reads the card, never writes to it (the user's decision,
    /// 2026-12-28): its module has no write input at all.
    #[test]
    fn sd_card_never_writes() {
        let list: Vec<_> = all().into_iter().filter(|e| e.name == "sd-card").collect();
        assert!(list.len() >= 9, "{}", list.len());
        for e in list {
            let file = root().unwrap().join(&e.board).join("sd-card/wizards.sv");
            let text = std::fs::read_to_string(&file).unwrap();
            assert!(text.contains("\"access\": \"read\""), "{}", e.board);
        }
    }

    /// `internal-oscillator` is where the FPGA has an oscillator the Wizard
    /// can use: not on iCE40 HX and LP (`spec/examples/internal-oscillator.md`).
    #[test]
    fn internal_oscillator_has_its_wizard_module() {
        let list: Vec<_> = all()
            .into_iter()
            .filter(|e| e.name == "internal-oscillator")
            .collect();
        assert!(list.len() >= 71, "{}", list.len());
        assert!(list.iter().all(|e| e.board != "alhambra-ii"));
        for e in list {
            let file = root()
                .unwrap()
                .join(&e.board)
                .join(&e.name)
                .join("wizards.sv");
            let text = std::fs::read_to_string(file).unwrap();
            assert!(text.contains("\"wizard\": \"oscillator\""), "{}", e.board);
        }
    }

    /// Every Bare Minimum opens as a Logix IDE project with its board.
    #[test]
    fn every_bare_minimum_is_a_project() {
        let tmp = tempfile::tempdir().unwrap();
        for board in bare_minimum_boards() {
            let dir = write(&board, BARE_MINIMUM, &tmp.path().join("bare")).unwrap();
            let loaded = project::load(&dir).unwrap_or_else(|err| panic!("{board}: {err:#}"));
            assert_eq!(loaded.board.as_deref(), Some(board.as_str()));
            assert_eq!(loaded.files[0].name, project::MAIN_FILE);
        }
    }

    /// Every example opens as a Logix IDE project with its board.
    #[test]
    fn every_example_is_a_project() {
        let tmp = tempfile::tempdir().unwrap();
        for e in all() {
            let dir = write(&e.board, &e.name, &tmp.path().join("example")).unwrap();
            let loaded =
                project::load(&dir).unwrap_or_else(|err| panic!("{}/{}: {err:#}", e.board, e.name));
            assert_eq!(loaded.board.as_deref(), Some(e.board.as_str()));
            assert!(project::MAIN_FILES.contains(&loaded.files[0].name.as_str()));
        }
        assert!(write("alhambra-ii", "nope", &tmp.path().join("x")).is_err());
        assert!(write("..", "examples", &tmp.path().join("x")).is_err());
        assert!(!has_bare_minimum("../examples/alhambra-ii"));
    }

    /// Every example's board is one of Logix Engine's (as in the fake
    /// backend's catalog, from the engine's get_catalog).
    #[test]
    fn every_board_is_an_engine_board() {
        let text = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../ui/e2e/fixtures/catalog.json"
        ))
        .unwrap();
        let catalog: serde_json::Value = serde_json::from_str(&text).unwrap();
        let boards: Vec<&str> = catalog["boards"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|b| b["id"].as_str())
            .collect();
        for e in all() {
            assert!(boards.contains(&e.board.as_str()), "{}", e.board);
        }
    }
}

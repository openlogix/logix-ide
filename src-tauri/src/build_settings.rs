//! The project's build settings, which people edit in Project > Project
//! Settings… (`ui/src/lib/ProjectSettings.svelte`) and the project file
//! (`logix-ide.toml`) keeps: the clock check and the clocks' targets
//! (`[clocks]`), the build's options (`[build]`), Auto Format's style
//! (`[format]`), the macros (`[macros]`) and flags that only people who
//! write the file see (`[experimental]`). Logix Engine takes them as request fields
//! (`engine_build_fields`, `defines`), never the file.
//!
//! ```toml
//! [clocks]
//! check = true
//!
//! [clocks.targets]
//! pix_clk = { mhz = 48, margin = 10 }
//!
//! [build]
//! dsp = true
//! warnings_as_errors = true
//! verbose_synthesis = true
//! verbose_pnr = true
//!
//! [format]
//! indentation = 4
//! line_length = 120
//!
//! [macros]
//! WIDTH = "8"
//! USE_PLL = ""
//! ```
//!
//! Only what differs from the defaults is in the file. It may be edited by
//! hand or by an AI agent, so reading takes what it can, and names the
//! first value that isn't right (`problem`), which stops the next build
//! rather than being ignored.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use toml_edit::{DocumentMut, Item, Table};

/// A clock's target, by its name in Logix Engine's `clocks_summary`. A
/// value left out is the engine's: the speed it knows the clock has, and
/// its default margin.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ClockTarget {
    pub mhz: Option<f64>,
    /// In percent.
    pub margin: Option<f64>,
}

/// The longest line the examples and the Wizards' modules have, so Auto
/// Format leaves them as they are.
const DEFAULT_LINE_LENGTH: u32 = 80;

/// Temporary flags for testing, diagnostics and fallbacks. People add them
/// to the file by hand, as Open Logix tells them to: Project Settings
/// doesn't show them, and leaves them as they are.
const EXPERIMENTAL: &str = "experimental";
const DISABLE_COMPRESSION: &str = "disable_xilinx_compression";

/// A Verilog macro; an empty value defines it with no text, for `` `ifdef ``.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Macro {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BuildSettings {
    /// Fail the build when a clock is too slow (off by default).
    pub check_clocks: bool,
    pub clocks: BTreeMap<String, ClockTarget>,
    /// Multiply with DSP blocks; `None` is the FPGA's default.
    pub dsp: Option<bool>,
    /// Fail the build on any warning (off by default).
    pub warnings_as_errors: bool,
    /// Print all that synthesis, and place and route, say (off by default).
    pub verbose_synthesis: bool,
    pub verbose_pnr: bool,
    /// Upload whole Xilinx bitstreams instead of compressed ones, for a board
    /// that has trouble with them (off by default; in `[experimental]`).
    pub disable_xilinx_compression: bool,
    /// Auto Format's spaces per level, and the editor's; `None` is 2.
    pub indentation: Option<u32>,
    /// Auto Format's longest line where it can wrap it, and the editor's
    /// vertical line; `None` is `DEFAULT_LINE_LENGTH`.
    pub line_length: Option<u32>,
    /// In the file's order.
    pub macros: Vec<Macro>,
    /// The first value in the file that isn't right, for the build to
    /// report.
    pub problem: Option<String>,
}

impl BuildSettings {
    pub fn read(file: &DocumentMut) -> Self {
        let mut s = Self::default();
        let mut wrong = |what: String| {
            s.problem
                .get_or_insert(format!("{}: {what}", crate::project::SETTINGS_FILE));
        };
        let mut clocks = BTreeMap::new();
        let mut macros = Vec::new();
        let (mut check_clocks, mut dsp, mut warnings_as_errors) = (false, None, false);
        let (mut verbose_synthesis, mut verbose_pnr) = (false, false);
        let mut disable_xilinx_compression = false;
        match section(file, "clocks") {
            Ok(Some(table)) => {
                match table.get("check").map(|v| v.as_bool()) {
                    Some(Some(on)) => check_clocks = on,
                    Some(None) => wrong("check in [clocks] must be true or false.".into()),
                    None => {}
                }
                match table.get("targets").map(|v| v.as_table_like()) {
                    Some(Some(targets)) => {
                        for (name, v) in targets.iter() {
                            let Some(t) = v.as_table_like() else {
                                wrong(format!(
                                    "the target of the clock {name} must look like {{ mhz = 48, margin = 20 }}."
                                ));
                                continue;
                            };
                            let mut number = |key: &str| {
                                let v = t.get(key)?;
                                let n = v.as_float().or(v.as_integer().map(|i| i as f64));
                                if n.is_none() {
                                    wrong(format!(
                                        "{key} of the clock {name} in [clocks.targets] must be a number."
                                    ));
                                }
                                n
                            };
                            let target = ClockTarget {
                                mhz: number("mhz"),
                                margin: number("margin"),
                            };
                            clocks.insert(name.to_string(), target);
                        }
                    }
                    Some(None) => wrong("[clocks.targets] must be a table.".into()),
                    None => {}
                }
            }
            Ok(None) => {}
            Err(e) => wrong(e),
        }
        match section(file, "build") {
            Ok(Some(table)) => {
                let mut switch = |key: &str| {
                    let on = table.get(key)?.as_bool();
                    if on.is_none() {
                        wrong(format!("{key} in [build] must be true or false."));
                    }
                    on
                };
                dsp = switch("dsp");
                warnings_as_errors = switch("warnings_as_errors").unwrap_or(false);
                verbose_synthesis = switch("verbose_synthesis").unwrap_or(false);
                verbose_pnr = switch("verbose_pnr").unwrap_or(false);
            }
            Ok(None) => {}
            Err(e) => wrong(e),
        }
        match section(file, EXPERIMENTAL) {
            Ok(Some(table)) => match table.get(DISABLE_COMPRESSION).map(|v| v.as_bool()) {
                Some(Some(on)) => disable_xilinx_compression = on,
                Some(None) => wrong(format!(
                    "{DISABLE_COMPRESSION} in [{EXPERIMENTAL}] must be true or false."
                )),
                None => {}
            },
            Ok(None) => {}
            Err(e) => wrong(e),
        }
        let (mut indentation, mut line_length) = (None, None);
        match section(file, "format") {
            Ok(Some(table)) => {
                let mut number = |key: &str, range: std::ops::RangeInclusive<i64>| {
                    let v = table.get(key)?;
                    let n = v.as_integer().filter(|n| range.contains(n));
                    if n.is_none() {
                        wrong(format!(
                            "{key} in [format] must be a whole number from {} to {}.",
                            range.start(),
                            range.end()
                        ));
                    }
                    n.map(|n| n as u32)
                };
                indentation = number("indentation", 1..=8);
                line_length = number("line_length", 40..=400);
            }
            Ok(None) => {}
            Err(e) => wrong(e),
        }
        match section(file, "macros") {
            Ok(Some(table)) => {
                for (name, v) in table.iter() {
                    // A number is as good as its text.
                    let value = v
                        .as_str()
                        .map(String::from)
                        .or(v.as_integer().map(|i| i.to_string()));
                    match value {
                        Some(value) => macros.push(Macro {
                            name: name.to_string(),
                            value,
                        }),
                        None => wrong(format!(
                            "the macro {name} in [macros] must be text, such as {name} = \"8\"."
                        )),
                    }
                }
            }
            Ok(None) => {}
            Err(e) => wrong(e),
        }
        BuildSettings {
            check_clocks,
            clocks,
            dsp,
            warnings_as_errors,
            verbose_synthesis,
            verbose_pnr,
            disable_xilinx_compression,
            indentation,
            line_length,
            macros,
            problem: s.problem,
        }
    }

    /// Writes them into the project file, which keeps its comments, layout
    /// and other values. Nothing changes when the file already says the
    /// same.
    pub fn write(&self, file: &mut DocumentMut) {
        if *self == Self::read(file) {
            return;
        }
        let clocks = table(file, "clocks");
        if self.check_clocks {
            set(clocks, "check", true.into());
        } else {
            clocks.remove("check");
        }
        let targets: Vec<(&String, &ClockTarget)> = self
            .clocks
            .iter()
            .filter(|(_, t)| **t != ClockTarget::default())
            .collect();
        if targets.is_empty() {
            clocks.remove("targets");
        } else {
            if clocks
                .get("targets")
                .and_then(|t| t.as_table_like())
                .is_none()
            {
                clocks.insert("targets", Item::Table(Table::new()));
            }
            let list = clocks
                .get_mut("targets")
                .and_then(|t| t.as_table_like_mut())
                .unwrap();
            let gone: Vec<String> = list
                .iter()
                .map(|(k, _)| k.to_string())
                .filter(|k| !targets.iter().any(|(name, _)| *name == k))
                .collect();
            for name in gone {
                list.remove(&name);
            }
            for (name, target) in targets {
                if list.get(name).and_then(|t| t.as_table_like()).is_none() {
                    list.insert(name, toml_edit::value(toml_edit::InlineTable::new()));
                }
                let entry = list.get_mut(name).unwrap().as_table_like_mut().unwrap();
                for (key, n) in [("mhz", target.mhz), ("margin", target.margin)] {
                    match n {
                        Some(n) => set(entry, key, number(n)),
                        None => {
                            entry.remove(key);
                        }
                    }
                }
                if let Some(inline) = list.get_mut(name).and_then(|t| t.as_inline_table_mut()) {
                    inline.fmt();
                }
            }
        }
        let build = table(file, "build");
        match self.dsp {
            Some(on) => set(build, "dsp", on.into()),
            None => {
                build.remove("dsp");
            }
        }
        for (key, on) in self.build_switches() {
            if on {
                set(build, key, true.into());
            } else {
                build.remove(key);
            }
        }
        let format = table(file, "format");
        for (key, n) in [
            ("indentation", self.indentation),
            ("line_length", self.line_length),
        ] {
            match n {
                Some(n) => set(format, key, i64::from(n).into()),
                None => {
                    format.remove(key);
                }
            }
        }
        let macros = table(file, "macros");
        let gone: Vec<String> = macros
            .iter()
            .map(|(k, _)| k.to_string())
            .filter(|k| !self.macros.iter().any(|m| m.name == *k))
            .collect();
        for name in gone {
            macros.remove(&name);
        }
        for m in &self.macros {
            let same = macros
                .get(&m.name)
                .and_then(|v| v.as_integer())
                .is_some_and(|i| i.to_string() == m.value);
            if !same {
                set(macros, &m.name, m.value.as_str().into());
            }
        }
        // In the list's order, each with its comments.
        let order: Vec<String> = macros.iter().map(|(k, _)| k.to_string()).collect();
        if let Some(table) = file["macros"].as_table_mut() {
            if !order.iter().eq(self.macros.iter().map(|m| &m.name)) {
                for m in &self.macros {
                    if let Some((key, item)) = table.remove_entry(&m.name) {
                        table.insert_formatted(&key, item);
                    }
                }
            }
        }
        // Only people add or remove an experimental flag; a wrong value goes,
        // as elsewhere.
        if self.disable_xilinx_compression {
            set(table(file, EXPERIMENTAL), DISABLE_COMPRESSION, true.into());
        } else if let Some(flags) = file.get_mut(EXPERIMENTAL) {
            match flags.as_table_like_mut() {
                Some(flags) => {
                    if flags
                        .get(DISABLE_COMPRESSION)
                        .is_some_and(|v| v.as_bool().is_none())
                    {
                        flags.remove(DISABLE_COMPRESSION);
                    }
                }
                None => {
                    file.remove(EXPERIMENTAL);
                }
            }
        }
        for name in ["clocks", "build", "format", "macros"] {
            if file[name].as_table_like().is_some_and(|t| t.is_empty()) {
                file.remove(name);
            }
        }
    }

    /// Logix Engine's `defines`, for every tool that reads the design.
    pub fn defines(&self) -> Value {
        self.macros
            .iter()
            .map(|m| (m.name.clone(), json!(m.value)))
            .collect::<serde_json::Map<_, _>>()
            .into()
    }

    /// `format`'s `verible_options`.
    pub fn verible_options(&self) -> Vec<String> {
        let mut options = Vec::new();
        if let Some(n) = self.indentation {
            options.push(format!("--indentation_spaces={n}"));
            // The ports and wrapped lines, 4 spaces in unless the levels
            // are wider.
            if n > 4 {
                options.push(format!("--wrap_spaces={n}"));
            }
        }
        // Always: Verible's own default is 100.
        let length = self.line_length.unwrap_or(DEFAULT_LINE_LENGTH);
        options.push(format!("--column_limit={length}"));
        options
    }

    /// The options of `[build]` that are off by default, by their name in
    /// the file, which is the engine's too.
    fn build_switches(&self) -> [(&'static str, bool); 3] {
        [
            ("warnings_as_errors", self.warnings_as_errors),
            ("verbose_synthesis", self.verbose_synthesis),
            ("verbose_pnr", self.verbose_pnr),
        ]
    }

    /// Adds `build`'s own fields to its request, those that aren't the
    /// engine's defaults.
    pub fn add_to_build(&self, args: &mut Value) {
        if self.check_clocks {
            args["check_clocks"] = json!(true);
        }
        if !self.clocks.is_empty() {
            let mut clocks = serde_json::Map::new();
            for (name, t) in &self.clocks {
                let mut target = serde_json::Map::new();
                if let Some(mhz) = t.mhz {
                    target.insert("mhz".into(), json!(mhz));
                }
                if let Some(margin) = t.margin {
                    target.insert("margin_percent".into(), json!(margin));
                }
                clocks.insert(name.clone(), target.into());
            }
            args["clocks"] = clocks.into();
        }
        if let Some(dsp) = self.dsp {
            args["use_dsp"] = json!(dsp);
        }
        for (key, on) in self.build_switches() {
            if on {
                args[key] = json!(true);
            }
        }
        // The engine ignores it for FPGAs whose files it doesn't compress.
        if self.disable_xilinx_compression {
            args["disable_compression"] = json!(true);
        }
    }
}

/// The table `name` of the project file, or what's wrong with it.
fn section<'a>(
    file: &'a DocumentMut,
    name: &str,
) -> Result<Option<&'a dyn toml_edit::TableLike>, String> {
    match file.get(name) {
        None => Ok(None),
        Some(item) => match item.as_table_like() {
            Some(t) => Ok(Some(t)),
            None => Err(format!("[{name}] must be a table.")),
        },
    }
}

/// The table `name`, made when it isn't there (or isn't a table).
fn table<'a>(file: &'a mut DocumentMut, name: &str) -> &'a mut dyn toml_edit::TableLike {
    if file.get(name).and_then(|i| i.as_table_like()).is_none() {
        let mut t = Table::new();
        // No empty [clocks] line above [clocks.targets].
        t.set_implicit(true);
        file.insert(name, Item::Table(t));
    }
    file[name].as_table_like_mut().unwrap()
}

/// Sets a value, keeping the comment beside the one it replaces, and one
/// that's already the same as it is.
fn set(table: &mut dyn toml_edit::TableLike, key: &str, mut new: toml_edit::Value) {
    if let Some(old) = table.get(key).and_then(|v| v.as_value()) {
        let plain = |v: &toml_edit::Value| v.clone().decorated("", "").to_string();
        let as_number = |v: &toml_edit::Value| v.as_float().or(v.as_integer().map(|i| i as f64));
        if plain(old) == plain(&new) || as_number(old).is_some_and(|n| as_number(&new) == Some(n)) {
            return;
        }
        *new.decor_mut() = old.decor().clone();
    }
    table.insert(key, Item::Value(new));
}

/// 48, not 48.0.
fn number(n: f64) -> toml_edit::Value {
    if n.fract() == 0.0 && n.abs() < 1e15 {
        (n as i64).into()
    } else {
        n.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(text: &str) -> BuildSettings {
        BuildSettings::read(&text.parse().unwrap())
    }

    fn write(settings: &BuildSettings, text: &str) -> String {
        let mut file: DocumentMut = text.parse().unwrap();
        settings.write(&mut file);
        file.to_string()
    }

    fn sample() -> BuildSettings {
        BuildSettings {
            check_clocks: true,
            clocks: BTreeMap::from([
                (
                    "pix_clk".into(),
                    ClockTarget {
                        mhz: Some(48.0),
                        margin: Some(10.0),
                    },
                ),
                (
                    "div[1]".into(),
                    ClockTarget {
                        mhz: Some(25.175),
                        margin: None,
                    },
                ),
            ]),
            dsp: Some(true),
            warnings_as_errors: true,
            verbose_synthesis: true,
            verbose_pnr: false,
            disable_xilinx_compression: true,
            indentation: Some(4),
            line_length: Some(120),
            macros: vec![
                Macro {
                    name: "WIDTH".into(),
                    value: "8".into(),
                },
                Macro {
                    name: "USE_PLL".into(),
                    value: "".into(),
                },
            ],
            problem: None,
        }
    }

    const SAMPLE: &str = r#"board = "icesugar-1-5"

[clocks]
check = true

[clocks.targets]
"div[1]" = { mhz = 25.175 }
pix_clk = { mhz = 48, margin = 10 }

[build]
dsp = true
warnings_as_errors = true
verbose_synthesis = true

[format]
indentation = 4
line_length = 120

[macros]
WIDTH = "8"
USE_PLL = ""

[experimental]
disable_xilinx_compression = true
"#;

    #[test]
    fn writes_and_reads_every_setting() {
        assert_eq!(write(&sample(), "board = \"icesugar-1-5\"\n"), SAMPLE);
        assert_eq!(read(SAMPLE), sample());
        // Back to the defaults: nothing left but the experimental flags.
        assert_eq!(
            write(&BuildSettings::default(), SAMPLE),
            "board = \"icesugar-1-5\"\n\n[experimental]\ndisable_xilinx_compression = true\n"
        );
        // Another order of the macros, each with its comments.
        let mut swapped = sample();
        swapped.macros.reverse();
        assert_eq!(
            write(
                &swapped,
                "[macros]\n# The bus.\nWIDTH = \"8\" # Bits.\nUSE_PLL = \"\"\n"
            )
            .split_once("[macros]\n")
            .unwrap()
            .1,
            "USE_PLL = \"\"\n# The bus.\nWIDTH = \"8\" # Bits.\n\n[clocks]\ncheck = true\n\n[clocks.targets]\n\"div[1]\" = { mhz = 25.175 }\npix_clk = { mhz = 48, margin = 10 }\n\n[build]\ndsp = true\nwarnings_as_errors = true\nverbose_synthesis = true\n\n[format]\nindentation = 4\nline_length = 120\n\n[experimental]\ndisable_xilinx_compression = true\n"
        );
        // Targets alone need no [clocks] line.
        let targets = BuildSettings {
            check_clocks: false,
            dsp: None,
            warnings_as_errors: false,
            verbose_synthesis: false,
            disable_xilinx_compression: false,
            indentation: None,
            line_length: None,
            macros: vec![],
            ..sample()
        };
        let text = write(&targets, "");
        assert!(text.starts_with("[clocks.targets]\n"), "{text}");
        assert_eq!(read(&text), targets);
    }

    #[test]
    fn keeps_what_people_wrote() {
        let text = r#"# Mine.
board = "b"

[clocks]
check = true # always

[clocks.targets]
# From the monitor's data sheet.
pix_clk = { mhz = 48.0, margin = 12 } # pixels
old = { mhz = 1 }

[macros]
WIDTH = 8 # bits
"#;
        let mut s = read(text);
        assert_eq!(s.macros[0].value, "8");
        assert_eq!(s.clocks["pix_clk"].margin, Some(12.0));
        // The same settings: the same text.
        assert_eq!(write(&s, text), text);
        s.clocks.remove("old");
        s.clocks.get_mut("pix_clk").unwrap().margin = Some(30.0);
        let out = write(&s, text);
        assert!(
            out.contains("# From the monitor's data sheet.\npix_clk"),
            "{out}"
        );
        assert!(out.contains("margin = 30 } # pixels"), "{out}");
        assert!(out.contains("check = true # always"), "{out}");
        assert!(out.contains("WIDTH = 8 # bits"), "{out}");
        assert!(!out.contains("old"), "{out}");
        assert_eq!(read(&out), s);
    }

    #[test]
    fn names_the_first_wrong_value_and_leaves_the_file_alone() {
        for (text, what) in [
            ("[clocks]\ncheck = \"yes\"\n", "check in [clocks]"),
            ("clocks = 3\n", "[clocks] must be a table"),
            ("experimental = 3\n", "[experimental] must be a table"),
            (
                "[clocks.targets]\nclk = 48\n",
                "the target of the clock clk",
            ),
            (
                "[clocks.targets]\nclk = { mhz = \"48\" }\n",
                "mhz of the clock clk",
            ),
            ("[build]\ndsp = 1\n", "dsp in [build]"),
            (
                "[experimental]\ndisable_xilinx_compression = \"yes\"\n",
                "disable_xilinx_compression in [experimental] must be true or false",
            ),
            ("[macros]\nW = true\n", "the macro W"),
        ] {
            let s = read(text);
            let problem = s.problem.clone().unwrap();
            assert!(problem.starts_with("logix-ide.toml: "), "{problem}");
            assert!(problem.contains(what), "{problem}");
            assert_eq!(write(&s, text), text);
        }
    }

    #[test]
    fn keeps_the_experimental_flags_people_wrote() {
        for value in ["true", "false"] {
            let line = format!("disable_xilinx_compression = {value} # for the lab");
            let flags = format!("# Mine.\n[experimental]\n{line}\nlater_flag = 3\n");
            let text = format!("{flags}\n[build]\ndsp = true\n");
            let mut s = read(&text);
            assert_eq!(s.disable_xilinx_compression, value == "true");
            // As Project Settings changes the others.
            s.dsp = None;
            s.verbose_pnr = true;
            assert_eq!(
                write(&s, &text),
                format!("{flags}\n[build]\nverbose_pnr = true\n")
            );
        }
    }

    #[test]
    fn sends_the_engine_only_what_differs() {
        let mut args = json!({});
        BuildSettings::default().add_to_build(&mut args);
        assert_eq!(args, json!({}));
        assert_eq!(BuildSettings::default().defines(), json!({}));
        sample().add_to_build(&mut args);
        assert_eq!(
            args,
            json!({"check_clocks": true, "use_dsp": true, "warnings_as_errors": true, "verbose_synthesis": true, "disable_compression": true, "clocks": {
                "pix_clk": {"mhz": 48.0, "margin_percent": 10.0}, "div[1]": {"mhz": 25.175}}})
        );
        assert_eq!(sample().defines(), json!({"WIDTH": "8", "USE_PLL": ""}));
        assert_eq!(
            BuildSettings::default().verible_options(),
            ["--column_limit=80"]
        );
        assert_eq!(
            sample().verible_options(),
            ["--indentation_spaces=4", "--column_limit=120"]
        );
        let wide = BuildSettings {
            indentation: Some(8),
            ..Default::default()
        };
        assert_eq!(
            wide.verible_options(),
            [
                "--indentation_spaces=8",
                "--wrap_spaces=8",
                "--column_limit=80"
            ]
        );
    }

    #[test]
    fn refuses_a_style_out_of_range() {
        for (text, wrong) in [
            (
                "indentation = 0",
                "indentation in [format] must be a whole number from 1 to 8.",
            ),
            (
                "indentation = \"4\"",
                "indentation in [format] must be a whole number from 1 to 8.",
            ),
            (
                "line_length = 10",
                "line_length in [format] must be a whole number from 40 to 400.",
            ),
        ] {
            let problem = read(&format!("[format]\n{text}\n")).problem.unwrap();
            assert!(problem.ends_with(wrong), "{problem}");
        }
    }
}

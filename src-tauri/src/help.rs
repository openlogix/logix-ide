//! The help buttons (**?**): each screen's section of the documentation,
//! opened in the browser. The UI and the engine's pages only name the
//! screen; the addresses are here, and the tests check that each section
//! exists in `docs/`, so renaming a heading can't break a button.

use serde::Deserialize;

/// The screens with a help button, as the UI names them (`HelpScreen` in
/// ui/src/lib/backend.ts), and the windows of the engine's pages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Screen {
    MainWindow,
    DebugNets,
    Debugger,
    SerialMonitor,
    BoardExplorer,
    CodeWizards,
    ConstraintFile,
    ProjectSettings,
    Examples,
    Devices,
    Settings,
    SystemInfo,
    BoardUtilization,
    Upload,
    Simulate,
    Waveforms,
    Diagram,
}

impl Screen {
    /// Its page in the docs and the section there.
    fn place(self) -> (&'static str, &'static str) {
        match self {
            Screen::MainWindow => ("using-logix", "the-window"),
            Screen::DebugNets => ("using-logix", "debug"),
            Screen::Debugger => ("using-logix", "the-debugger-window"),
            Screen::SerialMonitor => ("using-logix", "serial-monitor"),
            Screen::BoardExplorer => ("using-logix", "board-explorer"),
            Screen::CodeWizards => ("using-logix", "code-wizards"),
            Screen::ConstraintFile => ("using-logix", "pin-file"),
            Screen::ProjectSettings => ("using-logix", "project-settings"),
            Screen::Examples => ("using-logix", "boards-and-examples"),
            Screen::Devices => ("using-logix", "connected-devices"),
            Screen::Settings => ("using-logix", "settings"),
            Screen::SystemInfo => ("using-logix", "help"),
            Screen::BoardUtilization => ("using-logix", "board-utilization"),
            Screen::Upload => ("using-logix", "verify-and-upload"),
            Screen::Simulate => ("testbenches", "simulate"),
            Screen::Waveforms => ("testbenches", "simulate"),
            Screen::Diagram => ("using-logix", "diagram"),
        }
    }

    pub fn url(self) -> String {
        let (page, section) = self.place();
        format!("https://www.openlogix.org/logix-ide/{page}/#{section}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    const ALL: &[Screen] = &[
        Screen::MainWindow,
        Screen::DebugNets,
        Screen::Debugger,
        Screen::SerialMonitor,
        Screen::BoardExplorer,
        Screen::CodeWizards,
        Screen::ConstraintFile,
        Screen::ProjectSettings,
        Screen::Examples,
        Screen::Devices,
        Screen::Settings,
        Screen::SystemInfo,
        Screen::BoardUtilization,
        Screen::Upload,
        Screen::Simulate,
        Screen::Waveforms,
        Screen::Diagram,
    ];

    fn repo() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
    }

    /// A heading's address, as the docs site makes it.
    fn slug(heading: &str) -> String {
        let kept: String = heading
            .to_lowercase()
            .chars()
            .filter(|c| c.is_alphanumeric() || " -_".contains(*c))
            .collect();
        kept.split_whitespace().collect::<Vec<_>>().join("-")
    }

    #[test]
    fn every_section_is_in_the_docs() {
        for screen in ALL {
            let (page, section) = screen.place();
            let file = repo().join("docs").join(format!("{page}.md"));
            let text = std::fs::read_to_string(&file).unwrap();
            let found = text
                .lines()
                .filter_map(|l| l.strip_prefix("## ").or(l.strip_prefix("### ")))
                .any(|h| slug(h) == section);
            assert!(found, "{screen:?}: docs/{page}.md has no section {section}");
        }
    }

    #[test]
    fn every_button_names_a_screen() {
        let mut buttons = 0;
        let lib = repo().join("ui/src/lib");
        let files = std::fs::read_dir(lib).unwrap().map(|f| f.unwrap().path());
        for file in files.chain([repo().join("ui/src/App.svelte")]) {
            if file.extension().is_none_or(|e| e != "svelte") {
                continue;
            }
            let text = std::fs::read_to_string(&file).unwrap();
            // Every window with a title bar has one (the user's request).
            assert!(
                !(text.contains("role=\"dialog\"") && text.contains("<header"))
                    || text.contains("<HelpButton "),
                "{} has no help button",
                file.display()
            );
            for part in text.split("<HelpButton screen=\"").skip(1) {
                let name = part.split('"').next().unwrap();
                let screen = serde_json::from_value::<Screen>(name.into());
                assert!(screen.is_ok(), "{}: {name}", file.display());
                buttons += 1;
            }
        }
        assert!(buttons >= 16, "found only {buttons} help buttons");
    }
}

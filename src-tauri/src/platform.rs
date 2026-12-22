//! The single place that knows which OS/CPU we run on. Platform-specific
//! behavior (engine package names, data directories, file fixups, etc.)
//! lives here rather than in `cfg!(target_os)` checks elsewhere.

use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    MacosArm64,
    LinuxX86_64,
    WindowsX86_64,
}

impl Platform {
    /// Stable id used in the UI and logs.
    pub fn id(self) -> &'static str {
        match self {
            Platform::MacosArm64 => "macos-arm64",
            Platform::LinuxX86_64 => "linux-x86_64",
            Platform::WindowsX86_64 => "windows-x86_64",
        }
    }

    /// Whether the IDE is implemented for this platform: macOS ARM, Windows
    /// x64 (Milestone 3) and Linux x64 (Milestone 4, being ported).
    pub fn is_implemented(self) -> bool {
        matches!(
            self,
            Platform::MacosArm64 | Platform::WindowsX86_64 | Platform::LinuxX86_64
        )
    }

    /// Fails with a clear message if this platform isn't implemented yet.
    pub fn ensure_implemented(self) -> Result<()> {
        if !self.is_implemented() {
            bail!("This computer ({}) is not supported yet.", self.id());
        }
        Ok(())
    }

    /// The platform id Logix Engine uses in its package names and reports
    /// in `get_engine_info`.
    pub fn engine_platform_id(self) -> &'static str {
        match self {
            Platform::MacosArm64 => "darwin-arm64",
            Platform::LinuxX86_64 => "linux-x86-64",
            Platform::WindowsX86_64 => "windows-x86-64",
        }
    }

    /// Name of the engine executable inside its package.
    pub fn engine_exe_name(self) -> &'static str {
        match self {
            Platform::WindowsX86_64 => "logix-engine.exe",
            _ => "logix-engine",
        }
    }

    /// Whether the menu bar has an application menu (with About and Quit),
    /// as on macOS. Elsewhere Quit goes in the File menu.
    pub fn has_app_menu(self) -> bool {
        matches!(self, Platform::MacosArm64)
    }

    /// Per-user directory where the IDE keeps Logix Engine, its packages
    /// (the FPGA tools), settings and scratch folders: `~/.logix`, or the
    /// folder `LOGIX_IDE_HOME` names (see `data_dir_from`).
    pub fn data_dir(self) -> Result<PathBuf> {
        self.ensure_implemented()?;
        data_dir_from(std::env::var_os(HOME_VARIABLE), dirs::home_dir)
    }

    /// Opens `dir` in the system's file manager (Finder on macOS, File
    /// Explorer on Windows, the desktop's own on Linux, through xdg-open).
    pub fn reveal_folder(self, dir: &Path) -> Result<()> {
        match self {
            Platform::WindowsX86_64 => {
                // explorer.exe exits with 1 even when it opened the folder.
                let mut cmd = std::process::Command::new("explorer.exe");
                cmd.arg(dir);
                hide_console(&mut cmd);
                cmd.spawn().context("can't run 'explorer'")?;
                Ok(())
            }
            Platform::MacosArm64 => {
                let status = std::process::Command::new("/usr/bin/open")
                    .arg(dir)
                    .status()
                    .context("can't run 'open'")?;
                if !status.success() {
                    bail!("'open' failed for {}", dir.display());
                }
                Ok(())
            }
            Platform::LinuxX86_64 => xdg_open(dir.as_os_str()),
        }
    }

    /// `path` as typed in this platform's shells, so it can be pasted after
    /// `cd`: as is when that's safe, otherwise in single quotes (zsh, bash
    /// and fish on macOS and Linux), with each `'` written as `'\''`; on
    /// Windows in double quotes (cmd and PowerShell; a Windows path can't
    /// hold one).
    pub fn shell_path(self, path: &str) -> String {
        if self == Platform::WindowsX86_64 {
            let plain = |c: char| c.is_ascii_alphanumeric() || "\\/._-+,:@".contains(c);
            return if !path.is_empty() && path.chars().all(plain) {
                path.to_string()
            } else {
                format!("\"{path}\"")
            };
        }
        let plain = |c: char| c.is_ascii_alphanumeric() || "/._-+,:@%".contains(c);
        if !path.is_empty() && path.chars().all(plain) {
            path.to_string()
        } else {
            format!("'{}'", path.replace('\'', r"'\''"))
        }
    }

    /// Puts `text` on the clipboard (macOS's pasteboard, Windows' clipboard
    /// API, the desktop's clipboard on Linux). Done here rather
    /// than in the webview, whose clipboard may refuse a copy that a menu
    /// item, not a click in the page, started.
    pub fn copy_text(self, text: &str) -> Result<()> {
        match self {
            // Windows' clipboard API, as Unicode text. Not clip.exe: it kept
            // the byte order mark that its UTF-16 input needs, an invisible
            // character that made a pasted path invalid after `cd `.
            Platform::WindowsX86_64 => {
                #[cfg(windows)]
                return windows::copy_text(text);
                #[cfg(not(windows))]
                bail!("not on Windows");
            }
            // A library (arboard, as Tauri's own clipboard plugin uses):
            // on macOS not pbcopy, which decodes its input by the locale in
            // LANG, which an app started from Finder doesn't have, so it
            // read UTF-8 as Mac Roman ("│" pasted as "‚îÇ"; found
            // 2026-11-16 in System Info's tree); on Linux, desktops install
            // no clipboard command by default (xclip, wl-copy).
            Platform::MacosArm64 | Platform::LinuxX86_64 => {
                #[cfg(any(target_os = "macos", target_os = "linux"))]
                return clipboard::copy_text(text);
                #[cfg(not(any(target_os = "macos", target_os = "linux")))]
                bail!("not on macOS or Linux");
            }
        }
    }

    /// The clipboard's text; empty when it holds none.
    pub fn paste_text(self) -> Result<String> {
        match self {
            Platform::WindowsX86_64 => {
                #[cfg(windows)]
                return windows::paste_text();
                #[cfg(not(windows))]
                bail!("not on Windows");
            }
            Platform::MacosArm64 | Platform::LinuxX86_64 => {
                #[cfg(any(target_os = "macos", target_os = "linux"))]
                return clipboard::paste_text();
                #[cfg(not(any(target_os = "macos", target_os = "linux")))]
                bail!("not on macOS or Linux");
            }
        }
    }

    /// Opens a web page in the default browser. Only `https://` links.
    pub fn open_url(self, url: &str) -> Result<()> {
        if !url.starts_with("https://") {
            bail!("not a web link: {url}");
        }
        match self {
            Platform::MacosArm64 => {
                std::process::Command::new("/usr/bin/open")
                    .arg(url)
                    .status()
                    .context("can't run 'open'")?;
                Ok(())
            }
            // The default browser, through Windows' URL handler: no cmd, so
            // characters such as & in the link stay as they are.
            Platform::WindowsX86_64 => {
                let mut cmd = std::process::Command::new("rundll32.exe");
                cmd.args(["url.dll,FileProtocolHandler", url]);
                hide_console(&mut cmd);
                cmd.spawn().context("can't open the link")?;
                Ok(())
            }
            Platform::LinuxX86_64 => xdg_open(url.as_ref()),
        }
    }

    /// Makes a freshly unpacked engine package runnable.
    pub fn prepare_unpacked_bundle(self, bundle_dir: &Path, exe: &Path) -> Result<()> {
        match self {
            Platform::MacosArm64 => {
                make_executable(exe)?;
                // Clear any quarantine attributes so Gatekeeper doesn't block
                // the binaries. Usually there are none; failures are harmless.
                let _ = std::process::Command::new("/usr/bin/xattr")
                    .arg("-cr")
                    .arg(bundle_dir)
                    .status();
                Ok(())
            }
            // Nothing to do: Windows has no execute bit, and files Logix IDE
            // writes itself carry no downloaded-from-the-internet mark.
            Platform::WindowsX86_64 => {
                let _ = (bundle_dir, exe);
                Ok(())
            }
            // Only the execute bit: Linux has no quarantine mark.
            Platform::LinuxX86_64 => {
                let _ = bundle_dir;
                make_executable(exe)
            }
        }
    }
}

/// Linux: opens a folder or a link with the desktop's default app
/// (xdg-open, part of every desktop Linux). It's started and not waited for:
/// some desktops' xdg-open waits for the app it opens.
fn xdg_open(target: &std::ffi::OsStr) -> Result<()> {
    let mut cmd = std::process::Command::new("xdg-open");
    clean_appimage_env(&mut cmd);
    cmd.arg(target)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .context("can't run 'xdg-open'")?;
    Ok(())
}

/// Windows: runs a console program (the engine, the language server)
/// without opening a console window, which a windowed app's console child
/// otherwise gets. Elsewhere: nothing.
pub fn hide_console(cmd: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

/// hide_console for tokio's Command.
pub fn hide_console_async(cmd: &mut tokio::process::Command) {
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    #[cfg(not(windows))]
    let _ = cmd;
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// One change to a started program's environment: set a variable to a
/// value, or remove it (`None`).
type EnvChange = (std::ffi::OsString, Option<std::ffi::OsString>);

/// Linux AppImage: the programs Logix IDE starts (the engine, Verible's
/// language server, xdg-open and what it opens, such as a browser) get the
/// environment Logix IDE was started with, not the one the AppImage's
/// launcher made for Logix IDE's own GTK and WebKitGTK. The launcher (the
/// AppImage runtime and the apprun hooks Tauri's bundler adds: linuxdeploy's
/// gtk and gstreamer plugins) sets variables that point into the AppImage
/// (`GTK_PATH`, `GDK_PIXBUF_MODULE_FILE`, `GSETTINGS_SCHEMA_DIR`,
/// `GIO_MODULE_DIR`, `GST_PLUGIN_*` and more), prepends its folders to
/// lists (`XDG_DATA_DIRS`), and adds its own (`APPDIR`, `APPIMAGE`,
/// `ARGV0`, `OWD`). A program built for the system, given those, loads the
/// AppImage's libraries and modules and can crash or misbehave. Nothing to
/// do outside an AppImage (the .deb, macOS, Windows): no changes then.
pub fn clean_appimage_env(cmd: &mut std::process::Command) {
    for (name, value) in appimage_env_changes() {
        match value {
            Some(v) => cmd.env(name, v),
            None => cmd.env_remove(name),
        };
    }
}

/// clean_appimage_env for tokio's Command.
pub fn clean_appimage_env_async(cmd: &mut tokio::process::Command) {
    for (name, value) in appimage_env_changes() {
        match value {
            Some(v) => cmd.env(name, v),
            None => cmd.env_remove(name),
        };
    }
}

/// The changes clean_appimage_env makes, worked out once. Empty unless
/// Logix IDE runs from an AppImage: on Linux, with `APPDIR` set and its own
/// program inside that folder (so an unrelated `APPDIR` changes nothing).
pub fn appimage_env_changes() -> &'static [EnvChange] {
    static CHANGES: std::sync::OnceLock<Vec<EnvChange>> = std::sync::OnceLock::new();
    CHANGES.get_or_init(|| {
        if !cfg!(target_os = "linux") {
            return Vec::new();
        }
        let Ok(exe) = std::env::current_exe() else {
            return Vec::new();
        };
        appimage_env_changes_from(std::env::vars_os(), &exe)
    })
}

/// On Linux, how Logix IDE was installed, for System Info (the user's
/// request, 2026-12-11: the AppImage and the `.deb` looked the same there):
/// "AppImage" and the AppImage file (`APPIMAGE`) when it runs from one,
/// "`.deb` package" when its program is the `.deb`'s `/usr/bin/logix-ide`,
/// otherwise nothing (a local build).
pub fn linux_package() -> Option<String> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    let exe = std::env::current_exe().ok()?;
    linux_package_from(
        !appimage_env_changes().is_empty(),
        std::env::var_os("APPIMAGE").as_deref().map(Path::new),
        &exe,
    )
}

fn linux_package_from(in_appimage: bool, appimage: Option<&Path>, exe: &Path) -> Option<String> {
    if in_appimage {
        Some(match appimage {
            Some(file) => format!("AppImage ({})", file.display()),
            None => "AppImage".to_string(),
        })
    } else if exe == Path::new("/usr/bin/logix-ide") {
        Some(".deb package".to_string())
    } else {
        None
    }
}

/// Variables the AppImage's launcher sets whose values don't point into it.
const APPIMAGE_OWN_VARIABLES: [&str; 6] = [
    "APPDIR",
    "APPIMAGE",
    "ARGV0",
    "OWD",
    "APPIMAGE_GTK_THEME",
    "GST_REGISTRY_REUSE_PLUGIN_SCANNER",
];

/// appimage_env_changes, from the given environment and Logix IDE's own
/// program: every value is read as a `:`-separated list, its entries in the
/// AppImage's folder are dropped (and empty ones, which the hooks leave when
/// a list was unset), and a variable left empty is removed; the launcher's
/// own variables are removed, and `GTK_THEME` when empty (the gtk hook sets
/// it to `APPIMAGE_GTK_THEME`, unset by default).
fn appimage_env_changes_from(
    vars: impl IntoIterator<Item = (std::ffi::OsString, std::ffi::OsString)>,
    exe: &Path,
) -> Vec<EnvChange> {
    let vars: Vec<_> = vars.into_iter().collect();
    let Some(app_dir) = vars
        .iter()
        .find(|(k, _)| k == "APPDIR")
        .map(|(_, v)| PathBuf::from(v))
        .filter(|d| d.is_absolute() && exe.starts_with(d))
    else {
        return Vec::new();
    };
    let mut changes = Vec::new();
    for (name, value) in vars {
        let own = APPIMAGE_OWN_VARIABLES.iter().any(|v| name == *v);
        if own || (name == "GTK_THEME" && value.is_empty()) {
            changes.push((name, None));
            continue;
        }
        let Some(text) = value.to_str() else {
            continue;
        };
        let kept: Vec<&str> = text
            .split(':')
            .filter(|e| !e.is_empty() && !Path::new(e).starts_with(&app_dir))
            .collect();
        if kept.len() == text.split(':').count() {
            continue;
        }
        let kept = kept.join(":");
        changes.push((name, (!kept.is_empty()).then(|| kept.into())));
    }
    changes.sort();
    changes
}

/// Moves a file or folder to the system's Trash (recoverable), e.g. a
/// project replaced by Save As.
pub fn move_to_trash(path: &Path) -> Result<()> {
    trash::delete(path)
        .with_context(|| format!("can't move {} to the {}", path.display(), trash_name()))
}

/// What the system calls its trash: the Trash on macOS and Linux, the
/// Recycle Bin on Windows.
pub fn trash_name() -> &'static str {
    if cfg!(windows) {
        "Recycle Bin"
    } else {
        "Trash"
    }
}

/// The variable that turns off WebKitGTK's DMA-BUF (GPU) renderer.
pub const WEBKIT_DMABUF_VARIABLE: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";

/// Linux: turns off WebKitGTK's DMA-BUF renderer for Logix IDE's web view,
/// unless the user set the variable themselves (their value wins). A
/// narrow workaround for an upstream WebKitGTK bug, with the user's OK
/// (2026-11-16): with that renderer, text whose color changed (the board
/// list's highlighted entry) stayed drawn bold after the highlight moved on
/// (WebKitGTK 2.50.4, Ubuntu 22.04, AMD Radeon Vega, Wayland). Not reported
/// upstream yet: the user's TODO for after the Linux release, with a test
/// case that reproduces it outside Logix IDE. Remove this when a fixed
/// WebKitGTK reaches the Linux versions Logix IDE supports. WebKit then
/// draws through its older path, fast enough for Logix IDE's window. Must
/// run before the web view exists and before any thread starts. Returns
/// what to log.
pub fn prepare_web_view() -> Option<String> {
    if !cfg!(target_os = "linux") {
        return None;
    }
    if let Some(v) = std::env::var_os(WEBKIT_DMABUF_VARIABLE) {
        return Some(format!(
            "{WEBKIT_DMABUF_VARIABLE} is set to {:?} by the environment, kept",
            v.to_string_lossy()
        ));
    }
    std::env::set_var(WEBKIT_DMABUF_VARIABLE, "1");
    Some(format!(
        "{WEBKIT_DMABUF_VARIABLE}=1: WebKitGTK's DMA-BUF renderer is off (it left text drawn bold)"
    ))
}

#[cfg(windows)]
mod windows {
    use anyhow::{bail, Context, Result};
    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
    };
    use windows_sys::Win32::System::Ole::CF_UNICODETEXT;

    /// Opens the clipboard; the caller closes it. Another program may have
    /// it open for a moment.
    fn open() -> Result<()> {
        for _ in 0..20 {
            // SAFETY: no owner window.
            if unsafe { OpenClipboard(std::ptr::null_mut()) } != 0 {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        bail!("the clipboard is in use by another program");
    }

    /// The clipboard's Unicode text (Windows makes it from other kinds of
    /// text), up to its zero; empty when it holds none.
    pub fn paste_text() -> Result<String> {
        open()?;
        // SAFETY: the clipboard is open; its memory is read while locked, no
        // further than its size.
        let text = unsafe {
            let mem = GetClipboardData(CF_UNICODETEXT as u32);
            let src = if mem.is_null() {
                std::ptr::null()
            } else {
                GlobalLock(mem) as *const u16
            };
            if src.is_null() {
                String::new()
            } else {
                let all = std::slice::from_raw_parts(src, GlobalSize(mem) / 2);
                let text = all.split(|c| *c == 0).next().unwrap_or_default();
                let text = String::from_utf16_lossy(text);
                GlobalUnlock(mem);
                text
            }
        };
        // SAFETY: opened above.
        unsafe { CloseClipboard() };
        Ok(text)
    }

    /// Puts `text` on the clipboard as Unicode text (UTF-16, ending in a
    /// zero, with no byte order mark).
    pub fn copy_text(text: &str) -> Result<()> {
        let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        open()?;
        // SAFETY: the clipboard is open; the memory is filled while locked
        // and, once SetClipboardData succeeds, owned by the system.
        let result = unsafe {
            (|| {
                EmptyClipboard();
                let bytes = utf16.len() * 2;
                let mem = GlobalAlloc(GMEM_MOVEABLE, bytes);
                if mem.is_null() {
                    bail!("no memory for the clipboard");
                }
                let dst = GlobalLock(mem) as *mut u16;
                if dst.is_null() {
                    GlobalFree(mem);
                    bail!("can't fill the clipboard");
                }
                std::ptr::copy_nonoverlapping(utf16.as_ptr(), dst, utf16.len());
                GlobalUnlock(mem);
                if SetClipboardData(CF_UNICODETEXT as u32, mem).is_null() {
                    GlobalFree(mem);
                    bail!("can't set the clipboard");
                }
                Ok(())
            })()
        };
        // SAFETY: opened above.
        unsafe { CloseClipboard() };
        result.context("can't copy to the clipboard")
    }

    #[cfg(test)]
    mod tests {
        use windows_sys::Win32::System::DataExchange::{
            CloseClipboard, GetClipboardData, OpenClipboard,
        };
        use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
        use windows_sys::Win32::System::Ole::CF_UNICODETEXT;

        fn clipboard_text() -> String {
            // SAFETY: reads the clipboard's Unicode text up to its zero.
            unsafe {
                assert!(OpenClipboard(std::ptr::null_mut()) != 0);
                let mem = GetClipboardData(CF_UNICODETEXT as u32);
                assert!(!mem.is_null());
                let src = GlobalLock(mem) as *const u16;
                let mut len = 0;
                while *src.add(len) != 0 {
                    len += 1;
                }
                let text = String::from_utf16(std::slice::from_raw_parts(src, len)).unwrap();
                GlobalUnlock(mem);
                CloseClipboard();
                text
            }
        }

        // The user's report (2026-11-13): a copied path pasted after `cd `
        // wasn't valid; clip.exe had kept an invisible byte order mark.
        #[test]
        fn copied_text_is_exactly_the_text() {
            for text in [
                r"C:\Users\you\Documents\OpenLogix\IDE\blinky",
                "\"Ä ü\" 💡",
                "Bye\x04\x1b",
            ] {
                super::copy_text(text).unwrap();
                assert_eq!(clipboard_text(), text);
                assert_eq!(super::paste_text().unwrap(), text);
            }
        }
    }
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
mod clipboard {
    use anyhow::{anyhow, Context, Result};
    use std::sync::{Mutex, MutexGuard, OnceLock};

    // On X11 the copied text stays on the clipboard only while its owner
    // lives, so one clipboard for the app's whole run (on macOS it's simply
    // reused).
    static CLIPBOARD: OnceLock<Mutex<arboard::Clipboard>> = OnceLock::new();

    fn open() -> Result<MutexGuard<'static, arboard::Clipboard>> {
        if CLIPBOARD.get().is_none() {
            let clipboard = arboard::Clipboard::new().context("can't open the clipboard")?;
            let _ = CLIPBOARD.set(Mutex::new(clipboard));
        }
        CLIPBOARD
            .get()
            .context("no clipboard")?
            .lock()
            .map_err(|_| anyhow!("the clipboard is in use"))
    }

    pub fn copy_text(text: &str) -> Result<()> {
        open()?
            .set_text(text.to_string())
            .context("can't copy to the clipboard")
    }

    pub fn paste_text() -> Result<String> {
        match open()?.get_text() {
            Err(arboard::Error::ContentNotAvailable) => Ok(String::new()),
            text => text.context("can't read the clipboard"),
        }
    }
}

#[cfg(unix)]
fn make_executable(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755))
        .with_context(|| format!("can't make {} executable", path.display()))
}

#[cfg(not(unix))]
fn make_executable(_path: &Path) -> Result<()> {
    Ok(())
}

/// The platform this build is running on, or `None` if it's not one of the
/// target platforms at all.
pub fn current() -> Option<Platform> {
    from_os_arch(std::env::consts::OS, std::env::consts::ARCH)
}

/// Like `current()`, but fails with a clear message on unknown or not yet
/// implemented platforms.
pub fn current_implemented() -> Result<Platform> {
    let p = current().with_context(|| {
        format!(
            "This computer ({}-{}) is not supported.",
            std::env::consts::OS,
            std::env::consts::ARCH
        )
    })?;
    p.ensure_implemented()?;
    Ok(p)
}

fn from_os_arch(os: &str, arch: &str) -> Option<Platform> {
    match (os, arch) {
        ("macos", "aarch64") => Some(Platform::MacosArm64),
        ("linux", "x86_64") => Some(Platform::LinuxX86_64),
        ("windows", "x86_64") => Some(Platform::WindowsX86_64),
        _ => None,
    }
}

/// The environment variable that sets the IDE's data folder instead of
/// `~/.logix/ide`: for testing (generated settings and projects, a clean first
/// start) without touching the real one.
pub const HOME_VARIABLE: &str = "LOGIX_IDE_HOME";

/// The IDE's data folder: `value` (`LOGIX_IDE_HOME`) when set, which must
/// be an absolute path (an error otherwise, never a silent fallback), else
/// `~/.logix/ide`: every Open Logix program has its folder in `~/.logix`
/// (the IDE's `CLAUDE.md`, Files Logix IDE writes).
pub fn data_dir_from(
    value: Option<std::ffi::OsString>,
    home: impl FnOnce() -> Option<PathBuf>,
) -> Result<PathBuf> {
    match value.filter(|v| !v.is_empty()).map(PathBuf::from) {
        Some(dir) if dir.is_absolute() => Ok(dir),
        Some(dir) => anyhow::bail!(
            "{HOME_VARIABLE} must be an absolute path, not \"{}\".",
            dir.display()
        ),
        None => Ok(home()
            .context("can't find the user's home directory")?
            .join(".logix")
            .join("ide")),
    }
}

/// What `~/.logix/README.txt` says: what the folder is, and that each
/// program's folder may be deleted.
pub const LOGIX_README: &str = "\
This folder holds the data of Open Logix programs (www.openlogix.org),
one folder per program:

  ide/           Logix IDE: settings, logs, scratch files, and its copy of
                 Logix Engine with its FPGA tools
  claude-code/   Logix Engine for Claude Code (the Logix Engine tutorial)
  engine-dev/    Logix Engine developers' scripts

Deleting a program's folder is safe: the program downloads what it needs
again, and its settings go back to their defaults. Your projects aren't here (Logix IDE keeps them in
~/Documents/OpenLogix/IDE by default).
";

/// Writes `README.txt` next to the IDE's data folder, in `~/.logix`, when
/// it's missing there. Not with `LOGIX_IDE_HOME`, whose folder is the
/// tester's.
pub fn write_logix_readme(data_dir: &Path, home_variable_set: bool) -> Result<()> {
    if home_variable_set {
        return Ok(());
    }
    let Some(root) = data_dir.parent() else {
        return Ok(());
    };
    let readme = root.join("README.txt");
    if !readme.exists() {
        std::fs::create_dir_all(root)?;
        std::fs::write(&readme, LOGIX_README)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::linux_package_from;

    #[test]
    fn the_linux_package_is_told_apart() {
        let exe = Path::new("/tmp/.mount_logixA1/usr/bin/logix-ide");
        assert_eq!(
            linux_package_from(true, Some(Path::new("/home/you/logix-ide.AppImage")), exe)
                .as_deref(),
            Some("AppImage (/home/you/logix-ide.AppImage)")
        );
        assert_eq!(
            linux_package_from(false, None, Path::new("/usr/bin/logix-ide")).as_deref(),
            Some(".deb package")
        );
        assert_eq!(
            linux_package_from(
                false,
                None,
                Path::new("/home/you/repo/target/debug/logix-ide")
            ),
            None
        );
    }

    use super::*;

    // Unix paths: the cleanup runs only on Linux.
    #[cfg(unix)]
    #[test]
    fn appimage_variables_are_cleaned_for_started_programs() {
        let env = |pairs: &[(&str, &str)]| -> Vec<(std::ffi::OsString, std::ffi::OsString)> {
            pairs.iter().map(|(k, v)| (k.into(), v.into())).collect()
        };
        let vars = env(&[
            ("APPDIR", "/tmp/.mount_logixA1"),
            ("APPIMAGE", "/home/you/logix-ide.AppImage"),
            ("ARGV0", "./logix-ide.AppImage"),
            ("OWD", "/home/you"),
            ("GTK_THEME", ""),
            ("GTK_PATH", "/tmp/.mount_logixA1/usr/lib/gtk-3.0"),
            (
                "XDG_DATA_DIRS",
                "/tmp/.mount_logixA1/usr/share:/usr/share:/usr/local/share",
            ),
            (
                "GI_TYPELIB_PATH",
                "/tmp/.mount_logixA1/usr/lib/girepository-1.0:",
            ),
            ("HOME", "/home/you"),
            ("PATH", "/usr/bin:/bin"),
            ("OTHER", "/tmp/.mount_logixA10/x"),
        ]);
        let exe = Path::new("/tmp/.mount_logixA1/usr/bin/logix-ide");
        let removed = |n: &str| (n.into(), None);
        assert_eq!(
            appimage_env_changes_from(vars.clone(), exe),
            vec![
                removed("APPDIR"),
                removed("APPIMAGE"),
                removed("ARGV0"),
                removed("GI_TYPELIB_PATH"),
                removed("GTK_PATH"),
                removed("GTK_THEME"),
                removed("OWD"),
                (
                    "XDG_DATA_DIRS".into(),
                    Some("/usr/share:/usr/local/share".into())
                ),
            ]
        );
        // Not from an AppImage: Logix IDE's program is elsewhere, or no APPDIR.
        assert!(appimage_env_changes_from(vars, Path::new("/usr/bin/logix-ide")).is_empty());
        assert!(appimage_env_changes_from(env(&[("GTK_THEME", "")]), exe).is_empty());
    }

    #[test]
    fn shell_paths_are_quoted_only_when_needed() {
        let p = Platform::MacosArm64;
        assert_eq!(
            p.shell_path("/Users/you/Documents/OpenLogix/IDE/blinky"),
            "/Users/you/Documents/OpenLogix/IDE/blinky"
        );
        assert_eq!(
            p.shell_path("/Users/you/Documents/OpenLogix/IDE/blinky 3"),
            "'/Users/you/Documents/OpenLogix/IDE/blinky 3'"
        );
        assert_eq!(p.shell_path("/a/it's"), r"'/a/it'\''s'");
        assert_eq!(p.shell_path("/a/$HOME*(x)"), "'/a/$HOME*(x)'");
        assert_eq!(p.shell_path("/a/~b"), "'/a/~b'");
    }

    #[test]
    fn logix_ide_home_replaces_the_data_folder() {
        let home = || Some(PathBuf::from("/Users/you"));
        assert_eq!(
            data_dir_from(None, home).unwrap(),
            Path::new("/Users/you/.logix/ide")
        );
        assert_eq!(
            data_dir_from(Some("".into()), home).unwrap(),
            Path::new("/Users/you/.logix/ide")
        );
        // An absolute path on this platform.
        let abs = if cfg!(windows) {
            r"C:\tmp\test-home"
        } else {
            "/tmp/test-home"
        };
        assert_eq!(
            data_dir_from(Some(abs.into()), home).unwrap(),
            Path::new(abs)
        );
        let e = data_dir_from(Some("relative/dir".into()), home).unwrap_err();
        assert!(e.to_string().contains("LOGIX_IDE_HOME"), "{e}");
    }

    #[test]
    fn maps_target_platforms() {
        assert_eq!(from_os_arch("macos", "aarch64"), Some(Platform::MacosArm64));
        assert_eq!(from_os_arch("linux", "x86_64"), Some(Platform::LinuxX86_64));
        assert_eq!(
            from_os_arch("windows", "x86_64"),
            Some(Platform::WindowsX86_64)
        );
    }

    #[test]
    fn names_engine_packages_like_the_engine() {
        // The engine's `platform` in get_engine_info and its package names.
        assert_eq!(Platform::MacosArm64.engine_platform_id(), "darwin-arm64");
        assert_eq!(Platform::LinuxX86_64.engine_platform_id(), "linux-x86-64");
        assert_eq!(
            Platform::WindowsX86_64.engine_platform_id(),
            "windows-x86-64"
        );
        assert_eq!(Platform::MacosArm64.engine_exe_name(), "logix-engine");
        assert_eq!(
            Platform::WindowsX86_64.engine_exe_name(),
            "logix-engine.exe"
        );
    }

    #[test]
    fn rejects_other_platforms() {
        assert_eq!(from_os_arch("macos", "x86_64"), None);
        assert_eq!(from_os_arch("linux", "aarch64"), None);
    }

    #[test]
    fn windows_shell_paths_use_double_quotes() {
        let w = Platform::WindowsX86_64;
        assert_eq!(w.shell_path(r"C:\Users\me\fpga"), r"C:\Users\me\fpga");
        assert_eq!(
            w.shell_path(r"C:\Users\me\my fpga"),
            r#""C:\Users\me\my fpga""#
        );
    }

    #[test]
    fn macos_windows_and_linux_are_implemented() {
        assert!(Platform::MacosArm64.is_implemented());
        assert!(Platform::WindowsX86_64.is_implemented());
        assert!(Platform::LinuxX86_64.is_implemented());
    }

    #[test]
    fn the_logix_readme_is_written_once_next_to_the_data_folder() {
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join(".logix").join("ide");
        write_logix_readme(&data, true).unwrap();
        assert!(
            !tmp.path().join(".logix/README.txt").exists(),
            "not for testers"
        );
        write_logix_readme(&data, false).unwrap();
        let readme = tmp.path().join(".logix/README.txt");
        assert!(std::fs::read_to_string(&readme).unwrap().contains("ide/"));
        std::fs::write(&readme, "edited").unwrap();
        write_logix_readme(&data, false).unwrap();
        assert_eq!(std::fs::read_to_string(&readme).unwrap(), "edited");
    }
}

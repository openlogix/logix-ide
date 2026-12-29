mod agent_guide;
mod bring_forward;
mod build_dir;
mod build_settings;
mod commands;
mod debug_file;
mod debug_window;
mod diagram_window;
mod download;
mod edit_commands;
mod engine;
mod examples;
mod formats;
mod help;
mod language_server;
pub mod logging;
mod menu;
mod menu_open;
mod newer;
mod outcome;
mod package;
mod page_host;
mod platform;
mod project;
mod remote_config;
mod settings;
mod setup_events;
mod system_info;
#[cfg(feature = "test-control")]
mod test_control;
mod version;
mod watch;
mod wave_window;
mod web_view;
mod window_place;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Emitter, Manager, WindowEvent};

/// State shared by all Tauri commands.
#[derive(Default)]
pub struct AppState {
    /// The running Logix Engine, set once its setup has succeeded. The lock
    /// also keeps two setup runs from overlapping (e.g. after a UI reload
    /// during development). Dropping it stops the engine.
    engine: tokio::sync::Mutex<Option<std::sync::Arc<engine::Engine>>>,
    /// Held while a build or upload runs, so only one runs at a time.
    task: tokio::sync::Mutex<()>,
    /// Stops the running build, upload, test or simulation (Stop button).
    task_cancel: std::sync::Mutex<Option<tokio_util::sync::CancellationToken>>,
    /// Held while formatting, which reuses one scratch folder.
    format: tokio::sync::Mutex<()>,
    /// The Verilog language server, while running (live errors), with its
    /// number: each start gets a new one, so a replaced server's exit isn't
    /// taken for the current one's.
    lsp: tokio::sync::Mutex<Option<(u64, language_server::LanguageServer)>>,
    /// Board and example lists (boards from the engine, examples from the
    /// logix-ide-examples package), fetched on first use and again after an
    /// update changes them (`commands::reload_from_engine`).
    catalog: tokio::sync::Mutex<Option<Catalog>>,
    /// Whether the open project has unsaved changes (reported by the UI).
    dirty: AtomicBool,
    /// What the menu items can act on now (reported by the UI); the others
    /// are greyed out (`menu::is_enabled`).
    menu_state: std::sync::Mutex<menu::MenuState>,
    /// Set when the UI has already dealt with unsaved changes, so the next
    /// close request goes through.
    force_close: AtomicBool,
    /// The Serial Monitor's engine session, while open, and what stops its
    /// read loop (commands.rs, `serial_open`). One at a time.
    serial: tokio::sync::Mutex<Option<(String, tokio_util::sync::CancellationToken)>>,
    /// The watch on the open project's folder, while one is open and saved
    /// (`watch.rs`, `commands::watch_project`).
    project_watch: std::sync::Mutex<Option<watch::ProjectWatch>>,
    /// The open debug session (Project > Debug), while one is: the
    /// project's key and the engine's session ID. One at a time; Upload,
    /// Debug, Stop and closing the debug window end it
    /// (`commands::end_debug`).
    debug: std::sync::Mutex<Option<(String, String)>>,
}

#[derive(Clone)]
struct Catalog {
    boards: Vec<engine::Board>,
    families: Vec<engine::FpgaFamily>,
    examples: examples::ExampleList,
}

/// Logs crashes (panics) too, so they're in problem reports.
fn install_panic_logging() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log!("Crash: {info}");
        default(info);
    }));
}

pub fn run() {
    // First, before any thread starts (logging.rs).
    logging::init_local_offset();
    // Before the web view exists, and before any thread starts (it sets an
    // environment variable).
    let web_view_note = platform::prepare_web_view();
    let builder = tauri::Builder::default();
    // One Logix IDE at a time: starting it again (a second click on its icon,
    // or from a terminal) brings the open one's window forward, and the new
    // one quits before it opens a window. Two would share ~/.logix/ide (its
    // settings, logs and engine folder), each with its own engine. The plugin
    // must be the first one registered. Release builds only: a development
    // run has the same identifier, so it would hand over to an installed
    // Logix IDE that's open; scripts/run.sh refuses a second development run
    // itself.
    #[cfg(not(debug_assertions))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        menu::bring_main_forward(app);
    }));
    #[cfg(feature = "test-control")]
    let builder = test_control::add(builder);
    #[cfg_attr(not(feature = "test-control"), allow(unused_mut))]
    let mut app = builder
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .menu(menu::build)
        .register_uri_scheme_protocol(diagram_window::SCHEME, |ctx, request| {
            diagram_window::serve(ctx.app_handle(), request.uri().path(), request.body())
        })
        .register_uri_scheme_protocol(wave_window::SCHEME, |ctx, request| {
            wave_window::serve(ctx.app_handle(), request.uri().path(), request.body())
        })
        .setup(|app| {
            logging::init(&format!(
                "Logix IDE {} ({}), remote config {}",
                version::APP_VERSION,
                platform::current().map_or("unknown platform".into(), |p| format!("{p:?}")),
                remote_config::CONFIG_VERSION
            ));
            if let Some(note) = web_view_note {
                crate::log!("{note}");
            }
            // From an AppImage: what the programs Logix IDE starts don't get.
            let appimage_env = platform::appimage_env_changes();
            if !appimage_env.is_empty() {
                let names: Vec<_> = appimage_env.iter().map(|(n, _)| n.to_string_lossy()).collect();
                crate::log!(
                    "AppImage: started programs get the environment without its launcher's changes ({})",
                    names.join(", ")
                );
            }
            if let Some(home) = std::env::var_os(platform::HOME_VARIABLE).filter(|v| !v.is_empty())
            {
                log!(
                    "Data folder from {}: {}",
                    platform::HOME_VARIABLE,
                    std::path::Path::new(&home).display()
                );
            }
            install_panic_logging();
            // ~/.logix/README.txt: what each program's folder is.
            if let Ok(dir) = platform::current_implemented().and_then(|p| p.data_dir()) {
                let tester =
                    std::env::var_os(platform::HOME_VARIABLE).is_some_and(|v| !v.is_empty());
                if let Err(e) = platform::write_logix_readme(&dir, tester) {
                    log!("Couldn't write ~/.logix/README.txt: {e:#}");
                }
            }
            // The main window is built here, not by Tauri from its config
            // (`"create": false`), so its web view gets Logix IDE's settings
            // (web_view.rs) as the other windows' do.
            if let Some(config) = app.config().app.windows.first() {
                let builder = tauri::WebviewWindowBuilder::from_config(app.handle(), config)?;
                web_view::configure(builder).build()?;
            }
            if let Some(window) = app.get_webview_window("main") {
                commands::apply_stored_window_preferences(&window);
                menu_open::watch(&window);
                #[cfg(target_os = "linux")]
                edit_commands::show_shortcuts();
            }
            Ok(())
        })
        .on_menu_event(|app, event| menu::on_event(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                if window.label() != "main" {
                    // View's Debugger, Waveforms and Diagram items.
                    menu::update_windows(window.app_handle(), Some(window.label()));
                }
                if diagram_window::is_diagram(window.label()) {
                    diagram_window::closed(window.app_handle(), window.label());
                } else if wave_window::is_wave(window.label()) {
                    wave_window::forget(window.label());
                } else if window.label().starts_with(debug_window::LABEL_PREFIX) {
                    // Closing the panel ends its session, which releases
                    // the driven nets.
                    let app = window.app_handle().clone();
                    let label = window.label().to_string();
                    tauri::async_runtime::spawn(async move {
                        commands::end_debug_of_window(&app, &label).await;
                    });
                } else if window.label() == "main" {
                    // Diagram, waveform and debug windows close with the
                    // main window.
                    for w in diagram_window::windows(window.app_handle())
                        .into_iter()
                        .chain(wave_window::windows(window.app_handle()))
                        .chain(debug_window::windows(window.app_handle()))
                    {
                        let _ = w.close();
                    }
                }
            }
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.dirty.load(Ordering::SeqCst) && !state.force_close.load(Ordering::SeqCst) {
                    // Let the UI ask about unsaved changes; it calls
                    // `close_window` when it's OK to close.
                    api.prevent_close();
                    let _ = window.emit("close-requested", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::system_info,
            commands::check_for_updates,
            commands::newer_ide_notice,
            commands::dismiss_newer_ide,
            commands::open_newer_ide_page,
            commands::open_help,
            commands::copy_text,
            commands::paste_text,
            commands::setup,
            commands::run_task,
            commands::cancel_task,
            commands::diagram_ended,
            commands::scan_devices,
            commands::install_device_driver,
            commands::uninstall_device_driver,
            commands::connected_devices,
            commands::serial_ports,
            commands::serial_open,
            commands::serial_write,
            commands::serial_close,
            commands::debug_config,
            commands::update_debug_config,
            commands::update_debug_layout,
            commands::list_debug_nets,
            commands::check_debug_choice,
            commands::stop_debug,
            commands::focus_debug_window,
            commands::watch_project,
            commands::read_project_changes,
            commands::lsp_start,
            commands::lsp_send,
            commands::lsp_stop,
            commands::show_editor_menu,
            commands::set_menu_state,
            commands::show_text_menu,
            commands::log_output,
            commands::get_preferences,
            commands::set_preferences,
            commands::choose_folder_dialog,
            commands::format_file,
            commands::find_definition,
            commands::find_name_uses,
            commands::board_pins,
            commands::list_design_ports,
            commands::edit_pin_file,
            commands::file_formats,
            commands::get_boards,
            commands::get_fpga_families,
            commands::project_boards,
            commands::custom_boards_stamp,
            commands::get_examples,
            commands::open_example,
            commands::open_bare_minimum,
            commands::open_last_project,
            commands::close_project,
            commands::new_project,
            commands::set_last_board,
            commands::recent_boards,
            commands::last_board,
            commands::last_variant,
            commands::recent_projects,
            commands::open_project_dialog,
            commands::save_project,
            commands::open_project_at,
            commands::show_project_folder,
            commands::copy_project_path,
            commands::compare_boards,
            commands::get_wizards,
            commands::run_wizard,
            commands::edit_wizards_file,
            commands::update_wizard_code,
            commands::fpga_pins,
            commands::save_project_as_dialog,
            commands::check_file_name,
            commands::ask_confirm,
            commands::ask_save_changes,
            commands::set_document_state,
            commands::close_window,
        ])
        .build(tauri::generate_context!())
        .expect("error while running the Logix IDE application");
    #[cfg(all(feature = "test-control", target_os = "macos"))]
    test_control::stay_behind(&mut app);
    app.run(|_app, _event| {
        // macOS: a click on the Dock icon brings back the main window
        // when it's minimized, even while a Waveforms, Diagram or
        // Debugger window is open (macOS does nothing then, since a
        // window is visible; the user's report, 2026-12-07).
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = _event {
            if let Some(main) = _app.get_webview_window("main") {
                if main.is_minimized().unwrap_or(false) {
                    menu::bring_main_forward(_app);
                }
            }
        }
    });
}

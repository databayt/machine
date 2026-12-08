//! The machine shell: loads kun's `/<lang>/machine` routes and registers every feature.
//! Feature code lives in `src/components/<feature>/rust.rs`, never here.

include!(concat!(env!("OUT_DIR"), "/features.rs"));

use tauri::Manager;

const MAIN: &str = "main";

/// The main window is shown by this time even if its page has not reported loaded.
const SHOW_AT_LATEST: std::time::Duration = std::time::Duration::from_millis(1500);

/// Shows and focuses the main window, filling the screen; harmless when it is already visible. On a Mac it
/// opens in native full screen (the green button or the menu leaves it); elsewhere it is maximized, since
/// full screen there would take the title bar, and the close button, away.
fn show_main<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    if let Some(w) = app.get_webview_window(MAIN)
        && !w.is_visible().unwrap_or(false)
    {
        let _ = w.maximize();
        let _ = w.show();
        let _ = w.set_focus();
        #[cfg(target_os = "macos")]
        let _ = w.set_fullscreen(true);
    }
}

/// Starts the desktop app.
///
/// # Panics
/// If the Tauri runtime cannot start (no webview available).
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    register(
        tauri::Builder::default()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_dialog::init())
            .on_page_load(|webview, payload| {
                // The window is created hidden (no white or blank flash while the page loads): it
                // appears once the main page has loaded. Child webviews (web seats) have other labels.
                if webview.label() == MAIN
                    && payload.event() == tauri::webview::PageLoadEvent::Finished
                {
                    show_main(webview.app_handle());
                }
            })
            .setup(|app| {
                // A page that never finishes loading must not leave the app invisible.
                let app = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(SHOW_AT_LATEST).await;
                    show_main(&app);
                });
                Ok(())
            }),
    )
    .build(tauri::generate_context!())
    .expect("machine failed to start")
    .run(|app, event| update::on_run_event(app, &event));
}

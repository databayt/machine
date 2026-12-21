use tauri::{AppHandle, Manager, Runtime, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use super::{
    registry::{Terminals, notify},
    types::TerminalError,
};

/// The terminal's own window. `machine/build.rs` names it in the capability; without that its page has no IPC.
pub(crate) const LABEL: &str = "terminal";
const SIZE: (f64, f64) = (1100.0, 720.0);
/// How long macOS takes to bring a window out of full screen, with room to spare.
#[cfg(target_os = "macos")]
const LEAVES_FULL_SCREEN: std::time::Duration = std::time::Duration::from_millis(1200);
const MIN_SIZE: (f64, f64) = (420.0, 260.0);

/// The bundled page the window loads. It sits outside `[lang]`, so it has no sidebar, menu or banners.
pub(crate) fn page(lang: &str) -> &'static str {
    if lang == "ar" { "window/terminal/?lang=ar" } else { "window/terminal/?lang=en" }
}

fn failed(e: impl std::fmt::Display) -> TerminalError {
    TerminalError::Pty(e.to_string())
}

fn raise<R: Runtime>(w: &WebviewWindow<R>) {
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
}

/// Brings the terminal's window forward when there is one.
pub(super) fn front<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_webview_window(LABEL) {
        raise(&w);
    }
}

/// Moves the terminal to its own window, or brings that window back from the Dock or taskbar.
#[cfg_attr(not(target_os = "macos"), allow(clippy::unused_async))] // only a Mac has something to wait for
pub(super) async fn open<R: Runtime>(app: &AppHandle<R>, state: &Terminals, lang: &str) -> Result<(), TerminalError> {
    if app.get_webview_window(LABEL).is_some() {
        front(app);
        return Ok(());
    }
    // A Mac gives a full-screen window a Space of its own, and the app could not be seen behind the terminal.
    #[cfg(target_os = "macos")]
    if let Some(main) = app.get_window(crate::MAIN)
        && main.is_fullscreen().unwrap_or(false)
    {
        let _ = main.set_fullscreen(false);
        // The end of that animation brings the app forward: a window made before it would open behind.
        tokio::time::sleep(LEAVES_FULL_SCREEN).await;
        // A second press meanwhile made it already.
        if app.get_webview_window(LABEL).is_some() {
            front(app);
            return Ok(());
        }
    }
    // Before the window exists: the page lets go of the terminal first, so one view at a time sizes the ptys.
    state.reg().set_window(true);
    notify(app);
    let built = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(page(lang).into()))
        .title(if lang == "ar" { "الطرفية" } else { "Terminal" })
        .inner_size(SIZE.0, SIZE.1)
        .min_inner_size(MIN_SIZE.0, MIN_SIZE.1)
        .center()
        .build();
    if let Err(e) = built {
        state.reg().set_window(false);
        notify(app);
        return Err(failed(e));
    }
    Ok(())
}

/// The terminal's window is gone: the page may show the sessions again. The main window is gone: the
/// terminal's goes with it, so closing Kun still quits Kun.
pub(super) fn on_window_event<R: Runtime>(app: &AppHandle<R>, label: &str, event: &WindowEvent) {
    if !matches!(event, WindowEvent::Destroyed) {
        return;
    }
    if label == LABEL {
        if let Some(state) = app.try_state::<Terminals>() {
            state.reg().set_window(false);
        }
        notify(app);
    } else if label == crate::MAIN
        && let Some(w) = app.get_webview_window(LABEL)
    {
        let _ = w.close();
    }
}

/// Closes the window, which puts the terminal back in the app, and brings the app forward.
pub(super) fn dock<R: Runtime>(app: &AppHandle<R>) -> Result<(), TerminalError> {
    if let Some(w) = app.get_webview_window(LABEL) {
        w.close().map_err(failed)?;
    }
    if let Some(main) = app.get_window(crate::MAIN) {
        let _ = main.unminimize();
        let _ = main.set_focus();
    }
    Ok(())
}

//! Resets `WebView2`'s remembered microphone answer for the app's own page (machine#217). `WebView2` keeps an Allow or a Block
//! in its profile and then never asks again, so a teammate who pressed Block once stays refused, and the permission handler
//! in `mic.rs` is not even called. When the app's own page first loads this writes Allow for its origin. An older
//! `WebView2` runtime without the interface returns an error, which the caller ignores: the prompt is what it was.
#![allow(unsafe_code, reason = "four COM calls on the main webview's own WebView2 objects, on the main thread")]

use webview2_com::{
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_STATE_ALLOW, ICoreWebView2_13, ICoreWebView2Controller, ICoreWebView2Profile4,
    },
    SetPermissionStateCompletedHandler,
};
use windows::core::{HSTRING, Interface};

/// Remembers Allow for the microphone on `origin` (like `http://tauri.localhost`) in the webview's profile.
///
/// # Errors
/// The COM error, such as a `WebView2` runtime too old for the profile interface.
pub(super) fn allow(controller: &ICoreWebView2Controller, origin: &str) -> windows::core::Result<()> {
    // SAFETY: the controller is the main webview's own, handed over on the main thread by `with_webview`; each call below is
    // a method on a live interface it returns, and the handler is an owned closure that touches nothing.
    unsafe {
        let core: ICoreWebView2_13 = controller.CoreWebView2()?.cast()?;
        let profile: ICoreWebView2Profile4 = core.Profile()?.cast()?;
        profile.SetPermissionState(
            COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
            &HSTRING::from(origin),
            COREWEBVIEW2_PERMISSION_STATE_ALLOW,
            &SetPermissionStateCompletedHandler::create(Box::new(|_| Ok(()))),
        )
    }
}

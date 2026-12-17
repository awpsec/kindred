//! The OS can change routes or resume the Mac without refocusing the WebView.
use std::{
    ffi::{CString, c_char},
    net::SocketAddr,
};
use tokio::sync::Notify;

static CHANGED: Notify = Notify::const_new();

unsafe extern "C" {
    fn kindred_watch_network(callback: extern "C" fn());
    fn kindred_local_network_denied(ip: *const c_char, port: *const c_char) -> bool;
}

extern "C" fn network_changed() {
    CHANGED.notify_one();
}

pub(super) fn watch(app: tauri::AppHandle) {
    use tauri::Manager;
    // SAFETY: the callback and notification are static and thread safe.
    unsafe { kindred_watch_network(network_changed) };
    tauri::async_runtime::spawn(async move {
        loop {
            CHANGED.notified().await;
            let connections = app.state::<super::Connections>();
            if let Some(router) = &connections.router {
                router.recheck();
            }
            connections.requested.notify_one();
        }
    });
}

pub(super) async fn denied(address: SocketAddr) -> bool {
    tokio::task::spawn_blocking(move || {
        let ip = CString::new(address.ip().to_string()).unwrap();
        let port = CString::new(address.port().to_string()).unwrap();
        // SAFETY: the helper consumes both numeric strings synchronously.
        unsafe { kindred_local_network_denied(ip.as_ptr(), port.as_ptr()) }
    })
    .await
    .unwrap_or(false)
}

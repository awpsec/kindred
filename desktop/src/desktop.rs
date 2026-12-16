use serde_json::{Value, json};
use std::{io::Read, sync::Mutex, time::{Duration, Instant}};
use tauri::Manager;

#[cfg(windows)]
const APP_ID: &str = "dev.kindred.personal";

// WebView2 shares its browser environment across the main window, bundled
// dialogs and embedded settings. All must request the same browser arguments.
pub(crate) fn configure_window<'a, M: Manager<tauri::Wry>>(
    mut builder: tauri::WebviewWindowBuilder<'a, tauri::Wry, M>,
    proxy: Option<tauri::Url>,
) -> tauri::WebviewWindowBuilder<'a, tauri::Wry, M> {
    if let Some(proxy) = &proxy {
        builder = builder.proxy_url(proxy.clone());
    }
    #[cfg(windows)]
    if let Some(args) = browser_args(proxy.as_ref(), crate::profiles::hardware_acceleration()) {
        builder = builder.additional_browser_args(&args);
    }
    builder
}

#[cfg(any(windows, test))]
fn browser_args(proxy: Option<&tauri::Url>, accelerated: bool) -> Option<String> {
    if accelerated {
        return None;
    }
    // Wry skips its own --proxy-server flag when given custom arguments.
    let mut args = String::from("--disable-gpu");
    if let Some(proxy) = proxy {
        args.push_str(" --proxy-server=");
        args.push_str(&proxy.origin().ascii_serialization());
    }
    Some(args)
}

#[cfg(windows)]
pub(crate) fn configure_dialog<'a>(
    app: &tauri::AppHandle,
    builder: tauri::WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle>,
) -> tauri::WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle> {
    configure_window(builder, app.state::<Desktop>().window_proxy.get().cloned())
}

#[cfg(windows)]
pub(crate) fn configure_settings_view(
    app: &tauri::AppHandle,
    mut builder: tauri::webview::WebviewBuilder<tauri::Wry>,
) -> tauri::webview::WebviewBuilder<tauri::Wry> {
    let proxy = app.state::<Desktop>().window_proxy.get().cloned();
    if let Some(proxy) = &proxy {
        builder = builder.proxy_url(proxy.clone());
    }
    if let Some(args) = browser_args(proxy.as_ref(), crate::profiles::hardware_acceleration()) {
        builder = builder.additional_browser_args(&args);
    }
    builder
}

pub fn register_notifications() -> Result<(), Box<dyn std::error::Error>> {
    #[cfg(windows)]
    {
        let (key, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
            .create_subkey(format!("Software\\Classes\\AppUserModelId\\{APP_ID}"))?;
        key.set_value("DisplayName", &"Kindred")?;
        key.set_value(
            "IconUri",
            &std::env::current_exe()?.to_string_lossy().as_ref(),
        )?;
    }
    #[cfg(target_os = "macos")]
    mac_usernotifications::check_bundle()?;
    Ok(())
}
pub(crate) fn open_notification(app: &tauri::AppHandle, destination: &Option<(u64, Value)>) {
    activate_notification(app, destination, None);
}
pub(crate) fn activate_notification(app: &tauri::AppHandle, destination: &Option<(u64, Value)>, activation: Option<String>) {
    let handle = app.clone();
    let destination = destination.clone();
    // OS callbacks run off the UI thread. Check the profile again after dispatch.
    let _ = app.run_on_main_thread(move || {
        use tauri::Emitter;
        if !current_destination(&handle, &destination) { return; }
        if let Some(window) = crate::surface::Surface::main(&handle) {
            let _ = window.unminimize();
            let _ = window.show();
            #[cfg(target_os = "linux")]
            if let Ok(native) = window.gtk_window() {
                use gtk::prelude::*;
                if let Some(token) = activation.as_deref() { native.set_startup_id(token); }
                native.present();
            }
            #[cfg(not(target_os = "linux"))]
            let _ = activation;
            #[cfg(target_os = "macos")]
            if let Some(mtm) = objc2::MainThreadMarker::new() {
                #[allow(deprecated)]
                objc2_app_kit::NSApplication::sharedApplication(mtm).activateIgnoringOtherApps(true);
            }
            #[cfg(not(target_os = "linux"))]
            let _ = window.set_focus();
            if let Some((generation, item)) = destination {
                *handle.state::<Desktop>().pending_open.lock().unwrap() = Some((Instant::now(), generation, item.clone()));
                let _ = window.emit("kindred-notification-open", item);
            }
        }
    });
}

pub(crate) fn current_destination(
    app: &tauri::AppHandle,
    destination: &Option<(u64, Value)>,
) -> bool {
    destination.as_ref().is_none_or(|(generation, _)| {
        app.state::<Desktop>().session.lock().unwrap().generation == *generation
    })
}
fn show_notification(
    app: &tauri::AppHandle,
    title: &str,
    body: &str,
    portrait: Option<&std::path::Path>,
    destination: Option<(u64, Value)>,
    _test: bool,
) -> Result<(), String> {
    if !current_destination(app, &destination) {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    if crate::notch::native::show(app, title, body, portrait, &destination, _test).unwrap_or(false) {
        return Ok(());
    }
    show_system_notification(app, title, body, portrait, destination)
}
pub(crate) fn show_system_notification(
    app: &tauri::AppHandle,
    title: &str,
    body: &str,
    portrait: Option<&std::path::Path>,
    destination: Option<(u64, Value)>,
) -> Result<(), String> {
    let test = destination.is_none();
    #[cfg(windows)]
    {
        let _ = portrait;
        use windows::{
            Data::Xml::Dom::XmlDocument,
            Foundation::TypedEventHandler,
            UI::Notifications::{ToastNotification, ToastNotificationManager},
            core::HSTRING,
        };
        let send = || -> windows::core::Result<()> {
            let xml = XmlDocument::new()?;
            xml.LoadXml(&HSTRING::from(crate::notification_xml::toast_xml(
                title, body,
            )))?;
            let toast = ToastNotification::CreateToastNotification(&xml)?;
            let handle = app.clone();
            toast.Activated(&TypedEventHandler::new(move |_, _| {
                open_notification(&handle, &destination);
                Ok(())
            }))?;
            let notifier =
                ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?;
            notifier.Show(&toast)?;
            crate::notification_sound::play_windows(&notifier, test);
            // Keep the callback-bearing object alive after Show returns.
            let state = app.state::<Desktop>();
            let mut active = state.toasts.lock().unwrap();
            active.push(toast);
            if active.len() > 64 {
                active.remove(0);
            }
            Ok(())
        };
        return send().map_err(|e| e.to_string());
    }
    #[cfg(target_os = "macos")]
    {
        let sound = crate::macos_notification::prepare_sound(
            crate::notification_sound::allow(test),
            crate::notification_sound::name(),
            || crate::notification_sound::file(app).map(|_| ()),
        );
        let notification = crate::macos_notification::send(title, body, portrait, sound)?;
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            match notification.response().await {
                Ok(response) if response.is_default_action() => open_notification(&app, &destination),
                Ok(_) => {},
                Err(error) => app.state::<Desktop>().notification_error(error.to_string()),
            }
        });
        return Ok(());
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        let sound = if crate::notification_sound::allow(test) {
            crate::notification_sound::file(app).ok()
        } else { None };
        let daemon_sound = notify_rust::get_capabilities()
            .map(|caps| caps.iter().any(|cap| cap == "sound")).unwrap_or(true);
        let listener = crate::linux_notification::send(title, body, portrait,
            if daemon_sound { sound.as_deref() } else { None })?;
        if !daemon_sound && current_destination(app, &destination) {
            if let Some(path) = sound { crate::notification_sound::play_linux_fallback(path); }
        }
        let app = app.clone();
        std::thread::spawn(move || {
            if let Some(activation) = listener.clicked() {
                activate_notification(&app, &destination, activation);
            }
        });
        Ok(())
    }
}
#[cfg(not(windows))]
fn notification_portrait(
    app: &tauri::AppHandle,
    client: &reqwest::blocking::Client,
    token: &str,
    item: &Value,
) -> Option<std::path::PathBuf> {
    let bot = uuid::Uuid::parse_str(item["bot_id"].as_str()?).ok()?;
    let key = item["avatar_key"].as_str()?;
    if key.len() != 64 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let state = app.state::<Desktop>();
    let identity = format!("{}\n{bot}\n{key}", state.origin);
    let cache_key = ring::digest::digest(&ring::digest::SHA256, identity.as_bytes())
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    let folder = app
        .path()
        .app_cache_dir()
        .ok()?
        .join("notification-portraits");
    std::fs::create_dir_all(&folder).ok()?;
    let path = folder.join(format!("{cache_key}.png"));
    if path.is_file() {
        return Some(path);
    }
    let url = state
        .origin
        .join(&format!("/api/bots/{bot}/avatar.png"))
        .ok()?;
    let response = client
        .get(url)
        .bearer_auth(token)
        .timeout(Duration::from_secs(3))
        .send()
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let mut bytes = Vec::new();
    response.take(32769).read_to_end(&mut bytes).ok()?;
    if bytes.len() > 32768 || !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return None;
    }
    std::fs::write(&path, bytes).ok()?;
    Some(path)
}

#[derive(Default)]
pub struct Session {
    token: String,
    generation: u64,
    error: String,
    delivery_error: String,
}
pub struct Desktop {
    pub origin: tauri::Url,
    #[cfg(windows)]
    pub window_proxy: std::sync::OnceLock<tauri::Url>,
    pub session: Mutex<Session>,
    /// Set by the page when the server signals a change, so the notification
    /// poller checks now instead of finishing its fallback wait.
    wake: (Mutex<bool>, std::sync::Condvar),
    /// The last clicked notification, kept until the page takes it. macOS may
    /// end a background page's process; Tauri then reloads it, and an "open"
    /// event sent mid-reload would be lost.
    pending_open: Mutex<Option<(Instant, u64, Value)>>,
    #[cfg(windows)]
    toasts: Mutex<Vec<windows::UI::Notifications::ToastNotification>>,
}
impl Desktop {
    #[cfg(target_os = "macos")]
    pub fn session_generation(&self) -> u64 {
        self.session.lock().unwrap().generation
    }
    pub fn new(origin: tauri::Url) -> Self {
        Self {
            origin,
            #[cfg(windows)]
            window_proxy: Default::default(),
            session: Mutex::new(Session::default()),
            wake: (Mutex::new(false), std::sync::Condvar::new()),
            pending_open: Mutex::new(None),
            #[cfg(windows)]
            toasts: Mutex::new(Vec::new()),
        }
    }
    pub fn session_token(&self) -> String {
        self.session.lock().unwrap().token.clone()
    }
    pub fn notification_error(&self, error: String) {
        self.session.lock().unwrap().delivery_error = error;
    }
}
pub(crate) fn trusted(window: &crate::surface::Surface, state: &Desktop) -> Result<(), String> {
    let url = window.url().map_err(|e| e.to_string())?;
    if window.label() == "main" && url.origin() == state.origin.origin() {
        Ok(())
    } else {
        Err("Only the connected Kindred window can use desktop controls.".into())
    }
}
#[tauri::command]
pub fn window_action(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
    action: String,
) -> Result<bool, String> {
    let url = window.url().map_err(|e| e.to_string())?;
    let bundled = matches!(window.label(), "profile-home" | "local-access")
        && (url.scheme() == "tauri"
            || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost")));
    if bundled {
        if !matches!(action.as_str(), "close" | "drag" | "state") {
            return Err("Unsupported dialog action".into());
        }
    } else {
        trusted(&window, &state)?;
    }
    if action == "close" && bundled && window.label() == "profile-home" {
        let startup = window.state::<crate::connection::Startup>();
        let mut stage = startup.0.lock().map_err(|e| e.to_string())?;
        if *stage == 0 && crate::surface::Surface::main(window.app_handle()).is_some() {
            *stage = 2;
            drop(stage);
            crate::window_state::flush(window.app_handle());
            window.app_handle().exit(0);
            return Ok(false);
        }
    }
    match action.as_str() {
        "minimize" => window.minimize(),
        "maximize" => {
            if window.is_maximized().unwrap_or(false) {
                window.unmaximize()
            } else {
                window.maximize()
            }
        }
        "fullscreen" => window.set_fullscreen(!window.is_fullscreen().unwrap_or(false)),
        "drag" => window.start_dragging(),
        "close" => window.close(),
        "state" => Ok(()),
        _ => return Err("Unknown window action".into()),
    }
    .map_err(|e| e.to_string())?;
    Ok(window.is_maximized().unwrap_or(false))
}
#[tauri::command]
pub fn start_desktop(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
    token: String,
) -> Result<(), String> {
    trusted(&window, &state)?;
    if token.len() > 4096 || token.chars().any(char::is_control) {
        return Err("Invalid server token".into());
    }
    let mut session = state.session.lock().map_err(|e| e.to_string())?;
    if session.token != token {
        session.token = token;
        session.generation += 1;
        session.error.clear();
        drop(session);
        crate::routes::session_changed(window.app_handle());
        #[cfg(target_os = "macos")]
        crate::notch::native::clear(window.app_handle());
    }
    Ok(())
}
#[tauri::command]
pub async fn notification_status(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
) -> Result<Value, String> {
    trusted(&window, &state)?;
    let session = state.session.lock().map_err(|e| e.to_string())?;
    Ok(
        json!({"enabled":!session.token.is_empty(),"notch":crate::notch::status(window.app_handle()),"error":if session.error.is_empty(){&session.delivery_error}else{&session.error}}),
    )
}
#[tauri::command]
pub async fn test_notification(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
) -> Result<(), String> {
    trusted(&window, &state)?;
    let app = window.app_handle().clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        show_notification(
            &app,
            "Kindred notifications",
            "You’ll be notified when a bot finishes or needs your input.",
            None,
            None,
            true,
        )
    })
    .await
    .map_err(|e| e.to_string())?;
    state.notification_error(result.as_ref().err().cloned().unwrap_or_default());
    result
}

pub fn watch(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let Ok(client) = crate::routes::blocking()
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::none())
            .build()
        else {
            return;
        };
        let mut cursor = None;
        let mut generation = 0;
        loop {
            let state = app.state::<Desktop>();
            let (token, next_generation) = {
                let session = state.session.lock().unwrap();
                (session.token.clone(), session.generation)
            };
            if next_generation != generation {
                cursor = None;
                generation = next_generation;
            }
            if !token.is_empty() {
                let mut url = state.origin.join("/api/notifications").unwrap();
                if let Some(c) = cursor {
                    url.query_pairs_mut().append_pair("after", &format!("{c}"));
                }
                let result = (|| -> Result<Value, String> {
                    let response = client
                        .get(url)
                        .bearer_auth(&token)
                        .send()
                        .map_err(|_| "Notification connection unavailable")?;
                    if !response.status().is_success() {
                        return Err(format!(
                            "Notification connection returned HTTP {}",
                            response.status().as_u16()
                        ));
                    }
                    let mut bytes = Vec::new();
                    response
                        .take(512 * 1024 + 1)
                        .read_to_end(&mut bytes)
                        .map_err(|_| "Could not read notification response")?;
                    if bytes.len() > 512 * 1024 {
                        return Err("Notification response exceeded limit".into());
                    }
                    serde_json::from_slice(&bytes)
                        .map_err(|_| "Invalid notification response".into())
                })();
                #[cfg(windows)]
                let portraits: Vec<Option<std::path::PathBuf>> = Vec::new();
                #[cfg(not(windows))]
                let portraits: Vec<_> = result
                    .as_ref()
                    .ok()
                    .and_then(|data| data["items"].as_array())
                    .map(|items| {
                        items
                            .iter()
                            .take(100)
                            .map(|item| notification_portrait(&app, &client, &token, item))
                            .collect()
                    })
                    .unwrap_or_default();
                if let Some(next) = deliver_notifications(
                    &state.session,
                    generation,
                    result,
                    |index, item, title, body| {
                        show_notification(
                            &app,
                            title,
                            body,
                            portraits.get(index).and_then(|p| p.as_deref()),
                            Some((
                                generation,
                                json!({"id":item["id"],"chat_id":item["chat_id"],"bot_id":item["bot_id"],"kind":item["kind"],"avatar":item["avatar"],"reduced_motion":item["reduced_motion"]}),
                            )),
                            false,
                        )
                    },
                ) {
                    cursor = Some(next);
                }
            }
            // Wait out the fallback interval unless the page reports a change first.
            let (woken, signal) = &state.wake;
            let guard = woken.lock().unwrap();
            let (mut guard, _) = signal
                .wait_timeout_while(guard, Duration::from_secs(3), |woken| !*woken)
                .unwrap();
            *guard = false;
        }
    });
}
/// The page asks for a clicked notification it may have missed while reloading.
/// Each click is handed out once, only within a minute and only to the same session.
#[tauri::command]
pub fn take_notification_open(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
) -> Result<Value, String> {
    trusted(&window, &state)?;
    let taken = state.pending_open.lock().map_err(|e| e.to_string())?.take();
    let generation = state.session.lock().map_err(|e| e.to_string())?.generation;
    Ok(taken
        .filter(|(at, from, _)| *from == generation && at.elapsed() < Duration::from_secs(60))
        .map(|(_, _, item)| item)
        .unwrap_or(Value::Null))
}
#[tauri::command]
pub fn wake_notifications(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
) -> Result<(), String> {
    trusted(&window, &state)?;
    let (woken, signal) = &state.wake;
    *woken.lock().map_err(|e| e.to_string())? = true;
    signal.notify_one();
    Ok(())
}

// Native delivery can wait on the desktop notification service. Never hold the
// session mutex across it: Settings and profile switching also need that lock.
fn deliver_notifications(
    session: &Mutex<Session>,
    generation: u64,
    result: Result<Value, String>,
    mut show: impl FnMut(usize, &Value, &str, &str) -> Result<(), String>,
) -> Option<i64> {
    let data = {
        let mut state = session.lock().unwrap();
        if state.generation != generation {
            return None;
        }
        match result {
            Ok(data) => {
                state.error.clear();
                data
            }
            Err(error) => {
                state.error = error;
                return None;
            }
        }
    };
    if let Some(items) = data["items"].as_array() {
        for (index, item) in items.iter().take(100).enumerate() {
            if session.lock().unwrap().generation != generation {
                return None;
            }
            let title = item["title"].as_str().unwrap_or("Kindred");
            let body = item["body"]
                .as_str()
                .unwrap_or("Open Kindred for an update.");
            if title.len() > 240 || body.len() > 1000 {
                continue;
            }
            let error = show(index, item, title, body)
                .err()
                .map(|e| format!("Notifications unavailable: {e}"))
                .unwrap_or_default();
            let mut state = session.lock().unwrap();
            if state.generation != generation {
                return None;
            }
            state.delivery_error = error;
        }
    }
    data["cursor"].as_i64()
}
#[cfg(test)]
#[test]
fn windows_gpu_override_preserves_the_webview_proxy() {
    let proxy = tauri::Url::parse("http://127.0.0.1:51234/").unwrap();
    assert_eq!(browser_args(Some(&proxy), true), None);
    assert_eq!(browser_args(None, true), None);
    assert_eq!(browser_args(None, false).as_deref(), Some("--disable-gpu"));
    assert_eq!(
        browser_args(Some(&proxy), false).as_deref(),
        Some("--disable-gpu --proxy-server=http://127.0.0.1:51234")
    );
}

#[cfg(test)]
mod responsiveness_tests {
    use super::*;
    #[test]
    fn notification_delivery_does_not_block_settings_or_cross_sessions() {
        let session = Mutex::new(Session::default());
        let mut calls = 0;
        let next = deliver_notifications(
            &session,
            0,
            Ok(json!({"items":[{},{}],"cursor":2})),
            |_, _, _, _| {
                calls += 1;
                // A stalled native service must leave status and sign-out usable.
                let mut state = session.try_lock().expect("delivery held the session lock");
                state.generation += 1;
                Ok(())
            },
        );
        assert_eq!(calls, 1);
        assert_eq!(next, None);
    }
}

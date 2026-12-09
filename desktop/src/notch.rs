//! Local, non-activating macOS notch surface. No server credentials enter it.
//!
//! The surface has three looks, all one black silhouette grown from the camera
//! housing: "wings" beside the notch while bots work, a "card" that opens
//! downward for a message, and a "panel" listing working bots on hover. The
//! native window keeps one fixed frame for all of them and passes clicks
//! through wherever the silhouette is not drawn, so changing shape never
//! resizes the webview mid-animation.
use serde_json::{Value, json};
#[cfg(target_os = "macos")]
use tauri::Manager;

#[tauri::command]
pub fn set_notch_notifications(
    window: crate::surface::Surface,
    state: tauri::State<'_, crate::desktop::Desktop>,
    enabled: bool,
    activity: Option<bool>,
) -> Result<(), String> {
    crate::desktop::trusted(&window, &state)?;
    #[cfg(target_os = "macos")]
    {
        let app = window.app_handle();
        let settings = app.state::<native::Notch>();
        let mut inner = settings.0.lock().unwrap();
        let activity = activity.unwrap_or(inner.activity_enabled);
        crate::local_files::atomic(
            &native::path()?,
            &json!({"enabled":enabled,"activity":activity}),
        )
        .map_err(|e| e.to_string())?;
        inner.enabled = enabled;
        inner.activity_enabled = activity;
        if !enabled {
            inner.queue.clear();
        }
        drop(inner);
        native::sync(app)?;
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (enabled, activity);
        Err("Notch notifications require the macOS app".into())
    }
}

/// The connected window reports which bots are working so the notch can show
/// them beside the camera. Only display fields are kept; see `activity`.
#[tauri::command]
pub fn set_notch_activity(
    window: crate::surface::Surface,
    state: tauri::State<'_, crate::desktop::Desktop>,
    items: Value,
    reduced_motion: Option<bool>,
) -> Result<(), String> {
    crate::desktop::trusted(&window, &state)?;
    let items = activity(&items);
    #[cfg(target_os = "macos")]
    {
        return native::set_activity(window.app_handle(), items, reduced_motion == Some(true));
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (items, reduced_motion);
        Ok(())
    }
}

pub fn status(app: &tauri::AppHandle) -> Value {
    #[cfg(target_os = "macos")]
    {
        let inner = app.state::<native::Notch>();
        let inner = inner.0.lock().unwrap();
        return json!({"supported":true,"enabled":inner.enabled,"activity":inner.activity_enabled});
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        json!({"supported":false,"enabled":false,"activity":false})
    }
}

#[tauri::command]
pub fn notch_action(
    window: crate::surface::Surface,
    action: String,
    id: Option<String>,
    mode: Option<String>,
) -> Result<Value, String> {
    let url = window.url().map_err(|e| e.to_string())?;
    if window.label() != "notch-alert" || !bundled(&url) {
        return Err("Only the bundled notification surface can control this alert".into());
    }
    #[cfg(target_os = "macos")]
    {
        return native::action(window.app_handle(), &action, id.as_deref(), mode.as_deref());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (action, id, mode);
        Err("Notch notifications require the macOS app".into())
    }
}

fn bundled(url: &tauri::Url) -> bool {
    ((url.scheme() == "tauri" && url.host_str() == Some("localhost"))
        || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost")))
        && url.path() == "/notch.html"
}

#[cfg(any(target_os = "macos", test))]
#[path = "notch_geometry.rs"]
mod geometry;

/// What the surface is drawing. The renderer reports it; native code uses it
/// only to decide where clicks land.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Hidden,
    Wings,
    Card,
    Panel,
}
impl Mode {
    #[cfg(any(target_os = "macos", test))]
    fn parse(value: Option<&str>) -> Option<Self> {
        match value? {
            "wings" => Some(Self::Wings),
            "card" => Some(Self::Card),
            "panel" => Some(Self::Panel),
            _ => None,
        }
    }
}

/// Single-line display text: no control characters, collapsed whitespace,
/// and at most `limit` characters including the ellipsis.
#[cfg(any(target_os = "macos", test))]
fn clean(text: &str, limit: usize) -> String {
    let words = text
        .chars()
        .map(|c| if c.is_control() || c.is_whitespace() { ' ' } else { c })
        .filter(|c| !matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
        .collect::<String>();
    let line = words.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.chars().count() <= limit {
        return line;
    }
    let cut: String = line.chars().take(limit.saturating_sub(1)).collect();
    format!("{}…", cut.trim_end())
}

/// Avatar descriptions are rendered by the bundled character code. Accept a
/// small plain object only.
#[cfg(any(target_os = "macos", test))]
fn avatar(value: &Value) -> Value {
    if value.is_object() && value.to_string().len() <= 4096 {
        value.clone()
    } else {
        Value::Null
    }
}

#[cfg(any(target_os = "macos", test))]
fn identifier(value: &Value, limit: usize) -> Option<String> {
    let value = value.as_str()?;
    (!value.is_empty()
        && value.len() <= limit
        && value.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ':' | '.')))
    .then(|| value.to_owned())
}

/// Sanitized working bots, newest list from the connected window. At most six
/// bots; each keeps its run and conversation privately for "open" and exposes
/// only a name, avatar, short label and start time to the surface.
#[cfg(any(target_os = "macos", test))]
fn activity(items: &Value) -> Vec<Value> {
    let Some(items) = items.as_array() else {
        return Vec::new();
    };
    let mut out: Vec<Value> = Vec::new();
    for item in items.iter().take(24) {
        let (Some(id), Some(bot_id)) = (identifier(&item["id"], 80), identifier(&item["bot_id"], 80)) else {
            continue;
        };
        if out.iter().any(|v| v["bot_id"] == bot_id.as_str()) {
            continue;
        }
        let name = clean(item["name"].as_str().unwrap_or(""), 60);
        let started = item["started"].as_f64().filter(|v| v.is_finite() && *v > 0.).unwrap_or(0.);
        out.push(json!({
            "id": id,
            "bot_id": bot_id,
            "chat_id": identifier(&item["chat_id"], 120).unwrap_or_default(),
            "name": if name.is_empty() { "Bot".into() } else { name },
            "label": clean(item["label"].as_str().unwrap_or(""), 90),
            "avatar": avatar(&item["avatar"]),
            "started": started,
        }));
        if out.len() == 6 {
            break;
        }
    }
    out
}

/// The fields of a working bot the surface may see.
#[cfg(any(target_os = "macos", test))]
fn public_activity(item: &Value) -> Value {
    json!({"id":item["id"],"name":item["name"],"label":item["label"],"avatar":item["avatar"],"started":item["started"]})
}

#[cfg(any(target_os = "macos", test))]
fn kind(value: &Value) -> &'static str {
    match value.as_str() {
        Some("question") => "question",
        Some("user_action") => "user_action",
        Some("approval") => "approval",
        Some("reminder") => "reminder",
        Some("run_finished") => "run_finished",
        _ => "",
    }
}

// The card shows the same short preview a system banner would, capped and
// flattened to one paragraph. The full body stays native for the banner fallback.
#[cfg(any(target_os = "macos", test))]
fn alert_payload(
    id: &str,
    title: &str,
    kind: &str,
    body: &str,
    avatar: &Value,
    queued: usize,
) -> Value {
    json!({"id":id,"title":clean(title,60),"kind":kind,"preview":clean(body,160),"avatar":avatar,"queued":queued})
}

/// Alerts retired because Kindred came forward stay openable briefly: the
/// click that opens one is usually what brought Kindred forward, and macOS
/// activates the app on mouse-down, before the click reaches the surface.
#[cfg(any(target_os = "macos", test))]
const RETIRED_OPENABLE: std::time::Duration = std::time::Duration::from_secs(10);

#[cfg(any(target_os = "macos", test))]
fn recall<T>(
    retired: &mut std::collections::VecDeque<(std::time::Instant, String, T)>,
    id: &str,
    now: std::time::Instant,
) -> Option<T> {
    retired.retain(|(at, ..)| now.saturating_duration_since(*at) < RETIRED_OPENABLE);
    let at = retired.iter().position(|(_, key, _)| key == id)?;
    retired.remove(at).map(|(.., value)| value)
}

/// One fixed window under the camera, tall enough for the largest shape.
#[cfg(any(target_os = "macos", test))]
fn frame(x: f64, y: f64, width: f64, height: f64, inset: f64, bridge: f64) -> [f64; 5] {
    let top = inset.clamp(0., 96.).max(12.);
    let window_width = (bridge.max(120.) + 200.).min((width - 24.).max(1.));
    let window_height = (top + 150.).min(height);
    [
        x + (width - window_width) / 2.,
        y + height - window_height,
        window_width,
        window_height,
        top,
    ]
}

/// Whether a window-local point (top-left origin) is over the drawn silhouette.
/// Mirrors the shapes in `ui/notch.js`; everywhere else clicks pass through.
#[cfg(any(target_os = "macos", test))]
fn hit(mode: Mode, x: f64, y: f64, window_width: f64, top: f64, bridge: f64, notched: bool, rows: usize) -> bool {
    let bridge = bridge.max(120.);
    let card = bridge / 2. + 92.;
    let (half, height) = match mode {
        Mode::Hidden => return false,
        Mode::Wings if notched => (bridge / 2. + 40., top),
        Mode::Wings => (76., top + 28.),
        Mode::Card => (card + 3., top + 82.),
        Mode::Panel => (card, top + 20. + 40. * rows.clamp(1, 3) as f64),
    };
    x.is_finite() && y.is_finite() && (x - window_width / 2.).abs() <= half && (0. ..=height).contains(&y)
}

#[cfg(target_os = "macos")]
pub mod native {
    use super::*;
    use objc2::{MainThreadMarker, sel};
    use objc2_app_kit::{NSApplication, NSScreen, NSStatusWindowLevel, NSWindow, NSWindowCollectionBehavior};
    use objc2_foundation::{NSObjectProtocol, NSPoint, NSRect, NSSize};
    use std::{
        collections::VecDeque,
        path::PathBuf,
        sync::Mutex,
        time::{Duration, Instant},
    };
    use tauri::Emitter;

    // A working list that stops being refreshed (a stalled main window) fades
    // out instead of claiming work forever. The main window resends every minute.
    const ACTIVITY_LIFETIME: Duration = Duration::from_secs(300);

    pub struct Alert {
        id: String,
        title: String,
        kind: &'static str,
        body: String,
        avatar: Value,
        reduced_motion: bool,
        portrait: Option<PathBuf>,
        destination: Option<(u64, Value)>,
        started: Option<Instant>,
        presented: bool,
        test: bool,
    }
    pub struct Inner {
        pub enabled: bool,
        pub activity_enabled: bool,
        pub queue: VecDeque<Alert>,
        retired: VecDeque<(Instant, String, Option<(u64, Value)>)>,
        activity: Vec<Value>,
        activity_at: Option<(Instant, u64)>,
        reduced_motion: bool,
        mode: Mode,
        top: f64,
        bridge: f64,
        notched: bool,
        app_active: bool,
        pointer_in_window: bool,
        idle_since: Option<Instant>,
    }
    pub struct Notch(pub Mutex<Inner>);
    impl Default for Notch {
        fn default() -> Self {
            let saved = path()
                .ok()
                .and_then(|p| std::fs::read(p).ok())
                .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
                .unwrap_or_default();
            Self(Mutex::new(Inner {
                enabled: saved["enabled"] == true,
                activity_enabled: saved["activity"] != false,
                queue: VecDeque::new(),
                retired: VecDeque::new(),
                activity: Vec::new(),
                activity_at: None,
                reduced_motion: false,
                mode: Mode::Hidden,
                top: 32.,
                bridge: 176.,
                notched: false,
                app_active: true,
                pointer_in_window: false,
                idle_since: None,
            }))
        }
    }
    impl Inner {
        fn activity_shown(&self) -> bool {
            self.enabled && self.activity_enabled && self.notched && !self.activity.is_empty()
        }
    }
    pub fn path() -> Result<PathBuf, String> {
        Ok(crate::local_files::install_root()
            .map_err(|e| e.to_string())?
            .join("notch-notifications.json"))
    }
    fn window(app: &tauri::AppHandle) -> Result<tauri::WebviewWindow, String> {
        if let Some(window) = app.get_webview_window("notch-alert") {
            return Ok(window);
        }
        tauri::WebviewWindowBuilder::new(
            app,
            "notch-alert",
            tauri::WebviewUrl::App("notch.html".into()),
        )
        .title("Kindred notification")
        .inner_size(376., 182.)
        .decorations(false)
        .resizable(false)
        .transparent(true)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .accept_first_mouse(true)
        .on_navigation(bundled)
        .build()
        .map_err(|e| e.to_string())
    }
    /// Camera clearance for the display Kindred is on. All NSScreen access
    /// happens on Tauri's main thread; Cocoa's global coordinate space handles
    /// Retina, negative origins and vertically stacked displays.
    fn display(app: &tauri::AppHandle) -> Result<[f64; 6], String> {
        let mtm = MainThreadMarker::new().ok_or("Display layout requires the main thread")?;
        let main = crate::surface::Surface::main(app);
        let screen = main
            .and_then(|w| w.ns_window().ok())
            .and_then(|p| unsafe { (&*p.cast::<NSWindow>()).screen() })
            .or_else(|| NSScreen::mainScreen(mtm))
            .ok_or("No display available")?;
        let frame = screen.frame();
        let inset = if screen.respondsToSelector(sel!(safeAreaInsets)) {
            screen.safeAreaInsets().top
        } else {
            0.
        };
        let (aux_height, aux_gap) = if screen.respondsToSelector(sel!(auxiliaryTopRightArea))
            && screen.respondsToSelector(sel!(auxiliaryTopLeftArea)) {
            let left = screen.auxiliaryTopLeftArea();
            let right = screen.auxiliaryTopRightArea();
            if left.size.width > 0. && right.size.width > 0. {
                (left.size.height.max(right.size.height), right.origin.x - left.origin.x - left.size.width)
            } else { (0., 0.) }
        } else { (0., 0.) };
        let (top, bridge) = super::geometry::clearance(inset, aux_height, aux_gap);
        let bridge = bridge.min((frame.size.width - 64.).max(1.));
        Ok([frame.origin.x, frame.origin.y, frame.size.width, frame.size.height, top, bridge])
    }
    /// Remembers the display metrics so callers off the main thread can tell
    /// whether working bots belong beside a camera housing.
    fn measure(app: &tauri::AppHandle) -> Result<[f64; 6], String> {
        let metrics = display(app)?;
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        inner.top = metrics[4].clamp(0., 96.).max(12.);
        inner.bridge = metrics[5].max(120.);
        inner.notched = metrics[4] > 0.;
        Ok(metrics)
    }
    fn layout(app: &tauri::AppHandle, window: &tauri::WebviewWindow) -> Result<Value, String> {
        let [x, y, width, height, top, bridge] = measure(app)?;
        let [x, y, width, height, safe_top] = super::frame(x, y, width, height, top, bridge);
        let rect = NSRect::new(NSPoint::new(x, y), NSSize::new(width, height));
        let native = window.ns_window().map_err(|e| e.to_string())?;
        let native = unsafe { &*native.cast::<NSWindow>() };
        native.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary
                | NSWindowCollectionBehavior::IgnoresCycle,
        );
        native.setLevel(NSStatusWindowLevel);
        native.setHidesOnDeactivate(false);
        if native.frame() != rect {
            native.setFrame_display(rect, true);
        }
        Ok(json!({"top":safe_top,"notched":top>0.,"bridge_width":bridge}))
    }
    fn app_active() -> Result<bool, String> {
        let mtm = MainThreadMarker::new().ok_or("Application focus requires the main thread")?;
        Ok(NSApplication::sharedApplication(mtm).isActive())
    }
    fn conceal(app: &tauri::AppHandle) -> Result<(), String> {
        {
            let state = app.state::<Notch>();
            let mut inner = state.0.lock().unwrap();
            inner.mode = Mode::Hidden;
            inner.idle_since = None;
            inner.pointer_in_window = false;
        }
        if let Some(window) = app.get_webview_window("notch-alert") {
            window.hide().map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    fn suppress_foreground(app: &tauri::AppHandle) -> Result<bool, String> {
        if !app_active()? { return Ok(false); }
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        let was_shown = inner.mode != Mode::Hidden;
        if inner.queue.iter().any(|alert| !alert.presented && !alert.test && crate::desktop::current_destination(app, &alert.destination)) {
            crate::notification_sound::play_notch(app, false);
        }
        // Explicit tests must remain visible even from the focused settings window.
        // Real alerts are discarded when the app becomes active; working bots
        // are kept and return beside the notch when Kindred is in the background.
        // A shown alert stays openable for a moment: clicking it is often what
        // made Kindred active, and its "open" must still reach the right chat.
        let now = Instant::now();
        let shown: Vec<_> = inner.queue.iter()
            .filter(|alert| alert.presented && !alert.test)
            .map(|alert| (now, alert.id.clone(), alert.destination.clone()))
            .collect();
        inner.retired.extend(shown);
        while inner.retired.len() > 12 { inner.retired.pop_front(); }
        inner.queue.retain(|alert| alert.test);
        if !inner.queue.is_empty() { return Ok(false); }
        drop(inner);
        conceal(app)?;
        if was_shown {
            if let Some(window) = app.get_webview_window("notch-alert") {
                let _ = window.emit("kindred-notch-changed", ());
            }
        }
        Ok(true)
    }
    pub fn sync(app: &tauri::AppHandle) -> Result<(), String> {
        if suppress_foreground(app)? { return Ok(()); }
        // Working bots stay beside a camera housing only; on other displays
        // the surface would float over windows for minutes at a time.
        let _ = measure(app);
        let generation = app.state::<crate::desktop::Desktop>().session_generation();
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        inner
            .queue
            .retain(|a| a.destination.as_ref().is_none_or(|(g, _)| *g == generation));
        if inner.activity_at.is_some_and(|(_, g)| g != generation) {
            inner.activity.clear();
            inner.activity_at = None;
        }
        if let Some(alert) = inner.queue.front_mut() {
            alert.started.get_or_insert_with(Instant::now);
        }
        if !inner.queue.is_empty() || inner.activity_shown() {
            inner.idle_since = None;
            drop(inner);
            let window = window(app)?;
            let _ = layout(app, &window)?;
            window
                .emit("kindred-notch-changed", ())
                .map_err(|e| e.to_string())?;
        } else if let Some(window) = app.get_webview_window("notch-alert") {
            // Let the surface fold back into the notch, then hide; the watch
            // loop hides it anyway if the renderer does not answer.
            if inner.mode == Mode::Hidden {
                drop(inner);
                conceal(app)?;
            } else {
                inner.idle_since.get_or_insert_with(Instant::now);
                drop(inner);
            }
            let _ = window.emit("kindred-notch-changed", ());
        }
        Ok(())
    }
    pub fn clear(app: &tauri::AppHandle) {
        {
            let state = app.state::<Notch>();
            let mut inner = state.0.lock().unwrap();
            inner.queue.clear();
            inner.retired.clear();
            inner.activity.clear();
            inner.activity_at = None;
        }
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            let _ = sync(&handle);
        });
    }
    pub fn set_activity(app: &tauri::AppHandle, items: Vec<Value>, reduced_motion: bool) -> Result<(), String> {
        let generation = app.state::<crate::desktop::Desktop>().session_generation();
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        let changed = inner.activity != items || inner.reduced_motion != reduced_motion;
        inner.activity = items;
        inner.reduced_motion = reduced_motion;
        inner.activity_at = Some((Instant::now(), generation));
        if !changed || !inner.enabled {
            return Ok(());
        }
        drop(inner);
        sync(app)
    }
    pub fn show(
        app: &tauri::AppHandle,
        title: &str,
        body: &str,
        portrait: Option<&std::path::Path>,
        destination: &Option<(u64, Value)>,
        test: bool,
    ) -> Result<bool, String> {
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        if !inner.enabled || inner.queue.len() >= 12 {
            return Ok(false);
        }
        let item = destination
            .as_ref()
            .map(|(_, v)| v)
            .cloned()
            .unwrap_or_default();
        let id = uuid::Uuid::new_v4().to_string();
        inner.queue.push_back(Alert {
            id: id.clone(),
            title: title.into(),
            kind: super::kind(&item["kind"]),
            body: body.into(),
            avatar: super::avatar(&item["avatar"]),
            reduced_motion: item["reduced_motion"] == true,
            portrait: portrait.map(ToOwned::to_owned),
            destination: destination.clone(),
            started: None,
            presented: false,
            test,
        });
        drop(inner);
        let handle = app.clone();
        let (send, receive) = std::sync::mpsc::sync_channel(1);
        let dispatched = app
            .run_on_main_thread(move || {
                let _ = send.send(sync(&handle));
            })
            .map_err(|e| e.to_string());
        let result = dispatched.and_then(|_| {
            receive
                .recv_timeout(Duration::from_secs(4))
                .map_err(|_| "Notification window did not respond".to_string())
                .and_then(|r| r)
        });
        if result.is_err() {
            let mut inner = state.0.lock().unwrap();
            let Some(at) = inner.queue.iter().position(|a| a.id == id) else {
                // The watchdog already delivered the fallback, or the user
                // cleared this alert. Do not send a second system banner.
                return Ok(true);
            };
            inner.queue.remove(at);
            drop(inner);
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                let _ = sync(&handle);
            });
        }
        result.map(|_| true)
    }
    pub fn action(app: &tauri::AppHandle, action: &str, id: Option<&str>, mode: Option<&str>) -> Result<Value, String> {
        // Synchronous Tauri commands execute on the main thread.
        // Recheck before presenting, and clear an existing alert on focus return.
        // A click may itself activate the app before this command arrives.
        if !matches!(action, "open" | "open_activity") && suppress_foreground(app)? { return Ok(Value::Null); }
        let generation = app.state::<crate::desktop::Desktop>().session_generation();
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        inner
            .queue
            .retain(|a| a.destination.as_ref().is_none_or(|(g, _)| *g == generation));
        if inner.activity_at.is_some_and(|(_, g)| g != generation) {
            inner.activity.clear();
            inner.activity_at = None;
        }
        match action {
            "state" => {
                drop(inner);
                let window = window(app)?;
                let layout = layout(app, &window)?;
                let inner = state.0.lock().unwrap();
                // Lets the surface hand an expiring alert to the next without collapsing.
                let queued = inner.queue.len().saturating_sub(1);
                let alert = inner.queue.front().map(|a| {
                    super::alert_payload(&a.id, &a.title, a.kind, &a.body, &a.avatar, queued)
                });
                let activity: Vec<Value> = if inner.activity_shown() {
                    inner.activity.iter().map(super::public_activity).collect()
                } else {
                    Vec::new()
                };
                if alert.is_none() && activity.is_empty() {
                    return Ok(Value::Null);
                }
                let reduced_motion = inner.queue.front().map_or(inner.reduced_motion, |a| a.reduced_motion);
                drop(inner);
                Ok(json!({
                    "alert": alert,
                    "activity": activity,
                    "reduced_motion": reduced_motion,
                    "layout": layout,
                    "visible": window.is_visible().unwrap_or(false),
                }))
            }
            "present" => {
                let target = Mode::parse(mode).filter(|m| matches!(m, Mode::Card | Mode::Wings)).ok_or("Unknown notch mode")?;
                if target == Mode::Card {
                    let Some(alert) = inner.queue.front_mut().filter(|a| id == Some(a.id.as_str())) else {
                        return Ok(Value::Null);
                    };
                    if !alert.presented { crate::notification_sound::play_notch(app, alert.test); }
                    alert.presented = true;
                    alert.started = Some(Instant::now());
                } else if !inner.activity_shown() {
                    return Ok(Value::Null);
                }
                inner.mode = target;
                inner.idle_since = None;
                drop(inner);
                let window = window(app)?;
                let _ = layout(app, &window)?;
                let native = window.ns_window().map_err(|e| e.to_string())?;
                let native = unsafe { &*native.cast::<NSWindow>() };
                // Clicks pass through until the pointer is over the silhouette.
                native.setIgnoresMouseEvents(true);
                // Do not makeKeyAndOrderFront: showing a notification must never
                // activate Kindred or interrupt typing in another application.
                native.orderFrontRegardless();
                track_pointer(app);
                Ok(Value::Null)
            }
            "mode" => {
                let target = Mode::parse(mode).ok_or("Unknown notch mode")?;
                if inner.mode != Mode::Hidden {
                    inner.mode = target;
                }
                Ok(Value::Null)
            }
            "hidden" => {
                let wanted = !inner.queue.is_empty() || inner.activity_shown();
                drop(inner);
                conceal(app)?;
                // Something arrived while folding away: start again from the notch.
                if wanted {
                    if let Some(window) = app.get_webview_window("notch-alert") {
                        let _ = window.emit("kindred-notch-changed", ());
                    }
                }
                Ok(Value::Null)
            }
            "open_activity" => {
                let Some(item) = inner.activity.iter().find(|v| id.is_some_and(|id| v["id"] == id)) else {
                    return Ok(Value::Null);
                };
                let destination = Some((
                    generation,
                    json!({"chat_id":item["chat_id"],"bot_id":item["bot_id"]}),
                ));
                drop(inner);
                crate::desktop::open_notification(app, &destination);
                Ok(Value::Null)
            }
            "hold" | "release" | "dismiss" | "open" => {
                let Some(alert) = inner.queue.front_mut().filter(|a| id == Some(a.id.as_str())) else {
                    // The click activated Kindred and the alert was retired a
                    // moment before its "open" arrived: still go where it points.
                    if action == "open" {
                        let destination = id.and_then(|id| super::recall(&mut inner.retired, id, Instant::now()));
                        drop(inner);
                        if let Some(destination) = destination {
                            crate::desktop::open_notification(app, &destination);
                        }
                    }
                    return Ok(Value::Null);
                };
                if matches!(action, "hold" | "release") {
                    // Renew while hovered; if the renderer stops responding the
                    // watchdog still expires this alert instead of pinning it forever.
                    if alert.presented { alert.started = Some(Instant::now()); }
                    return Ok(Value::Null);
                }
                let alert = inner.queue.pop_front().unwrap();
                drop(inner);
                if action == "open" {
                    crate::desktop::open_notification(app, &alert.destination);
                }
                sync(app)?;
                Ok(Value::Null)
            }
            _ => Err("Unknown notification action".into()),
        }
    }
    fn on_main(app: &tauri::AppHandle, work: impl FnOnce(&tauri::AppHandle) + Send + 'static) {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || work(&handle));
    }
    pub fn watch(app: tauri::AppHandle) {
        std::thread::spawn(move || {
            let mut tick: u64 = 0;
            loop {
                std::thread::sleep(Duration::from_millis(100));
                tick = tick.wrapping_add(1);
                let state = app.state::<Notch>();
                let mut inner = state.0.lock().unwrap();
                if inner.mode != Mode::Hidden {
                    on_main(&app, track_pointer);
                }
                if tick % 5 != 0 {
                    continue;
                }
                // Working bots come back beside the notch when Kindred moves
                // to the background, and step aside when it is in front.
                if inner.enabled && (!inner.activity.is_empty() || !inner.queue.is_empty()) {
                    on_main(&app, |app| {
                        let Ok(active) = app_active() else { return };
                        let state = app.state::<Notch>();
                        let mut inner = state.0.lock().unwrap();
                        let changed = inner.app_active != active;
                        inner.app_active = active;
                        drop(inner);
                        if changed {
                            let _ = sync(app);
                        }
                    });
                }
                if inner.activity_at.is_some_and(|(at, _)| at.elapsed() >= ACTIVITY_LIFETIME) {
                    inner.activity.clear();
                    inner.activity_at = None;
                    on_main(&app, |app| { let _ = sync(app); });
                }
                if inner.idle_since.is_some_and(|at| at.elapsed() >= Duration::from_secs(2)) {
                    inner.idle_since = None;
                    on_main(&app, |app| { let _ = conceal(app); });
                }
                let expired = inner.queue.front().is_some_and(|a| {
                    a.started.is_some_and(|start| {
                        let seconds = start.elapsed().as_secs();
                        if !a.presented {
                            seconds >= 5
                        } else {
                            seconds >= 6
                        }
                    })
                });
                if !expired {
                    continue;
                }
                let alert = inner.queue.pop_front().unwrap();
                drop(inner);
                on_main(&app, |app| { let _ = sync(app); });
                // A broken/blocked webview must not consume an alert silently.
                if !alert.presented && crate::desktop::current_destination(&app, &alert.destination)
                {
                    let result = crate::desktop::show_system_notification(
                        &app,
                        &alert.title,
                        &alert.body,
                        alert.portrait.as_deref(),
                        alert.destination,
                    );
                    if let Err(error) = result {
                        app.state::<crate::desktop::Desktop>()
                            .notification_error(format!(
                                "Notch and system notifications unavailable: {error}"
                            ));
                    }
                }
            }
        });
    }
    // WKWebView's normal tracking area is active only in a key window. This
    // surface deliberately cannot become key, so read Cocoa's live pointer
    // position without activating it. Clicks pass through everywhere except
    // the drawn silhouette; the DOM only hears about the pointer while it is
    // inside the window, so an idle pair of wings costs one comparison a tick.
    fn track_pointer(app: &tauri::AppHandle) {
        let Some(_mtm) = MainThreadMarker::new() else { return };
        let Some(window) = app.get_webview_window("notch-alert") else { return };
        let Ok(native) = window.ns_window() else { return };
        let native = unsafe { &*native.cast::<NSWindow>() };
        if !native.isVisible() { return; }
        let point = native.mouseLocationOutsideOfEventStream();
        let size = native.frame().size;
        let (x, y) = (point.x, size.height - point.y);
        if !x.is_finite() || !y.is_finite() { return; }
        let inside = x >= 0. && y >= 0. && x <= size.width && y <= size.height;
        let state = app.state::<Notch>();
        let mut inner = state.0.lock().unwrap();
        let rows = if inner.activity_shown() { inner.activity.len() } else { 0 };
        let over = super::hit(inner.mode, x, y, size.width, inner.top, inner.bridge, inner.notched, rows);
        let tell = inside || inner.pointer_in_window;
        inner.pointer_in_window = inside;
        drop(inner);
        if native.ignoresMouseEvents() == over {
            native.setIgnoresMouseEvents(!over);
        }
        if !tell { return; }
        let _ = window.eval(&format!(r#"(() => {{
            const stage = document.getElementById('alert');
            if (!stage || stage.hidden) {{ window.__kindredNativeHover = false; return; }}
            const inside = {inside} && stage.contains(document.elementFromPoint({x}, {y}));
            if ((window.__kindredNativeHover === true) === inside) {{ window.__kindredNativeHover = inside; return; }}
            window.__kindredNativeHover = inside;
            stage.dispatchEvent(new PointerEvent(inside ? 'pointerenter' : 'pointerleave', {{pointerType: 'mouse', clientX: {x}, clientY: {y}}}));
        }})()"#));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn anchors_in_cocoa_points_on_notched_external_and_stacked_displays() {
        assert_eq!(
            frame(0., 0., 1512., 982., 32., 176.),
            [568., 800., 376., 182., 32.]
        );
        assert_eq!(
            frame(-1920., 0., 1920., 1080., 0., 240.),
            [-1180., 918., 440., 162., 12.]
        );
        assert_eq!(
            frame(0., 982., 2560., 1440., 0., 240.),
            [1060., 2260., 440., 162., 12.]
        );
        let narrow = frame(0., 0., 320., 480., 0., 300.);
        assert_eq!(narrow[0], 12.);
        assert_eq!(narrow[2], 296.);
    }
    #[test]
    fn clicks_land_only_on_the_drawn_silhouette() {
        // 376-point window centered on a 176-point notch, 32-point menu bar.
        let at = |mode, x, y, rows| hit(mode, x, y, 376., 32., 176., true, rows);
        assert!(!at(Mode::Hidden, 188., 10., 0));
        // Wings reach 40 points past each side of the camera, menu-bar high.
        assert!(at(Mode::Wings, 188. - 127., 16., 1));
        assert!(!at(Mode::Wings, 188. - 129., 16., 1));
        assert!(!at(Mode::Wings, 188., 40., 1));
        // The card opens downward; the empty window corners pass clicks through.
        assert!(at(Mode::Card, 30., 100., 0));
        assert!(!at(Mode::Card, 4., 100., 0));
        assert!(!at(Mode::Card, 188., 120., 0));
        // The panel grows by row.
        assert!(at(Mode::Panel, 188., 90., 1));
        assert!(!at(Mode::Panel, 188., 100., 1));
        assert!(at(Mode::Panel, 188., 170., 3));
        // External display: a small rounded stem.
        assert!(hit(Mode::Wings, 220., 30., 440., 12., 240., false, 1));
        assert!(!hit(Mode::Wings, 220., 45., 440., 12., 240., false, 1));
    }
    #[test]
    fn card_preview_is_one_short_clean_line() {
        let body = format!("Q4 summary\n\nis ready.\u{202e}\u{7} {}", "x".repeat(400));
        let value = alert_payload("a", "Harold", "question", &body, &json!({"shape":"round"}), 2);
        let mut keys: Vec<_> = value.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["avatar", "id", "kind", "preview", "queued", "title"]);
        let preview = value["preview"].as_str().unwrap();
        assert!(preview.starts_with("Q4 summary is ready. xxx"));
        assert_eq!(preview.chars().count(), 160);
        assert!(preview.ends_with('…'));
        assert!(!preview.chars().any(|c| c.is_control() || c == '\u{202e}'));
        assert_eq!(value["queued"], 2);
        assert_eq!(clean("  short  ", 160), "short");
    }
    #[test]
    fn working_bots_keep_display_fields_only() {
        let items = activity(&json!([
            {"id":"run-1","bot_id":"bot-1","chat_id":"dm-bot-1","name":"Ochrane\n","label":"Drafting the\tQ4 summary","avatar":{"shape":"round","color":"#7c5cff"},"started":1765300000.0,"token":"secret"},
            {"id":"run-2","bot_id":"bot-1","name":"Duplicate bot"},
            {"id":"bad id","bot_id":"bot-2","name":"Rejected"},
            {"id":"run-3","bot_id":"bot-3","name":"","avatar":"<svg>","started":-5},
            {"id":"run-4","bot_id":"bot-4","name":"Big","avatar":{"blob":"x".repeat(5000)}}
        ]));
        assert_eq!(items.len(), 3);
        assert_eq!(items[0]["name"], "Ochrane");
        assert_eq!(items[0]["label"], "Drafting the Q4 summary");
        assert_eq!(items[0]["chat_id"], "dm-bot-1");
        assert!(items[0].get("token").is_none());
        assert_eq!(items[1]["name"], "Bot");
        assert_eq!(items[1]["avatar"], Value::Null);
        assert_eq!(items[1]["started"], 0.);
        assert_eq!(items[2]["avatar"], Value::Null);
        let public = public_activity(&items[0]);
        let mut keys: Vec<_> = public.as_object().unwrap().keys().cloned().collect();
        keys.sort();
        assert_eq!(keys, ["avatar", "id", "label", "name", "started"]);
        let many: Vec<Value> = (0..10).map(|i| json!({"id":format!("r{i}"),"bot_id":format!("b{i}"),"name":"x"})).collect();
        assert_eq!(activity(&Value::Array(many)).len(), 6);
        assert!(activity(&json!({"id":"run"})).is_empty());
    }
    #[test]
    fn a_retired_alert_stays_openable_briefly_and_once() {
        use std::time::{Duration, Instant};
        let start = Instant::now();
        let mut retired = std::collections::VecDeque::new();
        retired.push_back((start, "ochrane".to_string(), "dm-ochrane"));
        retired.push_back((start, "perseus".to_string(), "dm-perseus"));
        // Clicking the Ochrane alert opens Ochrane, not whatever was retired first.
        assert_eq!(recall(&mut retired, "ochrane", start + Duration::from_millis(300)), Some("dm-ochrane"));
        assert_eq!(recall(&mut retired, "ochrane", start + Duration::from_millis(400)), None);
        assert_eq!(recall(&mut retired, "unknown", start), None);
        // Too late: a stale click must not navigate.
        assert_eq!(recall(&mut retired, "perseus", start + Duration::from_secs(11)), None);
        assert!(retired.is_empty());
    }
    #[test]
    fn only_known_kinds_and_modes_are_accepted() {
        assert_eq!(kind(&json!("question")), "question");
        assert_eq!(kind(&json!("<b>")), "");
        assert_eq!(kind(&Value::Null), "");
        assert_eq!(Mode::parse(Some("panel")), Some(Mode::Panel));
        assert_eq!(Mode::parse(Some("hidden")), None);
        assert_eq!(Mode::parse(None), None);
    }
    #[test]
    fn only_the_bundled_alert_document_is_trusted() {
        for url in [
            "tauri://localhost/notch.html",
            "http://tauri.localhost/notch.html",
        ] {
            assert!(bundled(&url.parse().unwrap()));
        }
        for url in [
            "https://server.test/notch.html",
            "tauri://foreign/notch.html",
            "http://evil.test/notch.html",
            "tauri://localhost/index.html",
        ] {
            assert!(!bundled(&url.parse().unwrap()));
        }
    }
}

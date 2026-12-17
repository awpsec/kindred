//! Keep the WebView, cookies, IPC permissions and native clients on one HTTPS
//! origin. Only the TCP destination changes. The local listener accepts CONNECT
//! for that origin alone and never terminates TLS or replays HTTP requests.
#[cfg(target_os = "macos")]
mod mac_network;
mod transport;

use crate::{desktop::Desktop, local_files, profiles};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    net::{IpAddr, SocketAddr},
    path::PathBuf,
    sync::{Arc, LazyLock, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, Url};
use tokio::{sync::Notify, time::sleep};
use transport::Router;

const MAX_BYTES: usize = 8192;
const MAX_ROUTES: usize = 16;
const TTL: u64 = 7 * 24 * 3600;
static ROUTERS: LazyLock<Mutex<HashMap<String, Arc<Router>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
struct Inventory {
    origin: String,
    server_id: String,
    addresses: Vec<SocketAddr>,
}

#[derive(Serialize, Deserialize)]
struct Saved {
    learned: u64,
    inventory: Inventory,
}

fn private(address: &SocketAddr) -> bool {
    address.port() != 0
        && match address {
            SocketAddr::V4(a) => {
                let [first, second, ..] = a.ip().octets();
                a.ip().is_private() || (first == 100 && (64..=127).contains(&second))
            }
            SocketAddr::V6(a) => a.scope_id() == 0 && a.ip().is_unique_local(),
        }
}

fn lan(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => a.is_private(),
        IpAddr::V6(a) => !a
            .octets()
            .starts_with(&[0xfd, 0x7a, 0x11, 0x5c, 0xa1, 0xe0]),
    }
}

impl Inventory {
    fn checked(mut self, origin: &str) -> Option<Self> {
        if self.origin != origin
            || uuid::Uuid::parse_str(&self.server_id).ok()?.is_nil()
            || self.addresses.len() > MAX_ROUTES
            || !self.addresses.iter().all(private)
        {
            return None;
        }
        self.addresses.sort_unstable();
        self.addresses.dedup();
        Some(self)
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn cache_path(origin: &str) -> Option<PathBuf> {
    Some(
        profiles::root()
            .ok()?
            .join(format!("routes-{}.json", profiles::key(origin, "routes"))),
    )
}

impl Saved {
    fn valid(self, origin: &str, at: u64) -> Option<Inventory> {
        if at.checked_sub(self.learned)? > TTL || self.inventory.addresses.is_empty() {
            return None;
        }
        self.inventory.checked(origin)
    }
}

fn cached(origin: &str) -> Option<Inventory> {
    let file = cache_path(origin)?;
    if std::fs::metadata(&file).ok()?.len() > MAX_BYTES as u64 {
        return None;
    }
    let saved: Saved = serde_json::from_slice(&std::fs::read(file).ok()?).ok()?;
    saved.valid(origin, now())
}

fn persist(origin: &str, inventory: Option<Inventory>) {
    let Some(path) = cache_path(origin) else {
        return;
    };
    if let Some(inventory) = inventory {
        let saved = Saved {
            learned: now(),
            inventory,
        };
        let _ = local_files::atomic(&path, &serde_json::json!(saved));
    } else {
        let _ = std::fs::remove_file(path);
    }
}

pub(crate) fn eligible(url: &Url) -> bool {
    url.scheme() == "https"
        && url.domain().is_some_and(|d| d != "localhost")
        && url.username().is_empty()
        && url.password().is_none()
}

pub(crate) fn current(url: &Url) -> Option<Url> {
    if !eligible(url) {
        return None;
    }
    ROUTERS
        .lock()
        .ok()?
        .get(&url.origin().ascii_serialization())
        .map(|r| r.proxy.clone())
}

fn register(origin: &str, inventory: Option<Inventory>) -> Option<Arc<Router>> {
    let mut routers = ROUTERS.lock().ok()?;
    if let Some(router) = routers.get(origin) {
        return Some(router.clone());
    }
    let router = Router::listen(Url::parse(origin).ok()?, inventory)?;
    routers.insert(origin.to_owned(), router.clone());
    Some(router)
}

// Native profile switch and migration can precede construction of the main window.
pub(crate) fn prepare(url: &Url) -> Option<Url> {
    if !eligible(url) {
        return None;
    }
    current(url).or_else(|| {
        let origin = url.origin().ascii_serialization();
        Some(register(&origin, Some(cached(&origin)?))?.proxy.clone())
    })
}

pub(crate) fn blocking() -> reqwest::blocking::ClientBuilder {
    reqwest::blocking::Client::builder().proxy(reqwest::Proxy::custom(current))
}

pub(crate) fn asynchronous() -> reqwest::ClientBuilder {
    reqwest::Client::builder().proxy(reqwest::Proxy::custom(current))
}

// A missing endpoint or a fresh empty inventory revokes old routes. A
// temporary network error leaves the last known paths available for recovery.
async fn discover(origin: &str, token: &str) -> Option<Option<Inventory>> {
    let mut response = asynchronous()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(6))
        .build()
        .ok()?
        .get(format!("{origin}/api/connection-routes"))
        .bearer_auth(token)
        .send()
        .await
        .ok()?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Some(None);
    }
    if response.status() != reqwest::StatusCode::OK {
        return None;
    }
    let mut bytes = Vec::new();
    while let Some(part) = response.chunk().await.ok()? {
        if bytes.len() + part.len() > MAX_BYTES {
            return None;
        }
        bytes.extend_from_slice(&part);
    }
    decode_inventory(origin, &bytes)
}

fn decode_inventory(origin: &str, bytes: &[u8]) -> Option<Option<Inventory>> {
    // A malformed response is a failed check, not a revocation of good paths.
    let valid = serde_json::from_slice::<Inventory>(bytes)
        .ok()?
        .checked(origin)?;
    Some((!valid.addresses.is_empty()).then_some(valid))
}

struct Connections {
    router: Option<Arc<Router>>,
    requested: Notify,
    discovery: Mutex<(&'static str, Option<Inventory>)>,
}

pub(crate) fn session_changed(app: &tauri::AppHandle) {
    if let Some(connections) = app.try_state::<Connections>() {
        connections.requested.notify_one();
    }
}

pub(crate) fn resumed(app: &tauri::AppHandle) {
    if let Some(connections) = app.try_state::<Connections>() {
        if let Some(router) = &connections.router {
            router.recheck();
        }
        if connections
            .discovery
            .lock()
            .is_ok_and(|state| !matches!(state.0, "current" | "restart"))
        {
            connections.requested.notify_one();
        }
    }
}

// Only a fixed System Settings pane can be opened, never an arbitrary scheme.
#[tauri::command]
pub async fn open_local_network_settings(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
) -> Result<(), String> {
    crate::desktop::trusted(&window, &state)?;
    if state.session_token().is_empty() {
        return Err("Sign in to view routes.".into());
    }
    #[cfg(target_os = "macos")]
    {
        open::that_detached(
            "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension",
        )
        .map_err(|_| "Open Privacy & Security in System Settings.".to_owned())
    }
    #[cfg(not(target_os = "macos"))]
    Err("Local Network settings are only available on macOS.".into())
}

// Only the signed-in main view can ask about its own server. No arbitrary
// host, address, token or proxy configuration crosses the command boundary.
#[tauri::command]
pub async fn connection_routes(
    window: crate::surface::Surface,
    state: tauri::State<'_, Desktop>,
    refresh: bool,
) -> Result<serde_json::Value, String> {
    crate::desktop::trusted(&window, &state)?;
    let token = state.session_token();
    if token.is_empty() {
        return Err("Sign in to view routes.".into());
    }
    let connections = window
        .app_handle()
        .try_state::<Connections>()
        .ok_or("Private routes are unavailable for this connection.")?;
    if refresh {
        connections.requested.notify_one();
        if let Some(router) = &connections.router {
            router.recheck();
        }
    }
    let (discovery, inventory) = connections
        .discovery
        .lock()
        .map_err(|_| "Route information unavailable.")?
        .clone();
    let rows = if let Some(router) = &connections.router {
        #[cfg(target_os = "macos")]
        if refresh && let Some(inv) = &inventory {
            mac_network::request_access(inv);
        }
        router.rows().await
    } else {
        let mut rows = vec![
            serde_json::json!({"kind":"hostname","address":state.origin.host_str(),
            "state":"unverified","latencyMs":null}),
        ];
        if let Some(inv) = inventory {
            rows.extend(inv.addresses.into_iter().map(|a| {
                serde_json::json!({
                    "kind":if lan(a.ip()) {"lan"} else {"tailscale"},
                    "address":a.to_string(),"state":"unverified","latencyMs":null
                })
            }));
        }
        rows
    };
    if state.session_token() != token {
        return Err("The active profile changed.".into());
    }
    Ok(
        serde_json::json!({"origin":state.origin.origin().ascii_serialization(),"discovery":discovery,"routes":rows}),
    )
}

pub(crate) fn start(app: tauri::AppHandle, url: &Url) -> Option<Url> {
    if !eligible(url) {
        return None;
    }
    let origin = url.origin().ascii_serialization();
    let initial = cached(&origin);
    // Be ready on the very first Tailscale session. On other HTTPS hosts
    // leave system networking alone until the server advertises alternatives.
    let router = if initial.is_some() || url.domain()?.ends_with(".ts.net") {
        register(&origin, initial.clone())
    } else {
        None
    };
    let proxy = router.as_ref().map(|r| r.proxy.clone());
    app.manage(Connections {
        router: router.clone(),
        requested: Notify::new(),
        discovery: Mutex::new((
            if initial.is_some() {
                "cached"
            } else {
                "pending"
            },
            initial.clone(),
        )),
    });
    #[cfg(target_os = "macos")]
    if router.is_some() {
        mac_network::watch(app.clone());
    }
    if let Some(listener) = router.clone() {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            loop {
                listener.changed.notified().await;
                if let Some(view) = handle.get_webview("main") {
                    let _ = view.eval("window.dispatchEvent(new Event('kindred-route-changed'))");
                }
            }
        });
    }
    tauri::async_runtime::spawn(async move {
        let connections = app.state::<Connections>();
        let mut last_saved = 0;
        let mut previous = initial;
        let mut retry = 2;
        #[cfg(target_os = "macos")]
        let mut prompted = false;
        loop {
            let token = app.state::<Desktop>().session_token();
            if let Some(router) = &router {
                router.track(!token.is_empty());
            }
            if token.is_empty() {
                connections.requested.notified().await;
                continue;
            }
            let learned = discover(&origin, &token).await;
            if app.state::<Desktop>().session_token() != token {
                continue;
            }
            let (status, delay) = if let Some(inventory) = learned {
                if let Some(r) = &router {
                    #[cfg(target_os = "macos")]
                    if !prompted
                        && let Some(inv) = &inventory
                        && inv.addresses.iter().any(|a| lan(a.ip()))
                    {
                        mac_network::request_access(inv);
                        prompted = true;
                    }
                    r.install(inventory.clone()).await;
                }
                if previous != inventory || now().saturating_sub(last_saved) > 3600 {
                    persist(&origin, inventory.clone());
                    last_saved = now();
                }
                previous = inventory;
                retry = 2;
                let status = if previous.is_none() {
                    "empty"
                } else if router.is_none() {
                    "restart"
                } else {
                    "current"
                };
                (status, 60)
            } else {
                let delay = retry;
                retry = (retry * 2).min(60);
                (
                    if previous.is_some() {
                        "cached"
                    } else {
                        "unavailable"
                    },
                    delay,
                )
            };
            *connections.discovery.lock().unwrap() = (status, previous.clone());
            if let Some(view) = app.get_webview("main") {
                let _ = view.eval("window.dispatchEvent(new Event('kindred-routes-updated'))");
            }
            // Coalesce manual checks. A session change wakes discovery without
            // waiting for an old sixty-second inventory timer.
            tokio::select! {
                _ = connections.requested.notified() => sleep(Duration::from_millis(300)).await,
                _ = sleep(Duration::from_secs(delay)) => {}
            }
        }
    });
    proxy
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scope_and_address_validation() {
        assert!(eligible(&"https://box.example:9446".parse().unwrap()));
        for url in [
            "http://127.0.0.1",
            "https://localhost",
            "https://user@box.example",
            "https://192.168.1.5",
        ] {
            assert!(!eligible(&url.parse().unwrap()));
        }
        for address in [
            "10.1.1.2:9446",
            "192.168.1.1:443",
            "172.31.0.1:9446",
            "100.64.0.1:80",
            "100.127.255.255:80",
            "[fd00::1]:443",
        ] {
            assert!(private(&address.parse().unwrap()), "{address}");
        }
        for address in [
            "1.1.1.1:443",
            "100.63.255.255:80",
            "100.128.1.1:80",
            "127.0.0.1:9446",
            "169.254.1.1:443",
            "[::1]:80",
            "[fe80::2]:443",
            "10.0.0.1:0",
        ] {
            assert!(!private(&address.parse().unwrap()), "{address}");
        }
        assert!(lan("192.168.1.8".parse().unwrap()));
        assert!(!lan("100.85.1.1".parse().unwrap()));
        assert!(!lan("fd7a:115c:a1e0::1".parse().unwrap()));
    }

    #[test]
    fn only_a_valid_empty_inventory_revokes_cached_routes() {
        let origin = "https://box.example:9446";
        let mut inventory = Inventory {
            origin: origin.into(),
            server_id: uuid::Uuid::new_v4().to_string(),
            addresses: vec![],
        };
        let check = |i: &Inventory| decode_inventory(origin, &serde_json::to_vec(i).unwrap());
        assert_eq!(check(&inventory), Some(None));
        inventory.addresses.push("10.1.1.2:9446".parse().unwrap());
        assert_eq!(check(&inventory), Some(Some(inventory.clone())));
        inventory.addresses.push("127.0.0.1:9446".parse().unwrap());
        assert_eq!(check(&inventory), None);
        inventory.addresses.clear();
        inventory.origin = "https://elsewhere.example".into();
        assert_eq!(check(&inventory), None);
        assert_eq!(decode_inventory(origin, b"{}"), None);
    }

    #[test]
    fn inventories_are_bound_to_an_origin_and_a_server() {
        let origin = "https://box.example:9446";
        let mut inventory = Inventory {
            origin: origin.into(),
            server_id: uuid::Uuid::new_v4().to_string(),
            addresses: vec!["10.0.0.2:9446".parse().unwrap(); 2],
        };
        let cache = || Saved {
            learned: 10,
            inventory: inventory.clone(),
        };
        assert!(cache().valid(origin, 10 + TTL).is_some());
        assert!(cache().valid(origin, 11 + TTL).is_none());
        assert!(cache().valid(origin, 9).is_none());
        assert_eq!(
            inventory.clone().checked(origin).unwrap().addresses.len(),
            1
        );
        assert!(inventory.clone().checked("https://box.example").is_none());
        inventory.addresses.push("127.0.0.1:5000".parse().unwrap());
        assert!(inventory.clone().checked(origin).is_none());
        inventory.addresses.clear();
        inventory.server_id.clear();
        assert!(inventory.checked(origin).is_none());
    }
}

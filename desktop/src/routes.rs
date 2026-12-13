//! Keep the WebView, cookies, IPC permissions and native clients on one HTTPS
//! origin. Only the TCP destination changes. The local listener accepts CONNECT
//! for that origin alone and never terminates TLS or replays HTTP requests.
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
use tokio::time::sleep;
use transport::Router;

const MAX_BYTES: usize = 8192;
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
            || self.addresses.len() > 16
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

fn eligible(url: &Url) -> bool {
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
    let inventory = serde_json::from_slice::<Inventory>(&bytes).ok()?;
    Some(
        inventory
            .checked(origin)
            .filter(|i| !i.addresses.is_empty()),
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
        register(&origin, initial)
    } else {
        None
    };
    let proxy = router.as_ref().map(|r| r.proxy.clone());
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
        let mut last_saved = 0;
        let mut previous = None;
        loop {
            let token = app.state::<Desktop>().session_token();
            if token.is_empty() {
                sleep(Duration::from_secs(2)).await;
                continue;
            }
            let learned = discover(&origin, &token).await;
            if let Some(inventory) = learned
                && app.state::<Desktop>().session_token() == token
            {
                // WebView proxy configuration is fixed for its lifetime. Other
                // HTTPS deployments use newly discovered routes on next launch.
                if let Some(r) = &router {
                    r.install(inventory.clone()).await;
                }
                if previous != inventory || now().saturating_sub(last_saved) > 3600 {
                    previous = inventory.clone();
                    persist(&origin, inventory);
                    last_saved = now();
                }
            }
            sleep(Duration::from_secs(60)).await;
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

use super::{Inventory, MAX_ROUTES, lan};
use std::{collections::HashMap, io, net::SocketAddr, sync::Arc, time::Duration};
use tauri::Url;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt, copy_bidirectional},
    net::{TcpListener, TcpStream, lookup_host},
    sync::{Mutex, Notify, Semaphore, watch},
    task::JoinSet,
    time::{Instant, sleep, timeout},
};

const DIAL: Duration = Duration::from_millis(1500);
const PROBE_TIMEOUT: Duration = Duration::from_millis(2500);
const CHECK: Duration = Duration::from_secs(3);
const STANDBY: Duration = Duration::from_secs(15);
const LAN_HEAD_START: Duration = Duration::from_millis(120);

// None means the ordinary DNS route to the saved origin.
type Target = Option<SocketAddr>;

// Never pass request URLs, TLS details or response bodies to the WebView.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
enum Failure {
    #[cfg(target_os = "macos")]
    LocalNetworkDenied,
    AccessDenied,
    NoRoute,
    Refused,
    Timeout,
    Tls,
    Http,
    Identity,
    Connection,
}

impl Failure {
    fn socket(error: &io::Error) -> Self {
        use io::ErrorKind::*;
        match error.kind() {
            PermissionDenied => Self::AccessDenied,
            HostUnreachable | NetworkUnreachable | AddrNotAvailable => Self::NoRoute,
            ConnectionRefused => Self::Refused,
            TimedOut => Self::Timeout,
            _ => Self::Connection,
        }
    }

    fn request(error: reqwest::Error) -> Self {
        use std::error::Error;
        if error.is_timeout() {
            return Self::Timeout;
        }
        let mut cause = error.source();
        for _ in 0..16 {
            let Some(current) = cause else { break };
            if let Some(io) = current.downcast_ref::<io::Error>() {
                let failure = Self::socket(io);
                if failure != Self::Connection {
                    return failure;
                }
            }
            // rustls can be wrapped in an opaque connector or io error.
            let message = current.to_string().to_ascii_lowercase();
            if [
                "certificate",
                "tls",
                "ssl",
                "handshake",
                "invalidcontenttype",
            ]
            .iter()
            .any(|part| message.contains(part))
            {
                return Self::Tls;
            }
            cause = current.source();
        }
        Self::Connection
    }
}

#[derive(Clone, Copy)]
struct Probe {
    checked: Instant,
    outcome: Result<Duration, Failure>,
}

#[derive(Default)]
struct State {
    inventory: Option<Inventory>,
    revision: u64,
    active: Target,
    probes: HashMap<SocketAddr, Probe>,
    last_check: Option<Instant>,
    // Track the peer a DNS connection actually reached. A fresh DNS result
    // says nothing about a pooled WebKit connection created on another network.
    tunnels: HashMap<SocketAddr, watch::Sender<()>>,
}

impl State {
    fn preferred(&self) -> Target {
        self.probes
            .iter()
            .filter(|(_, p)| {
                p.outcome.is_ok() && p.checked.elapsed() < STANDBY + CHECK + PROBE_TIMEOUT
            })
            // Preserve a healthy path within a tier. A small latency change
            // between wired and wireless addresses must not restart chat.
            .min_by_key(|(addr, p)| {
                (
                    !lan(addr.ip()),
                    self.active != Some(**addr),
                    p.outcome.ok(),
                    **addr,
                )
            })
            .map(|(addr, _)| *addr)
    }

    fn record(&mut self, address: SocketAddr, outcome: Result<Duration, Failure>) -> bool {
        self.probes.insert(
            address,
            Probe {
                checked: Instant::now(),
                outcome,
            },
        );
        let previous = self.active;
        self.active = self.preferred();
        let retired = outcome.is_err()
            && self
                .tunnels
                .remove(&address)
                .is_some_and(|tx| tx.receiver_count() != 0);
        retired || previous != self.active
    }

    fn due(&self, addr: &SocketAddr) -> bool {
        let Some(probe) = self.probes.get(addr) else {
            return true;
        };
        let Some(active) = self.active else {
            return true;
        };
        // A transiently unavailable LAN is a preferred candidate, not a
        // healthy standby. Try again next round while using the VPN. Leave
        // explicit denials and identity failures on the slower schedule.
        active == *addr
            || self.tunnels.contains_key(addr)
            || probe.checked.elapsed() >= STANDBY
            || (lan(addr.ip())
                && !lan(active.ip())
                && matches!(
                    probe.outcome,
                    Err(Failure::NoRoute
                        | Failure::Timeout
                        | Failure::Connection
                        | Failure::Refused)
                ))
    }

    fn can_dial(&self) -> bool {
        if self.inventory.is_none() {
            return true;
        }
        match self.active {
            Some(a) => self
                .probes
                .get(&a)
                .is_some_and(|p| p.checked.elapsed() < CHECK * 2),
            None => self.last_check.is_some_and(|t| t.elapsed() < CHECK),
        }
    }
}

pub(super) struct Router {
    pub proxy: Url,
    origin: Url,
    authority: String,
    state: Mutex<State>,
    pub changed: Notify,
    check_now: Notify,
    checked: watch::Sender<()>,
    // A router may also be instantiated briefly by the account switcher.
    // Keep probing idle paths only for the signed-in main window.
    foreground: std::sync::atomic::AtomicBool,
    #[cfg(test)]
    pub test_ca: Option<reqwest::Certificate>,
}

impl Router {
    pub fn listen(origin: Url, inventory: Option<Inventory>) -> Option<Arc<Self>> {
        let socket = std::net::TcpListener::bind(("127.0.0.1", 0)).ok()?;
        socket.set_nonblocking(true).ok()?;
        let proxy = Url::parse(&format!("http://{}", socket.local_addr().ok()?)).ok()?;
        let router = Arc::new(Self {
            authority: format!("{}:{}", origin.domain()?, origin.port_or_known_default()?),
            origin,
            proxy,
            state: Mutex::new(State {
                inventory,
                ..State::default()
            }),
            changed: Notify::new(),
            check_now: Notify::new(),
            checked: watch::channel(()).0,
            foreground: false.into(),
            #[cfg(test)]
            test_ca: None,
        });
        let runner = router.clone();
        tauri::async_runtime::spawn(async move {
            if let Ok(listener) = TcpListener::from_std(socket) {
                runner.serve(listener).await;
            }
        });
        Some(router)
    }

    pub fn track(&self, enabled: bool) {
        if self
            .foreground
            .swap(enabled, std::sync::atomic::Ordering::Relaxed)
            != enabled
            && enabled
        {
            self.recheck();
        }
    }

    pub fn recheck(&self) {
        self.check_now.notify_one();
    }

    pub async fn install(&self, inventory: Option<Inventory>) -> bool {
        let mut state = self.state.lock().await;
        if state.inventory == inventory {
            return false;
        }
        let previous = state.active;
        let changed_server = state
            .inventory
            .as_ref()
            .zip(inventory.as_ref())
            .is_some_and(|(old, new)| old.server_id != new.server_id);
        let keep = |a: &SocketAddr| {
            !changed_server && inventory.as_ref().is_some_and(|i| i.addresses.contains(a))
        };
        state.probes.retain(|addr, _| keep(addr));
        let mut retired = false;
        // Don't drain an in-flight request just because a better route exists.
        // Retire removed routes and old installations, not healthy standbys.
        if let Some(old) = state.inventory.take() {
            state.tunnels.retain(|addr, tx| {
                let remove = changed_server || (old.addresses.contains(addr) && !keep(addr));
                retired |= remove && tx.receiver_count() > 0;
                !remove
            });
        }
        state.inventory = inventory;
        state.revision += 1;
        state.active = state.preferred();
        state.last_check = None;
        if previous != state.active || retired {
            self.changed.notify_one();
        }
        self.checked.send_replace(());
        self.recheck();
        true
    }

    pub async fn rows(&self) -> Vec<serde_json::Value> {
        let state = self.state.lock().await;
        let mut rows = Vec::new();
        if let Some(inv) = &state.inventory {
            let mut addresses = inv.addresses.clone();
            addresses.sort_by_key(|a| (!lan(a.ip()), state.active != Some(*a), *a));
            for address in addresses {
                let probe = state
                    .probes
                    .get(&address)
                    .filter(|p| p.checked.elapsed() < STANDBY + CHECK + PROBE_TIMEOUT);
                let status = match probe {
                    None => "checking",
                    Some(p) if p.outcome.is_err() => "unreachable",
                    _ if state.active == Some(address) => "active",
                    _ => "ready",
                };
                rows.push(serde_json::json!({
                    "kind": if lan(address.ip()) {"lan"} else {"tailscale"},
                    "address": address.to_string(), "state": status,
                    "failure": probe.and_then(|p| p.outcome.err()),
                    "latencyMs": probe.and_then(|p| p.outcome.ok()).map(|d| d.as_millis().max(1)),
                }));
            }
        }
        if state.active.is_none() {
            let connected = state.tunnels.values().any(|tx| tx.receiver_count() > 0);
            rows.push(
                serde_json::json!({"kind":"hostname","address":self.authority,
                "state":if connected {"active"} else {"unverified"}, "latencyMs":null}),
            );
        }
        rows
    }

    async fn serve(self: Arc<Self>, listener: TcpListener) {
        let capacity = Arc::new(Semaphore::new(64));
        let monitor = self.clone();
        tokio::spawn(async move {
            let mut next = Instant::now() + CHECK;
            loop {
                // Bound the interval between rounds even when a peer times out.
                let force = tokio::select! {
                    _ = monitor.check_now.notified() => true,
                    _ = tokio::time::sleep_until(next) => false,
                };
                next = Instant::now() + CHECK;
                monitor.check_paths(force).await;
            }
        });
        loop {
            let Ok((client, _)) = listener.accept().await else {
                sleep(Duration::from_millis(250)).await;
                continue;
            };
            let Ok(permit) = capacity.clone().try_acquire_owned() else {
                continue;
            };
            let router = self.clone();
            tokio::spawn(async move {
                let _permit = permit;
                let _ = router.tunnel(client).await;
            });
        }
    }

    async fn probe(&self, address: SocketAddr, id: &str) -> Result<(), Failure> {
        let mut url = self.origin.clone();
        url.set_path("/health");
        url.set_port(Some(address.port()))
            .map_err(|_| Failure::Connection)?;
        let builder = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(PROBE_TIMEOUT)
            .resolve(url.domain().unwrap(), address);
        #[cfg(test)]
        let builder = if let Some(ca) = &self.test_ca {
            builder.add_root_certificate(ca.clone())
        } else {
            builder
        };
        let client = builder.build().map_err(Failure::request)?;
        // No token, cookies or redirects. Keep the original SNI and Host even
        // when the advertised service listens on another private port.
        let response = client
            .get(url)
            .header(reqwest::header::HOST, &self.authority)
            .send()
            .await
            .map_err(Failure::request)?;
        if response.status() != reqwest::StatusCode::OK {
            return Err(Failure::Http);
        }
        if !response
            .headers()
            .get("x-kindred-server-id")
            .is_some_and(|h| h == id)
        {
            return Err(Failure::Identity);
        }
        Ok(())
    }

    // One set of probes per origin, outside the state lock. Publish each
    // successful route immediately and let the other probes finish, so the
    // standby is known before the VPN disappears. Only probe advertised peers.
    async fn check_paths(self: &Arc<Self>, force: bool) {
        let (revision, id, addresses, partial) = {
            let mut state = self.state.lock().await;
            state.tunnels.retain(|_, tx| tx.receiver_count() > 0);
            if !force
                && state.tunnels.is_empty()
                && !self.foreground.load(std::sync::atomic::Ordering::Relaxed)
            {
                return;
            }
            let Some(inv) = &state.inventory else {
                return;
            };
            let addresses = inv
                .addresses
                .iter()
                .copied()
                .filter(|addr| force || state.due(addr))
                .collect::<Vec<_>>();
            let partial = addresses.len() < inv.addresses.len();
            let id = inv.server_id.clone();
            // An earlier all-failed result cannot authorize DNS fallback
            // while the current round is still finding a working path.
            state.last_check = None;
            (state.revision, id, addresses, partial)
        };
        let mut checks = JoinSet::new();
        let has_lan = addresses.iter().any(|a| lan(a.ip()));
        for address in addresses {
            let router = self.clone();
            let id = id.clone();
            checks.spawn(async move {
                let start = Instant::now();
                let rtt = router.probe(address, &id).await.map(|_| start.elapsed());
                #[cfg(target_os = "macos")]
                let rtt = if lan(address.ip())
                    && matches!(
                        rtt,
                        Err(Failure::NoRoute
                            | Failure::AccessDenied
                            | Failure::Connection
                            | Failure::Timeout)
                    )
                    && super::mac_network::denied(address).await
                {
                    Err(Failure::LocalNetworkDenied)
                } else {
                    rtt
                };
                if has_lan && !lan(address.ip()) && rtt.is_ok() {
                    sleep(LAN_HEAD_START.saturating_sub(start.elapsed())).await;
                }
                (address, rtt)
            });
        }
        while let Some(result) = checks.join_next().await {
            let Ok((address, rtt)) = result else {
                continue;
            };
            let mut state = self.state.lock().await;
            if state.revision != revision {
                return;
            }
            if state.record(address, rtt) {
                self.changed.notify_one();
            }
            if state.active.is_some() {
                self.checked.send_replace(());
            }
        }
        let mut state = self.state.lock().await;
        if state.revision == revision {
            // If the last usable path died in a partial round, the previously
            // failed standbys may be back. Verify them before falling back to DNS.
            if partial && state.active.is_none() {
                self.recheck();
                return;
            }
            state.last_check = Some(Instant::now());
            self.checked.send_replace(());
        }
    }

    async fn target(&self) -> (Target, u64) {
        let mut checked = self.checked.subscribe();
        loop {
            let state = self.state.lock().await;
            if state.can_dial() {
                return (state.active, state.revision);
            }
            drop(state);
            self.recheck();
            if checked.changed().await.is_err() {
                unreachable!("router owns sender");
            }
        }
    }

    async fn dial(&self, target: Target) -> io::Result<TcpStream> {
        if let Some(address) = target {
            return timeout(DIAL, TcpStream::connect(address)).await?;
        }
        timeout(Duration::from_secs(4), async {
            let addresses = lookup_host(self.authority.as_str()).await?;
            Self::first_reachable(addresses).await
        })
        .await?
    }

    async fn first_reachable(addresses: impl Iterator<Item = SocketAddr>) -> io::Result<TcpStream> {
        // A stale AAAA record shouldn't exhaust the startup deadline before IPv4.
        let mut pending = JoinSet::new();
        for (index, address) in addresses.take(8).enumerate() {
            pending.spawn(async move {
                if index > 0 {
                    sleep(Duration::from_millis(100 * index as u64)).await;
                }
                TcpStream::connect(address).await
            });
        }
        while let Some(result) = pending.join_next().await {
            if let Ok(Ok(stream)) = result {
                return Ok(stream);
            }
        }
        Err(io::ErrorKind::NotConnected.into())
    }

    async fn connect(self: &Arc<Self>) -> io::Result<(TcpStream, watch::Receiver<()>)> {
        // Only retry opening a socket. Once CONNECT has succeeded the byte
        // stream belongs to the caller. In particular never re-send a write.
        let mut tried = Vec::new();
        for _ in 0..MAX_ROUTES + 2 {
            let (target, revision) = self.target().await;
            if tried.contains(&target) {
                break;
            }
            tried.push(target);
            let result = self.dial(target).await;
            let mut state = self.state.lock().await;
            if state.revision != revision || state.active != target {
                tried.pop();
                continue;
            }
            match result {
                Ok(stream) => {
                    let peer = stream.peer_addr()?;
                    // A hostname can resolve to a peer absent from the server's
                    // list. Detect a dead pooled socket on that connection
                    // itself, without probing an unadvertised destination.
                    if target.is_none() {
                        let keepalive = socket2::TcpKeepalive::new()
                            .with_time(CHECK * 2)
                            .with_interval(Duration::from_secs(2));
                        let _ = socket2::SockRef::from(&stream).set_tcp_keepalive(&keepalive);
                    }
                    let retire = state
                        .tunnels
                        .entry(peer)
                        .or_insert_with(|| watch::channel(()).0)
                        .subscribe();
                    return Ok((stream, retire));
                }
                Err(e) => {
                    let Some(addr) = target else {
                        if state.inventory.is_none() {
                            return Err(e);
                        }
                        // At cold start the original DNS may already be gone
                        // while Wi-Fi is joining. Give cached paths one more
                        // check inside the CONNECT deadline. None stays in
                        // tried, so we won't repeat the failed DNS dial.
                        state.last_check = None;
                        drop(state);
                        sleep(Duration::from_millis(350)).await;
                        self.recheck();
                        continue;
                    };
                    // A dial raced a probe. Invalidate that batch and immediately
                    // use a verified standby without waiting on the failed peer.
                    state.revision += 1;
                    if state.record(addr, Err(Failure::socket(&e))) {
                        self.changed.notify_one();
                    }
                    state.last_check = None;
                    self.recheck();
                }
            }
        }
        Err(io::ErrorKind::NotConnected.into())
    }

    async fn tunnel(self: &Arc<Self>, mut client: TcpStream) -> io::Result<()> {
        client.set_nodelay(true)?;
        let mut header = [0; 8192];
        let size = timeout(Duration::from_secs(3), async {
            let mut size = 0;
            loop {
                let count = client.read(&mut header[size..]).await?;
                if count == 0 {
                    return Err(io::ErrorKind::InvalidData.into());
                }
                size += count;
                if let Some(end) = header[..size].windows(4).position(|w| w == b"\r\n\r\n") {
                    return Ok::<_, io::Error>((end + 4, size));
                }
            }
        })
        .await??;
        let line = header[..size.0]
            .split(|&b| b == b'\r')
            .next()
            .unwrap_or_default();
        if !["1.0", "1.1"].iter().any(|v| {
            line.eq_ignore_ascii_case(format!("CONNECT {} HTTP/{v}", self.authority).as_bytes())
        }) {
            return client
                .write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
                .await;
        }
        let Ok(Ok((mut remote, mut retire))) =
            timeout(Duration::from_secs(8), self.connect()).await
        else {
            return client
                .write_all(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n")
                .await;
        };
        remote.set_nodelay(true)?;
        client
            .write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            .await?;
        remote.write_all(&header[size.0..size.1]).await?;
        tokio::select! {
            result = copy_bidirectional(&mut client,&mut remote) => result.map(|_| ()),
            _ = retire.changed() => Ok(()),
        }
    }
}

#[cfg(test)]
#[path = "transport_tests.rs"]
mod tests;

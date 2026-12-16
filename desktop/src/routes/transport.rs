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
const CHECK: Duration = Duration::from_secs(3);
const STANDBY: Duration = Duration::from_secs(15);
const LAN_HEAD_START: Duration = Duration::from_millis(120);

// None means the ordinary DNS route to the saved origin.
type Target = Option<SocketAddr>;

#[derive(Clone, Copy)]
struct Probe {
    checked: Instant,
    latency: Option<Duration>,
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
            .filter(|(_, p)| p.latency.is_some() && p.checked.elapsed() < STANDBY + CHECK + DIAL)
            // Preserve a healthy path within a tier. A small latency change
            // between wired and wireless addresses must not restart chat.
            .min_by_key(|(addr, p)| {
                (
                    !lan(addr.ip()),
                    self.active != Some(**addr),
                    p.latency,
                    **addr,
                )
            })
            .map(|(addr, _)| *addr)
    }

    fn record(&mut self, address: SocketAddr, latency: Option<Duration>) -> bool {
        self.probes.insert(
            address,
            Probe {
                checked: Instant::now(),
                latency,
            },
        );
        let previous = self.active;
        self.active = self.preferred();
        let retired = latency.is_none()
            && self
                .tunnels
                .remove(&address)
                .is_some_and(|tx| tx.receiver_count() != 0);
        retired || previous != self.active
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
                    .filter(|p| p.checked.elapsed() < STANDBY + CHECK + DIAL);
                let status = match probe {
                    None => "checking",
                    Some(p) if p.latency.is_none() => "unreachable",
                    _ if state.active == Some(address) => "active",
                    _ => "ready",
                };
                rows.push(serde_json::json!({
                    "kind": if lan(address.ip()) {"lan"} else {"tailscale"},
                    "address": address.to_string(), "state": status,
                    "latencyMs": probe.and_then(|p| p.latency).map(|d| d.as_millis().max(1)),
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
            loop {
                let force = tokio::select! {
                    _ = monitor.check_now.notified() => true,
                    _ = sleep(CHECK) => false,
                };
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

    async fn probe(&self, address: SocketAddr, id: &str) -> bool {
        let mut url = self.origin.clone();
        url.set_path("/health");
        if url.set_port(Some(address.port())).is_err() {
            return false;
        }
        let builder = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(DIAL)
            .resolve(url.domain().unwrap(), address);
        #[cfg(test)]
        let builder = if let Some(ca) = &self.test_ca {
            builder.add_root_certificate(ca.clone())
        } else {
            builder
        };
        let Ok(client) = builder.build() else {
            return false;
        };
        // No token, cookies or redirects. Keep the original SNI and Host even
        // when the advertised service listens on another private port.
        client
            .get(url)
            .header(reqwest::header::HOST, &self.authority)
            .send()
            .await
            .is_ok_and(|r| {
                r.status() == reqwest::StatusCode::OK
                    && r.headers()
                        .get("x-kindred-server-id")
                        .is_some_and(|h| h == id)
            })
    }

    // One set of probes per origin, outside the state lock. Publish each
    // successful route immediately and let the other probes finish, so the
    // standby is known before the VPN disappears. Only probe advertised peers.
    async fn check_paths(self: &Arc<Self>, force: bool) {
        let (revision, id, addresses) = {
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
                .filter(|addr| {
                    force
                        || state.active.is_none()
                        || state.active == Some(*addr)
                        || state.tunnels.contains_key(addr)
                        || state
                            .probes
                            .get(addr)
                            .is_none_or(|p| p.checked.elapsed() >= STANDBY)
                })
                .collect::<Vec<_>>();
            let id = inv.server_id.clone();
            // An earlier all-failed result cannot authorize DNS fallback
            // while the current round is still finding a working path.
            state.last_check = None;
            (state.revision, id, addresses)
        };
        let mut checks = JoinSet::new();
        let has_lan = addresses.iter().any(|a| lan(a.ip()));
        for address in addresses {
            let router = self.clone();
            let id = id.clone();
            checks.spawn(async move {
                let start = Instant::now();
                let rtt = router.probe(address, &id).await.then(|| start.elapsed());
                if has_lan && !lan(address.ip()) && rtt.is_some() {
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
                    if state.record(addr, None) {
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

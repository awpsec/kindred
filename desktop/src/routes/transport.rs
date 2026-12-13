use super::{Inventory, lan};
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
const CHECK: Duration = Duration::from_secs(5);
const RESELECT: Duration = Duration::from_secs(60);

// None means the ordinary DNS route to the saved origin.
type Target = Option<SocketAddr>;

#[derive(Default)]
struct State {
    inventory: Option<Inventory>,
    active: Target,
    checked: Option<Instant>,
    ranked: Option<Instant>,
    // Dropping a sender retires that path's existing tunnels, including SSE.
    tunnels: HashMap<Target, watch::Sender<()>>,
}

pub(super) struct Router {
    pub proxy: Url,
    origin: Url,
    authority: String,
    state: Mutex<State>,
    pub changed: Notify,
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

    pub async fn install(self: &Arc<Self>, inventory: Option<Inventory>) -> bool {
        let mut state = self.state.lock().await;
        if state.inventory == inventory {
            return false;
        }
        state.inventory = inventory;
        state.checked = None;
        state.ranked = None;
        self.select(&mut state, None).await;
        true
    }

    async fn serve(self: Arc<Self>, listener: TcpListener) {
        let capacity = Arc::new(Semaphore::new(64));
        let monitor = self.clone();
        tokio::spawn(async move {
            loop {
                sleep(CHECK).await;
                let mut state = monitor.state.lock().await;
                if state.inventory.is_none()
                    || state.tunnels.values().all(|tx| tx.receiver_count() == 0)
                {
                    continue;
                }
                monitor.select(&mut state, None).await;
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

    async fn race(self: &Arc<Self>, inventory: &Inventory, failed: Target) -> Target {
        let mut checks = JoinSet::new();
        for &address in &inventory.addresses {
            if failed == Some(address) {
                continue;
            }
            let router = self.clone();
            let id = inventory.server_id.clone();
            checks.spawn(async move {
                if !lan(address.ip()) {
                    sleep(Duration::from_millis(150)).await;
                }
                router.probe(address, &id).await.then_some(address)
            });
        }
        while let Some(result) = checks.join_next().await {
            if let Ok(Some(ready)) = result {
                return Some(ready);
            }
        }
        None
    }

    // One election per origin, shared by concurrent native and WebView dials.
    // Leave healthy in-flight work on its existing connection during promotion.
    async fn select(self: &Arc<Self>, state: &mut State, failed: Target) {
        let old = state.active;
        let mut next = None;
        if let Some(inventory) = &state.inventory {
            let rerank = failed.is_some() || state.ranked.is_none_or(|t| t.elapsed() >= RESELECT);
            if !rerank
                && let Some(address) = old
                && self.probe(address, &inventory.server_id).await
            {
                next = old;
            } else {
                // Don't wait on a timed-out route a second time.
                let skip = if rerank { failed } else { old };
                next = self.race(inventory, skip).await;
                state.ranked = Some(Instant::now());
            }
        }
        state.tunnels.retain(|_, tx| tx.receiver_count() > 0);
        // Never let a stalled DNS lookup on a previous path delay the winner.
        // Retire a stream only if its route is still superseded and unhealthy.
        for (&target, tx) in &state.tunnels {
            if target == next {
                continue;
            }
            let router = self.clone();
            let generation = tx.clone();
            let inventory = state.inventory.clone();
            tokio::spawn(async move {
                let healthy = match (target, inventory) {
                    (Some(a), Some(inv)) if Some(a) != failed && inv.addresses.contains(&a) => {
                        router.probe(a, &inv.server_id).await
                    }
                    (None, _) => router.dial(None).await.is_ok(),
                    _ => false,
                };
                if !healthy {
                    let mut state = router.state.lock().await;
                    if state.active != target
                        && state
                            .tunnels
                            .get(&target)
                            .is_some_and(|tx| tx.same_channel(&generation))
                    {
                        state.tunnels.remove(&target);
                    }
                }
            });
        }
        state.active = next;
        state.checked = Some(Instant::now());
        if old != next {
            self.changed.notify_one();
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
        let mut failed = None;
        for _ in 0..2 {
            let (target, retire) = {
                let mut state = self.state.lock().await;
                if state.inventory.is_some()
                    && (state.checked.is_none_or(|t| t.elapsed() >= CHECK)
                        || failed.is_some_and(|t| t == state.active))
                {
                    self.select(&mut state, failed.flatten()).await;
                }
                let target = state.active;
                let retire = state
                    .tunnels
                    .entry(target)
                    .or_insert_with(|| watch::channel(()).0)
                    .subscribe();
                (target, retire)
            };
            if failed == Some(target) {
                return Err(io::ErrorKind::NotConnected.into());
            }
            match self.dial(target).await {
                Ok(socket) => return Ok((socket, retire)),
                Err(e)
                    if failed.is_some()
                        || (target.is_none() && self.state.lock().await.inventory.is_none()) =>
                {
                    return Err(e);
                }
                Err(_) => failed = Some(target),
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

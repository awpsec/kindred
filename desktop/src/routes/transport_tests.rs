use super::*;

const HOST: &str = "https://kindred.invalid:9446";

fn router() -> Router {
    Router {
        proxy: "http://127.0.0.1:8080".parse().unwrap(),
        origin: HOST.parse().unwrap(),
        authority: "kindred.invalid:9446".into(),
        state: Mutex::new(State::default()),
        changed: Notify::new(),
        check_now: Notify::new(),
        checked: watch::channel(()).0,
        foreground: false.into(),
        test_ca: None,
    }
}

fn routes(id: &str, addresses: Vec<SocketAddr>) -> Option<Inventory> {
    Some(Inventory {
        origin: HOST.into(),
        server_id: id.into(),
        addresses,
    })
}

#[tokio::test]
async fn healthy_lan_wins_over_faster_tailnet_without_churn_between_lan_peers() {
    // Synthetic results only. Never dial these addresses.
    let tail = "100.87.4.16:9446".parse().unwrap();
    let wired = "192.168.1.5:9446".parse().unwrap();
    let wifi = "10.0.0.2:9446".parse().unwrap();
    let r = router();
    let id = uuid::Uuid::new_v4().to_string();
    assert!(r.install(routes(&id, vec![tail, wifi, wired])).await);
    let fast = Ok(Duration::from_millis(1));
    let slow = Ok(Duration::from_millis(450));
    {
        let mut state = r.state.lock().await;
        assert!(state.record(tail, fast));
        assert_eq!(state.active, Some(tail));
        assert!(state.record(wired, slow));
        assert!(!state.record(wifi, fast));
        assert!(!state.record(tail, fast));
        assert_eq!(state.active, Some(wired));
    }
    let rows = r.rows().await;
    assert_eq!(rows.len(), 3);
    for (row, (addr, kind, status)) in rows.iter().zip([
        (wired, "lan", "active"),
        (wifi, "lan", "ready"),
        (tail, "tailscale", "ready"),
    ]) {
        assert_eq!(row["address"], addr.to_string());
        assert_eq!(row["kind"], kind);
        assert_eq!(row["state"], status);
    }
    let mut state = r.state.lock().await;
    assert!(state.record(wired, Err(Failure::Timeout)));
    assert_eq!(state.active, Some(wifi));
    assert!(state.record(wifi, Err(Failure::NoRoute)));
    assert_eq!(state.active, Some(tail));
    assert!(state.due(&wired) && state.due(&wifi));
    drop(state);
    let rows = r.rows().await;
    assert_eq!(rows[0]["failure"], "noRoute");
    assert_eq!(rows[1]["failure"], "timeout");
    let mut state = r.state.lock().await;
    assert!(state.record(wired, slow));
    assert_eq!(state.active, Some(wired));
    assert!(!state.due(&wifi));
    drop(state);
    assert!(r.rows().await[0]["failure"].is_null());
}

#[test]
fn socket_errors_never_imply_a_mac_privacy_decision() {
    for (kind, label) in [
        (io::ErrorKind::HostUnreachable, "noRoute"),
        (io::ErrorKind::NetworkUnreachable, "noRoute"),
        (io::ErrorKind::PermissionDenied, "accessDenied"),
        (io::ErrorKind::TimedOut, "timeout"),
        (io::ErrorKind::ConnectionRefused, "refused"),
        (io::ErrorKind::Other, "connection"),
    ] {
        let error = io::Error::new(kind, "private transport details");
        assert_eq!(
            serde_json::to_value(Failure::socket(&error)).unwrap(),
            label
        );
    }
}

#[tokio::test]
async fn retiring_a_dns_peer_notifies_even_when_lan_stays_active() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let old = listener.local_addr().unwrap();
    let mut r = router();
    // Use the hostname fallback path without relying on a resolver or external network.
    r.authority = old.to_string();
    let r = Arc::new(r);
    let (stream, retired) = r.connect().await.unwrap();
    assert_eq!(stream.peer_addr().unwrap(), old);
    assert!(socket2::SockRef::from(&stream).keepalive().unwrap());
    assert!(r.state.lock().await.tunnels.contains_key(&old));
    assert_eq!(r.rows().await[0]["state"], "active");

    let lan = "192.168.1.5:9446".parse().unwrap();
    let id = uuid::Uuid::new_v4().to_string();
    assert!(r.install(routes(&id, vec![old, lan])).await);
    {
        let mut state = r.state.lock().await;
        assert!(state.record(old, Ok(Duration::from_millis(1))));
        assert!(state.record(lan, Ok(Duration::from_millis(80))));
        assert_eq!(state.active, Some(lan));
    }
    // Learning a better path must leave the existing stream alone.
    assert!(!retired.has_changed().unwrap());
    assert!(r.install(routes(&id, vec![lan])).await);
    assert_eq!(r.state.lock().await.active, Some(lan));
    assert!(retired.has_changed().is_err());
    timeout(Duration::from_secs(1), r.changed.notified())
        .await
        .expect("missing reconnect event for retired hostname connection");
}

#[tokio::test]
async fn cold_start_rechecks_cached_paths_after_hostname_failure() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let mut r = router();
    // A closed local port represents a hostname path which just went away.
    let closed = TcpListener::bind("127.0.0.1:0").await.unwrap();
    r.authority = closed.local_addr().unwrap().to_string();
    drop(closed);
    let r = Arc::new(r);
    {
        let mut state = r.state.lock().await;
        state.inventory = routes(&uuid::Uuid::new_v4().to_string(), vec![address]);
        state.record(address, Err(Failure::NoRoute));
        state.last_check = Some(Instant::now());
    }
    let dialer = r.clone();
    let dial = tokio::spawn(async move { dialer.connect().await });
    timeout(Duration::from_secs(2), r.check_now.notified())
        .await
        .unwrap();
    // Simulate the next successful health check while CONNECT is still pending.
    assert!(
        r.state
            .lock()
            .await
            .record(address, Ok(Duration::from_millis(1)))
    );
    r.checked.send_replace(());
    let (stream, _) = timeout(Duration::from_secs(2), dial)
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert_eq!(stream.peer_addr().unwrap(), address);
}

#[tokio::test]
async fn only_the_configured_https_origin_is_tunnelled() {
    let router = Arc::new(router());
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    for request in [
        "GET / HTTP/1.1",
        "CONNECT other.invalid:9446 HTTP/1.1",
        "CONNECT kindred.invalid:443 HTTP/1.1",
        "CONNECT kindred.invalid:9446@remote.invalid:443 HTTP/1.1",
    ] {
        let mut socket = TcpStream::connect(listener.local_addr().unwrap())
            .await
            .unwrap();
        let (remote, _) = listener.accept().await.unwrap();
        socket
            .write_all(format!("{request}\r\n\r\n").as_bytes())
            .await
            .unwrap();
        router.tunnel(remote).await.unwrap();
        let mut reply = String::new();
        socket.read_to_string(&mut reply).await.unwrap();
        assert!(reply.starts_with("HTTP/1.1 403"));
    }
}

#[tokio::test]
async fn dns_fallback_uses_another_address_when_the_first_one_fails() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let failed = TcpListener::bind("127.0.0.1:0")
        .await
        .unwrap()
        .local_addr()
        .unwrap();
    let stream = Router::first_reachable([failed, address].into_iter())
        .await
        .unwrap();
    assert_eq!(stream.peer_addr().unwrap(), address);
}

#[cfg(target_os = "linux")]
mod tls {
    use super::*;
    use std::{
        fs,
        process::Command,
        sync::atomic::{AtomicUsize, Ordering},
    };
    use tokio_rustls::{
        TlsAcceptor,
        rustls::{
            ServerConfig,
            pki_types::{CertificateDer, PrivateKeyDer, pem::PemObject},
        },
    };

    // Use an ephemeral test certificate. No system trust or DNS changes.
    fn fixture() -> (reqwest::Certificate, TlsAcceptor) {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let output = Command::new("openssl")
            .current_dir(&dir)
            .args([
                "req",
                "-x509",
                "-newkey",
                "ec",
                "-pkeyopt",
                "ec_paramgen_curve:prime256v1",
                "-nodes",
                "-subj",
                "/CN=kindred.invalid",
                "-addext",
                "subjectAltName=DNS:kindred.invalid",
                "-addext",
                "basicConstraints=critical,CA:FALSE",
                "-days",
                "1",
                "-keyout",
                "key",
                "-out",
                "cert",
            ])
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
        let cert = CertificateDer::from_pem_file(dir.join("cert")).unwrap();
        let key = PrivateKeyDer::from_pem_file(dir.join("key")).unwrap();
        fs::remove_dir_all(dir).unwrap();
        let ca = reqwest::Certificate::from_der(&cert).unwrap();
        let config = ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(vec![cert], key)
            .unwrap();
        (ca, TlsAcceptor::from(Arc::new(config)))
    }

    #[derive(Default)]
    struct Traffic {
        requests: AtomicUsize,
        writes: AtomicUsize,
    }

    async fn endpoint(
        tls: TlsAcceptor,
        id: String,
        name: &'static str,
    ) -> (SocketAddr, tokio::task::JoinHandle<()>, Arc<Traffic>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let traffic = Arc::new(Traffic::default());
        let count = traffic.clone();
        let handle = tokio::spawn(async move {
            loop {
                let (socket, _) = listener.accept().await.unwrap();
                let Ok(mut stream) = tls.accept(socket).await else {
                    continue;
                };
                let mut bytes = vec![];
                while !bytes.ends_with(b"\r\n\r\n") {
                    bytes.push(stream.read_u8().await.unwrap());
                }
                let request = String::from_utf8(bytes).unwrap().to_ascii_lowercase();
                assert!(request.contains("\r\nhost: kindred.invalid:9446\r\n"));
                if !request.starts_with("get /health ") || request.contains("authorization:") {
                    count.requests.fetch_add(1, Ordering::SeqCst);
                }
                if request.starts_with("get /api/live ") {
                    stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n\r\nevent: ready\ndata: 1\n\n").await.unwrap();
                    // Leave the stream open after the listening socket disappears.
                    tokio::spawn(async move {
                        let _ = stream.read_u8().await;
                    });
                    continue;
                }
                if request.starts_with("get /health ") {
                    assert!(!request.contains("authorization:"));
                } else {
                    assert!(request.starts_with("post /message "));
                    assert!(request.contains("authorization: bearer fixture"));
                    count.writes.fetch_add(1, Ordering::SeqCst);
                }
                let reply = format!(
                    "HTTP/1.1 200 OK\r\nX-Kindred-Server-Id: {id}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{name}",
                    name.len()
                );
                let _ = stream.write_all(reply.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });
        (addr, handle, traffic)
    }

    #[tokio::test]
    async fn foreground_tracks_standbys_and_rechecks_in_use_peers_without_waiting() {
        let (ca, tls) = fixture();
        let id = uuid::Uuid::new_v4().to_string();
        let (a, first, traffic_a) = endpoint(tls.clone(), id.clone(), "first").await;
        let (b, second, traffic_b) = endpoint(tls, id.clone(), "backup").await;
        let mut r = router();
        r.test_ca = Some(ca);
        let r = Arc::new(r);
        assert!(r.install(routes(&id, vec![a])).await);
        r.check_paths(false).await;
        assert!(r.state.lock().await.probes.is_empty());
        r.track(true);
        r.check_paths(false).await;
        assert_eq!(r.state.lock().await.active, Some(a));
        timeout(Duration::from_secs(1), r.changed.notified())
            .await
            .unwrap();

        assert!(r.install(routes(&id, vec![a, b])).await);
        r.check_paths(false).await;
        assert_eq!(r.rows().await[1]["state"], "ready");
        r.track(false);
        // Simulate an existing stream still on the standby. It must be
        // checked each cycle even though its last probe is still fresh.
        let (sender, retired) = watch::channel(());
        r.state.lock().await.tunnels.insert(b, sender);
        second.abort();
        let _ = second.await;
        r.check_paths(false).await;
        assert_eq!(r.state.lock().await.active, Some(a));
        assert_eq!(r.rows().await[1]["state"], "unreachable");
        assert!(retired.has_changed().is_err());
        timeout(Duration::from_secs(1), r.changed.notified())
            .await
            .expect("missing reconnect event when an in-use standby failed");
        assert_eq!(traffic_a.requests.load(Ordering::SeqCst), 0);
        assert_eq!(traffic_b.requests.load(Ordering::SeqCst), 0);
        first.abort();
    }

    #[tokio::test]
    async fn last_path_lost_rechecks_skipped_standby_before_dns() {
        let (ca, tls) = fixture();
        let id = uuid::Uuid::new_v4().to_string();
        let (a, first, _) = endpoint(tls.clone(), id.clone(), "first").await;
        let (b, second, _) = endpoint(tls, id.clone(), "backup").await;
        let mut r = router();
        r.test_ca = Some(ca);
        let r = Arc::new(r);
        {
            let mut state = r.state.lock().await;
            state.inventory = routes(&id, vec![a, b]);
            state.record(a, Ok(Duration::from_millis(5)));
            state.record(b, Err(Failure::Timeout));
            assert!(!state.due(&b));
        }
        r.foreground.store(true, Ordering::Relaxed);
        first.abort();
        let _ = first.await;
        r.check_paths(false).await;
        assert!(!r.state.lock().await.can_dial());
        assert_eq!(
            r.rows()
                .await
                .iter()
                .find(|row| row["address"] == a.to_string())
                .unwrap()["failure"],
            "refused"
        );
        timeout(Duration::from_secs(1), r.check_now.notified())
            .await
            .unwrap();
        r.check_paths(true).await;
        assert_eq!(r.state.lock().await.active, Some(b));
        second.abort();
    }

    #[tokio::test]
    async fn verified_routes_survive_dns_loss_and_fail_over_without_replaying_writes() {
        let (ca, tls) = fixture();
        let id = uuid::Uuid::new_v4().to_string();
        let (a, first, traffic_a) = endpoint(tls.clone(), id.clone(), "first").await;
        let (b, second, traffic_b) = endpoint(tls.clone(), id.clone(), "backup").await;
        let (wrong, other, traffic_wrong) =
            endpoint(tls, uuid::Uuid::new_v4().to_string(), "other").await;
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mut r = router();
        r.proxy = format!("http://{}", listener.local_addr().unwrap())
            .parse()
            .unwrap();
        assert_eq!(r.probe(a, &id).await, Err(Failure::Tls));
        r.test_ca = Some(ca.clone());
        assert_eq!(r.probe(wrong, &id).await, Err(Failure::Identity));
        assert_eq!(r.probe(a, &id).await, Ok(()));
        // Inject loopback only in the test, below production inventory validation.
        assert!(r.install(routes(&id, vec![wrong, a])).await);
        let router = Arc::new(r);
        let server = tokio::spawn(router.clone().serve(listener));
        let client = crate::routes::asynchronous()
            .timeout(Duration::from_secs(6))
            .add_root_certificate(ca)
            .build()
            .unwrap();
        crate::routes::ROUTERS
            .lock()
            .unwrap()
            .insert(HOST.into(), router.clone());
        assert!(crate::routes::current(&"https://kindred.invalid/".parse().unwrap()).is_none());
        let send = || {
            client
                .post(format!("{HOST}/message"))
                .bearer_auth("fixture")
                .send()
        };
        assert_eq!(send().await.unwrap().text().await.unwrap(), "first");
        let mut live = client.get(format!("{HOST}/api/live")).send().await.unwrap();
        assert!(
            live.chunk()
                .await
                .unwrap()
                .unwrap()
                .starts_with(b"event: ready")
        );
        let mut checked = router.checked.subscribe();
        assert!(router.install(routes(&id, vec![wrong, a, b])).await);
        timeout(Duration::from_secs(4), async {
            loop {
                let rows = router.rows().await;
                if rows
                    .iter()
                    .any(|row| row["address"] == b.to_string() && row["state"] == "ready")
                    && rows.iter().any(|row| {
                        row["address"] == wrong.to_string() && row["state"] == "unreachable"
                    })
                {
                    break;
                }
                checked.changed().await.unwrap();
            }
        })
        .await
        .expect("standby not verified while active stream was open");
        first.abort();
        let _ = first.await;
        assert_eq!(send().await.unwrap().text().await.unwrap(), "backup");
        let end = timeout(Duration::from_secs(2), live.chunk())
            .await
            .expect("stalled live stream never retired");
        assert!(matches!(end, Err(_) | Ok(None)));
        assert_eq!(traffic_a.writes.load(Ordering::SeqCst), 1);
        assert_eq!(traffic_b.writes.load(Ordering::SeqCst), 1);
        assert_eq!(traffic_wrong.requests.load(Ordering::SeqCst), 0);
        assert!(router.install(None).await);
        assert!(router.state.lock().await.active.is_none());
        crate::routes::ROUTERS.lock().unwrap().remove(HOST);
        second.abort();
        other.abort();
        server.abort();
    }
}

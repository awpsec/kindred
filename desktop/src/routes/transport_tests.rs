use super::*;

const HOST: &str = "https://kindred.invalid:9446";

fn router() -> Router {
    Router {
        proxy: "http://127.0.0.1:8080".parse().unwrap(),
        origin: HOST.parse().unwrap(),
        authority: "kindred.invalid:9446".into(),
        state: Mutex::new(State::default()),
        changed: Notify::new(),
        test_ca: None,
    }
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

    async fn endpoint(
        tls: TlsAcceptor,
        id: String,
        name: &'static str,
    ) -> (SocketAddr, tokio::task::JoinHandle<()>, Arc<AtomicUsize>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let writes = Arc::new(AtomicUsize::new(0));
        let count = writes.clone();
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
                    count.fetch_add(1, Ordering::SeqCst);
                }
                let reply = format!(
                    "HTTP/1.1 200 OK\r\nX-Kindred-Server-Id: {id}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{name}",
                    name.len()
                );
                let _ = stream.write_all(reply.as_bytes()).await;
                let _ = stream.shutdown().await;
            }
        });
        (addr, handle, writes)
    }

    #[tokio::test]
    async fn verified_routes_survive_dns_loss_and_fail_over_without_replaying_writes() {
        let (ca, tls) = fixture();
        let id = uuid::Uuid::new_v4().to_string();
        let (a, first, writes_a) = endpoint(tls.clone(), id.clone(), "first").await;
        let (b, second, writes_b) = endpoint(tls.clone(), id.clone(), "backup").await;
        let (wrong, other, writes_wrong) =
            endpoint(tls, uuid::Uuid::new_v4().to_string(), "other").await;
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mut r = router();
        r.proxy = format!("http://{}", listener.local_addr().unwrap())
            .parse()
            .unwrap();
        assert!(!r.probe(a, &id).await, "untrusted TLS");
        r.test_ca = Some(ca.clone());
        assert!(!r.probe(wrong, &id).await, "different installation");
        assert!(r.probe(a, &id).await);
        // Inject loopback only in the test, below production inventory validation.
        r.state.get_mut().inventory = Some(Inventory {
            origin: HOST.into(),
            server_id: id,
            addresses: vec![wrong, a],
        });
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
        router
            .state
            .lock()
            .await
            .inventory
            .as_mut()
            .unwrap()
            .addresses
            .push(b);
        first.abort();
        let _ = first.await;
        assert_eq!(send().await.unwrap().text().await.unwrap(), "backup");
        let end = timeout(Duration::from_secs(2), live.chunk())
            .await
            .expect("stalled live stream never retired");
        assert!(matches!(end, Err(_) | Ok(None)));
        assert_eq!(writes_a.load(Ordering::SeqCst), 1);
        assert_eq!(writes_b.load(Ordering::SeqCst), 1);
        assert_eq!(writes_wrong.load(Ordering::SeqCst), 0);
        assert!(router.install(None).await);
        assert!(router.state.lock().await.active.is_none());
        crate::routes::ROUTERS.lock().unwrap().remove(HOST);
        second.abort();
        other.abort();
        server.abort();
    }
}

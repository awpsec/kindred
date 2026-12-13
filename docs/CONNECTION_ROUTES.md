# Switching between LAN and Tailscale

The desktop keeps one saved HTTPS address for a server. A signed-in session
learns up to 16 private network addresses from that server. Sign in once
while the original address works and let discovery finish before changing
tailnets. At home, allow Kindred local network access on macOS. The server
must still be reachable over the LAN or another working path.

On a Linux host using Tailscale Serve, follow the matching server repository’s
`docs/LAN_ROUTES.md` to enable a dedicated LAN listener on trusted interfaces.
The helper advertises usable private IPv4 and IPv6 addresses. It requires
explicit source restrictions and firewall rules because traffic that arrives
over the LAN bypasses tailnet access rules. A loopback-only Docker port by
itself cannot provide LAN fallback.

## How it works

- The saved name, TLS certificate checks, sign-in and permissions stay the
  same. The desktop learns routes only from the authenticated
  `/api/connection-routes` endpoint and checks for changes every minute.
  The cache contains network addresses, a timestamp, origin and installation
  ID. It contains no account token. Entries expire after seven days on disk.
  A fresh empty response or removal of the endpoint clears the saved routes.
- The desktop gives the LAN a short head start. It checks HTTPS health and
  the installation ID before selecting an advertised path. Health probes
  carry no credentials. The ordinary hostname remains the fallback. The
  desktop does not search subnets or change system DNS, proxy or VPN settings.
- A loopback listener accepts HTTPS CONNECT for the saved name and port only.
  It passes encrypted traffic to the selected address. A failed connection
  can try another path before the first application byte is sent. Existing
  streams are checked every five seconds. On a switch, chat reconnects its
  live feed and refreshes the current view. The transport never resubmits
  a message or approval. A write interrupted in transit can still fail.
- Tailscale hostnames use the listener from the first launch. Other supported
  HTTPS names with new routes use it on the next desktop launch. Local HTTP,
  IP literals and older macOS WebViews keep their ordinary connection.
  The main WebView cannot use this listener to fetch third-party sites.
  External images may show a fallback. Links opened in the system browser
  still need working browser DNS and network access.

## Planned 0.92.4 acceptance

Use the normal release and installation checklists after version approval.
Include the Artifacts workspace, account menu alignment and skipped computer
handoffs in the same regression pass.

1. Stage the matching server and the optional LAN helper. Check the certificate
   and installation ID from both paths. Check that an unapproved source cannot
   use the listener. Keep the direct tailnet path available during rollback.
2. On Apple Silicon with macOS 14 or later, Windows x64 and Linux x64, sign in
   on the original tailnet. Keep a chat open with a draft and a streaming
   reply. Change the client tailnet on the trusted LAN. Confirm that the
   reply continues, the draft survives and a new message arrives once.
   Check background notifications, file downloads and account switching.
3. Quit and reopen without the original DNS service. Test the reverse switch
   by restoring the tailnet and leaving the LAN. Disable both routes, restore
   one and check session recovery. Repeat with a stale address and mismatched
   installation ID. Verify a denied macOS LAN permission leaves the tailnet
   usable. On Windows repeat with hardware acceleration disabled.
4. Verify a server without route discovery, a local standalone installation,
   and the in-app and external-browser Artifacts views. Follow the server
   guide to withdraw LAN access if any deployment check fails.

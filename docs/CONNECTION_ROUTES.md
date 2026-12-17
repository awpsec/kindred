# Switching between LAN and Tailscale

On a supported desktop, open **Settings → Network** after signing in. The
server name stays the same on Wi-Fi, Ethernet and Tailscale. Kindred checks
the private addresses that this server shares and prefers a working LAN path.
Your computer and the server can use different network adapters as long as
the local network lets them reach each other.

- **In use** is the selected path for new connections. **Ready** is a
  verified alternative. The time beside it includes the HTTPS health check.
  Healthy transfers can finish on their original connection.
- **Checking** means a check is pending. If a check fails, the row shows
  the reason when available. **HTTPS failed** or **Unverified server** means
  this path could not be verified. The ordinary server name can appear as
  **Unverified** when no advertised route is available.
- Use **Refresh routes** to request new addresses and recheck them. Switching
  is automatic even with Settings closed. Refresh does not change the server,
  open a port or edit your VPN.

Before switching tailnets for the first time, sign in over the working
connection and confirm a LAN row says **In use** or **Ready**. If all LAN
rows are unreachable, check that you're on the server's trusted network.
On macOS, allow Kindred when the system asks for Local Network access.
If the prompt never appears, open **System Settings → Privacy & Security →
Local Network**. Turn Kindred on. If it’s missing, click **+** and choose
Kindred from Applications. Return to Kindred to recheck both paths.
A successful Terminal check does not confirm the app has this permission.
See [Apple’s local network guidance](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy).
A guest network may block other devices. Away from home you’ll still need
a path to the server.

On a Linux host using Tailscale Serve, follow the matching server repository’s
`docs/LAN_ROUTES.md` to enable a dedicated LAN listener on trusted interfaces.
The helper advertises usable private IPv4 and IPv6 addresses. It requires
explicit source restrictions and firewall rules because traffic that arrives
over the LAN bypasses tailnet access rules. A loopback-only Docker port by
itself cannot provide LAN fallback.

## How it works

- The saved name, TLS certificate checks, sign-in and permissions stay the
  same. The desktop learns routes only from the authenticated
  `/api/connection-routes` endpoint and checks again every minute.
  Failed discovery retries start at two seconds and back off to one minute.
  The cache contains network addresses, a timestamp, origin and installation
  ID. It contains no account token. Entries expire after seven days on disk.
  A valid empty response or a missing endpoint clears the saved routes.
  Temporary errors and malformed responses preserve the last good addresses.
- Discovery checks the advertised paths in parallel. Each must pass HTTPS
  and return the matching installation ID. Checks carry no credentials.
  A healthy LAN path stays selected even if another LAN interface responds
  slightly faster. The ordinary hostname remains the fallback. The desktop
  does not search subnets or change system DNS, proxy or VPN settings.
- While signed in, Kindred checks selected and connected paths about every
  three seconds and idle alternatives about every fifteen seconds. It also
  retries transiently failed LAN paths while Tailscale is selected and
  rechecks on focus and network availability signals. On macOS it also
  rechecks on system wake and network changes. A new connection can
  use cached addresses even when the original DNS name stops resolving.
- A loopback listener accepts HTTPS CONNECT for the saved name and port only.
  It passes encrypted traffic to the selected address. A failed connection
  can try another path before the first application byte is sent. When a path
  fails, Kindred closes streams to that peer. Chat reconnects its
  live feed and refreshes the current view. The transport never resubmits
  a message or approval. A write interrupted in transit can still fail.
- Tailscale hostnames use the listener from the first launch. Other supported
  HTTPS names with new routes use it on the next desktop launch. Local HTTP,
  IP literals and older macOS WebViews keep their ordinary connection.
  The main WebView cannot use this listener to fetch third-party sites.
  External images may show a fallback. Links opened in the system browser
  still need working browser DNS and network access.

## Verify a handoff

1. Stage the matching server and the optional LAN helper. Check the certificate
   and installation ID from both paths. Check that an unapproved source cannot
   use the listener. Keep the direct tailnet path available during rollback.
2. On Apple Silicon with macOS 14 or later, Windows x64 and Linux x64, sign in
   on the original tailnet. Confirm that Settings → Network lists both
   private paths and selects LAN. Keep a chat open with a draft and a streaming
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

# macOS notch notifications

Settings → General → System → **Notch notifications** enables a local, opt-in
notification surface. It replaces Kindred's system banners while enabled. The
existing global and per-bot notification preferences still decide which alerts
are delivered. Custom previews appear during macOS Focus; the setting explains
this difference. They are silent. Notch alerts are suppressed while the Kindred application is active, including its Accounts/settings windows. Focus is rechecked before presentation and on each alert refresh; foreground alerts are discarded, not queued for later. Explicit Settings tests remain visible while Kindred is active.

The bundled `notch.html` surface displays the bot's original animated avatar,
name and “sent you a message.” on one line. The entire notification is one button that brings Kindred forward;
it collapses back into the notch automatically after three seconds unless held by pointer hover or accessible keyboard focus. Leaving restarts the countdown. There is no close button. Motion follows both the notification's account preference and the live
system Reduce Motion setting.

The native window follows the display containing Kindred, falling back to
`NSScreen.mainScreen` if necessary. Cocoa screen coordinates handle Retina and
monitors with negative or vertically stacked origins. On notched displays,
`safeAreaInsets` and the auxiliary top areas place content below the camera.
Other displays use a small top-center stem and rounded card. Display geometry
is refreshed while an alert is visible, including after docking or unplugging.

The window is transparent, borderless and non-focusable. `orderFrontRegardless`
shows it without making it key or activating Kindred. It joins Spaces and uses
the fullscreen auxiliary collection behavior. Tauri's `macos-private-api`
feature/configuration is needed for macOS webview transparency. This is the
directly distributed desktop app, not an App Store packaging configuration.

The native queue holds at most twelve alerts; overflow uses system banners.
An alert that fails to render within five seconds also falls back to a system
banner. Native expiry prevents a stalled webview from leaving a stuck overlay.
The queue is cleared on sign-out/profile change. Notification commands are
restricted to the bundled alert window; it receives neither API tokens nor
arbitrary navigation destinations. The open action uses the native saved
destination and checks the session generation.

## Verification

`tools/frontend/test-notch-notifications.cjs` exercises the actual bundled UI
in Chromium and WebKit, including avatar animation, long/untrusted previews,
notched and external layouts, open/dismiss, reduced motion, and Settings on all
three platform flags. Rust tests exercise screen placement and trusted URLs.
These tests do not substitute for native Mac testing.

Before releasing, verify an actual Apple Silicon build on macOS:
background delivery while typing in another app, fullscreen Spaces, VoiceOver,
multiple displays, docking/removal, clamshell mode, hover expiry, queue bursts,
profile changes, and system-banner fallback. Linux source validation cannot
establish native macOS focus, stacking, or fullscreen behavior.

References: [Apple screen safe areas](https://developer.apple.com/documentation/appkit/nsscreen/safeareainsets),
[Apple auxiliary top areas](https://developer.apple.com/documentation/AppKit/NSScreen/auxiliaryTopLeftArea-uglc),
[Tauri window configuration](https://v2.tauri.app/reference/config/).

Notch-extension layout: the visible black surface follows the measured hardware notch width plus 24 points on each side. The native window reserves another 8 transparent points on each side and 44 points below the safe-area inset. The bridge and content form one continuous rounded black silhouette, revealed downward from the notch and collapsed back into the notch after three seconds. Content uses a 20-point avatar and a single-line notification; long names truncate without wrapping. Displays without a notch use a 240-point reference width. Browser checks cover both engines and changing notch widths; the geometry test covers notched, external, stacked and narrow displays. Native Mac visual acceptance remains required for this revision.

## Clipped content correction (2026-09-19)

A native Mac report showed the content obscured by the camera area. The alert
now disables native HTML button appearance, uses an explicit height, and places
the avatar/text row absolutely below the camera clearance instead of relying on
button padding. Native geometry also checks auxiliary menu-bar areas even when
`safeAreaInsets.top` is zero; a known camera cutout cannot use the 12px external
monitor layout.

Browser regressions use 240×76 and 304×56 CSS-pixel viewports matching the native
frames, and verify content bounds with 32, 37 and 48-point camera clearances.
Both Chromium and WebKit pass. The native-independent geometry tests run with
`rustc --test desktop/src/notch_geometry.rs` and pass.

These are corrections to identified layout weaknesses, not a confirmed native
Mac acceptance result. The native positioning change requires rebuilding the
Apple Silicon client; resource-only repackaging is insufficient. Before release,
verify the visible content below the physical camera, three-second collapse,
and click-to-open on an actual notched Mac, including the display configuration
from the reported failure. Do not treat a browser mock as proof of native rendering.

## Tuneful motion reference

Reference inspected: Tuneful's official Notifications demo at
https://tuneful.app/ (https://tuneful.app/videos/notifications.mp4), sampled
through its browser video player. The observed treatment widens and deepens a
single black silhouette, with concave top shoulders and rounded lower corners;
content reveals during expansion and withdraws before contraction finishes.
Kindred implements that visual behavior independently, retaining its own avatar,
single-line message, click action and three-second timeout.

The native window remains fixed while an interpolated path changes the visible
silhouette. Opening uses a sampled damped spring with a small overshoot; content enters
90ms later over 260ms. Closing contracts over 300ms, with content withdrawing
in the first 130ms. Interrupted openings close from their current shape. The
collapsed shape is prepared before `present`, avoiding a full-card first frame.
Reduce Motion uses short opacity fades without shape morphing, translation or blur. External-display corners are
bounded by the shorter collapsed height.

Browser motion previews are illustrative, not native macOS acceptance. The
previous native-camera clearance rebuild/verification requirement still applies.

## Refined interaction

Hover subtly widens the silhouette without scaling text. Queued alerts exchange
content inside the open shape instead of collapsing between each message. The
renderer receives only the avatar, name, motion preference and queue count;
message bodies stay native for system-banner fallback. A polite status region
announces the fixed notification phrase. DOM keyboard focus holds expiry,
Escape dismisses, and Enter/Space opens. The native window remains non-focusable:
VoiceOver announcements and keyboard reachability require real Mac validation.

## Notch island: working bots, message card and hover panel (2026-12-09)

This revision supersedes the single-line layout and the "name and fixed phrase
only" rule above. The surface is one black silhouette grown from the camera
housing, in three shapes:

- **Wings.** While bots work and Kindred is in the background, the notch
  widens 40 points on each side: the lead bot's avatar on the left, live bars
  (and a count when more than one bot works) on the right. Wings appear only on
  displays with a camera housing; elsewhere they would float over windows.
  Settings → **Show working bots beside the notch** turns them off (default on).
- **Card.** A message opens downward from the notch (or from the wings): avatar,
  name, a short phrase for the kind (asked you something / needs you / needs
  your approval / needs help / reminder) and a two-line preview. The preview is
  the same text a system banner shows, flattened to one paragraph, stripped of
  control and bidirectional-override characters and capped at 160 characters
  natively before it reaches the webview; it is rendered as text. Cards last 3 s
  (4 s for longer previews), held by hover or keyboard focus. Dismissing a card
  while bots work folds it back into the wings.
- **Panel.** Hovering the wings lists up to three working bots with their task
  label and elapsed time. Clicking a row opens that bot's conversation.

The connected window sends the working list through `set_notch_activity`
(trusted main surface only): run id, bot id, chat id, name, avatar and a label
of at most 90 characters, six bots at most. The run and chat stay native and are
used only to open the conversation; the surface sees name, avatar, label and
start time. The window resends every minute; native code drops a list that has
not been refreshed for five minutes, and clears it on sign-out or profile change.

The native window now keeps one fixed frame (bridge + 200 by menu bar + 150
points) for every shape, so changing shape never resizes the webview mid-
animation. `ignoresMouseEvents` stays on except while the pointer is over the
drawn silhouette (`hit()` in `desktop/src/notch.rs` mirrors the shapes in
`ui/notch.js`), so the transparent area never blocks the menu bar or windows
beneath. Pointer position is read every 100 ms while the surface is visible;
the DOM is told only while the pointer is inside the window. Presented alerts
expire natively after 6 s without a renewal. Wings hide when Kindred becomes
active and return when it moves to the background; the surface re-presents if
native code hid the window behind its back.

Verification on Linux: Rust unit tests for frame, hit testing, preview
cleaning, activity sanitizing, kinds and modes; an Apple Silicon `cargo check`
against stub SDK headers; `tools/frontend/test-notch-notifications.cjs` in
Chromium and WebKit. Not verified: native Mac behavior. Before release check, on
a notched Mac: click-through beside the wings (menu bar items and status icons
stay clickable), hover-to-panel responsiveness, wings hiding/returning on app
switches and fullscreen Spaces, an external display (no wings), whether the
main window keeps the working list fresh while hidden, and VoiceOver.

## Clicking a notch alert opened the wrong conversation (2026-12-09)

Report: clicking an Ochrane or Perseus alert brought Kindred forward on
whichever chat was already open (Helia) instead of the bot that sent it.
Server routing was correct (each event resolves to the sender's chat) and the
shared UI opens the right chat when it receives the click. The click was lost
natively: macOS activates Kindred on mouse-down; an active Kindred retires notch
alerts (any `state`/`release` call, or the activation watch, runs the
foreground rule), and the surface sent `open` only after its fold animation, so
`open` no longer found the alert. Now the surface sends `open` (and
`open_activity`) at the click, and native code keeps alerts it retires on
activation openable by id for 10 seconds. Regression coverage: a browser test
retires the queue 60 ms after the click and requires the right alert to open;
a Rust test covers the retired-alert lookup. Native Mac confirmation pending.

The reporter was clicking ordinary macOS banners, not the notch, so the notch
race above was a real but separate bug. The banner cause: while Kindred sits in
the background macOS can end its web content process; Tauri then reloads the
page. The click event emitted during that reload has no listener and is lost,
and the reloaded page restores the last saved conversation. On desktop that
snapshot was only written on send, queue edits and unload, so it kept pointing
at Helia. Fixes: native code now remembers the last activated destination for
60 seconds (same session only) and the page claims it with
`take_notification_open` on connect; the live event path also claims it so it
cannot open twice. The page now saves the open conversation whenever the bot or
chat changes and when the window is hidden. Regression coverage:
`tools/frontend/test-notification-reload.cjs` (switch chats then reload keeps
the current chat; a pending click after reload opens the sender's chat).
Native Mac confirmation pending.

# Artifact rendering and editing regression

The production app CSP disallows inline scripts. Its previous policy also disallowed inline styles. A `srcdoc` frame inherits that policy, so its own more permissive meta policy cannot make an HTML/React artifact run. Earlier browser and native fixtures omitted those HTTP headers and therefore missed the production failure.

All executable artifact views now navigate to `/artifact-frame.html`, a static shell with its own HTTP policy. The parent sends the compiled document after the shell loads. The response enforces `sandbox allow-scripts` (without same-origin), blocks network/storage/parent access, and allows only inline code/styles and embedded media/fonts. The shell accepts its document only from its parent. The authenticated app retains `script-src 'self'`; local fonts, embedded document fonts, document workers and the same-origin frame endpoint are explicitly allowed. Inline styles are allowed for the sanitized DOCX renderer’s generated styles and document formatting; inline JavaScript remains blocked. The Word layout regression now runs with these production headers as well, rather than checking only that text appeared.

The Linux navigation callback also reports subframes. The exact same-server renderer path bypasses main-window connection tracking, so opening an artifact cannot start a false reconnection timeout. The old `about:srcdoc` guard remains for compatibility.

## Choosing a renderer

A hosted Markdown source opens in a numbered code view. **Preview** shows the formatted text and folds a leading YAML metadata block. Markdown is inert in both views. Images show their descriptions, raw HTML is escaped, and code fences stay examples. A file containing HTML or JSX examples stays Markdown after a save. Files above 262,144 characters keep a plain source view. The attachment size limit is separate.

**New doc** starts a page-layout document with a `state.kindredDocument.version` marker. The native rich editor saves structured content and HTML on the first edit. Word, spreadsheet and PDF previews retain their page or cell geometry. The dark PDF display adjusts the paper and text, protecting embedded raster images where the renderer can identify them. Scanned pages can keep their original colors. These display changes leave downloads unchanged.

## Interactive artifacts

HTML and React previews use the selected Kindred theme as their starting palette. An explicit color in the artifact still wins. Use the supplied properties for a dashboard that follows the reader's theme and include fallbacks for exported snapshots.

```css
.panel {
  background: var(--kindred-surface, #f5f5f5);
  color: var(--kindred-fg, #171717);
  border: 1px solid var(--kindred-line, #ddd);
}
.caption { color: var(--kindred-muted, #585858); }
```

The root has `data-kindred-theme="light"` or `"dark"`. Read this attribute on startup and listen for `kindred-theme-change` on the window to redraw canvas charts. The event carries `detail.scheme`. These values reflect the app preference even when a media query sees the device's appearance. A theme change keeps the existing frame, its state and its scroll position.

Full HTML documents retain their document, head and body structure. The app renderer detects HTML and JSX from the supplied code to handle older artifacts with stale format metadata.

A missing frame startup handshake now produces a visible error rather than an unexplained blank page. Script errors and CSP resource failures are also reported. This change does not add unrestricted external dependencies or new executable language runtimes.

## Verification

- Run `test-artifact-destinations.cjs` and `test-document-review.cjs` for desktop card clicks, browser links, live revisions and unsaved dashboard changes.
- Run `test-artifact-markdown.cjs` for editing during a save, cross-tab appearance changes, chat review and downloads.
- Run `test-markdown-file-actions.cjs` for attachments, syntax highlighting and inert formatting.
- Run `test-artifact-frame-theme.cjs` and `test-document-theme.cjs` for live dashboards, embedded images, paper and sheets.
- `test-artifact-policy.cjs`: real response policies, inline-script rejection in the parent, and header-enforced frame isolation even without an HTML sandbox attribute.
- `test-artifact-rendering.cjs`: HTML/React with deliberately incorrect saved labels, full-document authored styling, opaque frame isolation, preservation of Markdown during edits and absence of metadata controls. Optional `KINDRED_ARTIFACT_FIXTURE` loads a local JSON artifact without committing its private contents.
- `test-native-workspace-artifacts.cjs`: actual Linux desktop navigation, shared-state initialization, visible HTML/React content and optional saved artifact. Set `KINDRED_NATIVE_EXE` and run under a display or `xvfb-run`. The fixture now sends the production CSP/X-Frame-Options and loads its probe as a same-origin external script, rather than bypassing policy with an inline probe.
- `test-artifact-studio.cjs`: existing editing, revision conflict, folders, pinning and interactive-state regression coverage.

This change includes both server response policies/routes and desktop navigation handling. Package the matching server and desktop source. Do not treat a fixture without the production HTTP headers as acceptance for a hosted or standalone artifact.

When the artifact library is pinned, its page-level reveal control fades out and becomes inert/hidden to accessibility; the pane itself retains the pin control. Unpinning restores the page control.

2026-09-23 production-header follow-up: the saved running-list HTML rendered in Chromium, WebKit and the rebuilt Linux desktop. Browser checks also covered HTML/React, shard rendering, editing, shared state/conflicts, folders/pinning, fonts and response-enforced isolation. The native check waited beyond the connection watchdog and verified that the main window stayed visible without opening Accounts. Word layout checks in both browser engines verified 816×1056 page dimensions, embedded fonts, headings, headers/footers, images and merged table cells under the same app policy. Native macOS and Windows were not exercised in this follow-up.

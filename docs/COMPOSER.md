# Writing messages

Type `- `, `* ` or `+ ` at the start of a line to begin a bulleted list.
For a numbered list, type one to three digits followed by `. `, such as `1. `
or `100. `. The starting number is preserved when sent or restored. Four-digit
prefixes such as `2024. ` stay plain text.
**Enter** adds the next bullet or number; Enter on an empty item exits the list.
**Tab** indents and **Shift+Tab** outdents. Outside a list, Enter sends the
message and Shift+Enter inserts a line break. To send a list, click **Send**.
When the bot is idle, Ctrl/Cmd+Enter also sends the list.

**Ctrl+Shift+7** (**Cmd+Shift+7** on macOS) toggles numbered lists.
**Ctrl+Shift+8** (**Cmd+Shift+8** on macOS) toggles bulleted lists. These
optional shortcuts convert selected lines or remove that list formatting. The composer + menu contains
Attach files and Teach a task. List formatting is part of typing.

Pasted Markdown and restored drafts support continuation and indentation too.
Lists are sent and saved as ordinary Markdown, including nested lists produced
by Chromium's and WebKit's different DOM structures. Mention chips and native
undo remain intact. Undo after autoformat restores the literal prefix; typing a
space next keeps that line as plain text.

The shared UI serializes browser line wrappers without adding a trailing line or
joining adjacent lines. It preserves intentional internal blank lines. Sent user
messages render line breaks through Markdown instead of preserving incidental
whitespace between generated HTML elements. Single-line messages therefore have
one line of content plus the normal bubble padding. Plain-text fallback messages
keep their whitespace, and code blocks retain their existing formatting.

The Artifacts refresh control is an icon with the accessible name and tooltip
**Refresh artifacts**. Its fixed dimensions prevent the previous wrapped label
at narrow widths. Linux now defaults to 115% reading size; saved preferences are
not overwritten. The default change applies to shared chat UI and bundled
Accounts/permissions pages.

## Typing on the Mac

The Mac desktop composer keeps spelling underlines and manual corrections.
It turns off inline predictions in this field only. Wrapping, shrinking and
starting a reply place the editor at its final position immediately. The
composer measures the text before moving it back between the controls.
Mentions wait until the input method finishes composing the name.

## Opening conversations

A small animated version of the selected bot appears while an uncached
conversation prepares its initial history and necessary task details. The
message area becomes visible and interactive after its scroll position is
restored. Ready cached conversations retain their immediate opening and saved
reading position. Sidebar navigation and the composer remain available.

When opening at the newest unread message returns only a short tail, Kindred
fetches preceding context up to the normal 50-message page before revealing it.
It does not load the entire history or wait for imaginary older messages in a
genuinely short conversation. Subsequent history paging preserves the existing
readable messages and scroll anchor. Failed opening requests show Retry; late
responses cannot replace another selected conversation. Reduced-motion settings
turn off the loading animation.

## Leaving and returning to the page

Navigation pauses new API requests before the old document leaves. If you choose
Stay in the teaching confirmation, the first click or keystroke resumes updates
once that document can render again. Automatic polling waits for that interaction;
there is no portable event identifying a cancelled leave-page dialog. The original
action waits for recovery rather than being dropped or replayed. Returning through
page history also resumes updates.

A change already sent is kept intact if navigation is cancelled. If the page leaves
before its response is confirmed, the result is uncertain: check whether it completed
before retrying. A change waiting for page recovery is reported as not sent if the
page leaves first. Neither state automatically repeats a write.

## Verification scope

`tools/frontend/test-mac-composer-typing.cjs` exercises the Mac desktop
layout in Chromium and WebKit. It checks the position of the text at the
first wrap, replacement edits, shrinking, replies and mention composition.
To check the native animation on a Mac, type in a short draft and again
near the first line break. Correct a word, then keep typing and delete back
to one line. Check that spelling marks stay with the word and the caret
stays visible. Browser fixtures cannot draw the macOS correction overlay.

`tools/frontend/test-composer-lists.cjs` runs in Chromium and WebKit with Linux,
Windows, and macOS platform fixtures. It checks typed line breaks, intentional
blank lines, sent payloads and bubble height, typed markers, Enter continuation, Tab indentation, selected-line lists, continuation
and exit, undo, mention preservation, IME Enter, paste, draft reload, and reading
preferences. `test-numbered-lists.cjs` checks start values, numbered autoformat,
Enter/exit, native undo, four-digit plain text, multi-digit parent indentation
through actual sending and rendering, and marker containment under text scaling,
CSS zoom and different viewport widths. `test-feedback-library.cjs` checks the refresh icon at 1280, 800 and
390 pixel widths, manual refresh, and explicit size persistence.

`test-chat-opening.cjs` holds history and historical task-detail responses
separately to verify that the bot remains visible until the first page can be
scrolled. It checks immediate cached opening, real single-message chats, failed
loads and Retry, navigation during a delayed response, and reduced motion in
Edge and WebKit. Existing history, reload, unread-attention, composer-motion and
connector-stack suites also cover the surrounding behavior.

The existing composer-motion, send-flow, send-recovery, commands, dictation,
artifacts and user-flows suites also pass in both engines. The dictation suite's
real browser microphone/transcript checks run in Edge only; WebKit covers its
local IPC fixture, settings and layout. No real provider request was sent.

These are source and browser-fixture checks, not acceptance of new native
packages on the owner's machines. The changes remain unreleased; a future
approved release must rebuild both desktop packages and the server, including
the standalone server bundle. A desktop-only update cannot replace an older
server's chat UI.

## Working bots and queued messages

While a bot is working, **Send** asks it to use your message during the current
turn if possible. To save a separate follow-up for its next turn, hold **Command**
on macOS or **Ctrl** on Windows and Linux. The send arrow changes to **Queue
message**. Press **Enter** or click the button while holding the key.

Queued messages stay in dashed bubbles above the composer as new replies arrive.
Each moves into the conversation when its turn starts. Bots pick up queued
messages in order. In a team conversation each recipient has its own queue,
and the bubble moves into chat when the first recipient starts. Shared rooms
and answers to a bot's question use their usual send controls.

Click the pencil to withdraw a waiting message and restore it below any text
you are drafting. Kindred also restores its files and reply. **Send** submits
the revised message normally. Hold the shortcut again to queue it.

## Pending requests and task progress

Simple approvals and choices appear in a tray above the composer. Its pager uses
request IDs and creation order. Minimize keeps the count and any custom answer.
Server-confirmed terminal request identities suppress older pending-feed reads,
including after a receipt page unloads. A different request keeps its own controls.
Approvals and choices each appear once; their terminal receipt stays at its
original chat position. Approved means permission was granted, not that an action
succeeded. Email reviews and computer handoffs remain in the conversation.

**Summaries** is an experimental fourth progress option. Balanced remains the
default. Each run records its mode when it starts; later preference changes apply
to new runs. Only explicitly tagged commentary for that run and phase can group.
Long tasks with at least three updates use an inset disclosure. Short tasks and
historical messages without tags remain ordinary messages. Final results, files,
errors and requests stay outside. Completion does not collapse a group being read
or one manually expanded.

Reminders created in one task share a stable pager. Scheduling edits and
cancellation keep each reminder's ID and position; an older untagged reminder
never joins a batch because it happens to be adjacent.

## Email review and delivery

Review opens the full email card. Save edits changes the reviewed revision and
never sends. Send requires approval of that exact revision. The card says Sent
only after the connector returns success. A pre-dispatch failure stays Not sent;
a lost or failed dispatch receipt is Delivery unknown. Check the Sent folder
before requesting another review.

Review to send again opens a prefilled editor and requests a fresh bot review task,
with a new card and approval. It cannot replay the old call. The old card and its
delivery state stay in history. This path requires the bot to prepare the new draft;
requesting review does not mean that the new draft is ready or sent.

## Native iOS dictation

Supported iOS pages use Apple's on-device speech recognizer through a document-, chat- and operation-bound native bridge. The native capability controls availability; a microphone permission flag or a desktop model flag does not enable transcription. Dictation defaults on for a supported language, with a separate device preference. Opening Settings never requests microphone or speech permission.

An empty draft uses the microphone as the primary control. Text or attachments keep Send primary and the microphone beside it. While recording, Stop stays in the original mic cell; a populated-start session retains the disabled Send slot. All three mic controls have a 36-pixel painted circle, 20-pixel icon and 44-pixel target. The pointerdown caret/focus is captured before native work; dictation does not open a closed keyboard.

Partial text replaces only a transient span. Stop commits the preview/final as editable draft text. Explicit Cancel, Escape or chat/account departure removes only this session's span. Background, interruption and recognition errors keep the visible words. Late, duplicate, foreign-context and over-limit callbacks cannot change another draft. No dictation path sends a message. Recording stops after a minute; authorization/finalization have finite deadlines. Private HTTP origins use cryptographic random bytes for operation IDs without requiring the secure-context randomUUID API.

Browser fixtures prove shared lifecycle and layout using a synthetic bridge. Apple microphone capture, permissions, recognition quality, interruptions and actual offline availability remain native/device verification facts.

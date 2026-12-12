# Slack monitors

Open **Settings → Connections → Slack**. Choose the Slack account or app bot that should receive events. Assign a teammate, select the conversations and events to monitor, and describe when the teammate should reply. The Slack app needs access to each conversation.

## Enable automatic replies

A listen-only connection still receives events. Kindred holds automatic replies until the monitored Slack identity can post. It never forwards a held reply through ChatGPT, Claude or another connector. Granting access later applies to new events only.

1. In the Slack app’s **OAuth & Permissions** page, add [`chat:write`](https://docs.slack.dev/reference/scopes/chat.write/) under **User Token Scopes** for an existing Slack account or **Bot Token Scopes** for a Slack app bot.
2. Reinstall the app in the same workspace and authorize the updated scopes.
3. Update the existing connection in Kindred with the refreshed credentials. Use the private connection form and keep tokens out of chat.
4. Check that the listen-only notice has cleared. The teammate’s normal approval settings still apply.

Kindred sends replies directly with Slack’s [`chat.postMessage`](https://docs.slack.dev/reference/methods/chat.postMessage/). Top-level messages get a top-level reply. Replies in a thread stay in that thread. Each incoming event can be answered once. Events from apps and bots can trigger alerts, but they never receive automatic replies. If Slack delivery is uncertain, check the conversation before taking further action. Kindred won’t resend automatically.

## What appears in Kindred

Slack conversations stay in Slack. Automatic Slack and Gmail checks keep tool activity in the task history. Requested alerts, decisions and failures still appear in Kindred. A task you start in Kindred chat uses your usual connector and approval preferences.

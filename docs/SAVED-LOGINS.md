# Saved logins

Open **Settings → Connections → Saved logins** to create a vault or manage website accounts. Choose a separate passphrase of at least 14 characters and keep a copy somewhere safe. There’s no passphrase recovery. Resetting the vault deletes all of this workspace’s saved logins across devices.

Choose **Add login**, select the bot, and enter the exact website that hosts the sign-in form. For example, a login saved for `https://login.example.com` is available only for that address and bot. The port matters. Enter the username and password, or leave the username empty for a password-only form. To move a login to another site or bot, create a separate entry.

## When a bot needs to sign in

1. Select **Sign in** on the computer request. Kindred checks the website open on that bot’s computer. Check the bot name and website in the dialog before continuing.
2. Unlock saved logins and choose an account, or enter the login manually. Saving the login for this bot is optional. Saving happens before submission, so a rejected login can still be saved. You can edit it in Settings.
3. Select **Sign in** to approve this use. The bot checks what happened and can continue using the account. Some sites need additional verification.

Private sign-in supports a single visible password field in the active top-level HTTPS page, with a standard form that posts to the same website. If Kindred can’t verify the form or the result is uncertain, use **Take over** to check the screen. Return to the website and close any password-manager views before choosing **Done & resume**. **Skip this step** leaves the computer closed.

## What’s private

Your device encrypts the saved list, including account and site names, before syncing it to your Kindred server. The vault passphrase stays on your device. Closing the dialog, hiding the page, changing profiles, or leaving the dialog idle for two minutes locks it. Bots have no tool to list, read, export, or unlock saved logins. One-time verification codes, tokens and ordinary secure entry cards are separate and never populate the vault.

An approved sign-in sends the selected credentials through your Kindred server to the bot’s browser. Kindred adds the password when the browser sends the form. The password field on the page stays empty. The model receives a handoff result without the credentials or a reusable reference. The website can show account details, including your username. Use trusted servers, computers, extensions and websites. Private sign-in does not isolate credentials from software with privileged access to the computer or from the destination website itself.

Removing a saved login or locking the vault won’t end an existing browser session. To end access, sign out on the bot’s computer or revoke the session with the service.

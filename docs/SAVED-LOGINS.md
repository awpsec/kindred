# Saved logins

Open **Settings → Connections → Saved logins** to create a vault or manage website accounts. Choose a separate passphrase of at least 14 characters and keep a copy somewhere safe. There’s no passphrase recovery. Resetting the vault deletes all of this workspace’s saved logins across devices.

Choose **Add login**, select the bot, and enter the exact website that hosts the sign-in form. For example, a login saved for `https://login.example.com` is available only for that address and bot. You can paste a full HTTPS sign-in URL. Check the website Kindred shows before saving. Only its host and port are kept with the HTTPS scheme. Enter the username and password, or leave the username empty for a password-only form. To move a login to another site or bot, create a separate entry.

## When a bot needs to sign in

Kindred checks the focused page when a sign-in card appears in your chat. This check reads no saved logins and submits nothing. If the page is still loading, Kindred can retry this check twice while the card is visible. You can also select **Check again**. On supported two-step sites, enter both fields together. Kindred sends the username first and waits for a password form in the same tab on the same website. It stops if another website opens or the password step cannot be verified.

1. Select **Sign in** on the card or in the toolbar. Kindred checks the current page again. If the browser briefly loses focus, is busy, or is loading, the dialog can check the page once more. Closing the dialog cancels the pending retry. Verify the bot name and website before continuing.
2. If you already have a vault, unlock it and choose an account or select **Enter manually**. Otherwise, enter your login in the private form. To keep a new login for this bot and website, select the save checkbox and unlock or create your vault. Saving happens before submission, so a rejected login can still be saved. You can edit it in Settings.
3. Select **Sign in** to approve this use. The bot checks what happened and can continue using the account. Some sites need additional verification.

Typing on the computer during **Take over** won’t add a login to your vault. If Kindred can’t verify a login form, choose **Save login** on the card to save an account for later. You supply the website address. Saving leaves the bot paused and sends nothing to the website. You’ll still need to sign in manually on an unsupported page.

If the website only asks for a password, Kindred offers only entries saved without a username. To use a saved username and password together, go back to the website’s username step and choose **Sign in** again.

Private sign-in supports standard same-site HTTPS password forms and Docmost’s email and password sign-in. Embedded sign-ins, other script-only forms, passkeys, and account or permission prompts may need manual control. If you reach the password step during a sign-in takeover, select **Sign in** in the computer toolbar to check the page again while the bot stays paused. If Kindred can’t verify the form or the result is uncertain, use **Take over** to check the screen. Return to the website and close any password-manager views before choosing **Done & resume**. **Skip this step** leaves the computer closed.

## What’s private

Your device encrypts the saved list, including account and site names, before syncing it to your Kindred server. The vault passphrase stays on your device. Closing the dialog, hiding the page, changing profiles, or leaving the dialog idle for two minutes locks it. Bots have no tool to list, read, export, or unlock saved logins. One-time verification codes, tokens and ordinary secure entry cards are separate and never populate the vault.

An approved sign-in sends the selected credentials through your Kindred server to the bot’s browser. For standard forms, Kindred adds the password when the browser submits the form. For a recognized Docmost login, the browser sends the same email and password request as the Docmost web app to that website. The live password field stays empty in both cases. If Docmost requests additional verification, the bot stays paused while you finish it. The model receives a handoff result without the credentials or a reusable reference. The website can show account details, including your username. Use trusted servers, computers, extensions and websites. Private sign-in does not isolate credentials from software with privileged access to the computer or from the destination website itself.

Removing a saved login or locking the vault won’t end an existing browser session. To end access, sign out on the bot’s computer or revoke the session with the service.

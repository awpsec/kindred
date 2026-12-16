# Saved logins

Open **Settings → Connections → Saved logins** to create a vault or manage website accounts. Choose a separate passphrase of at least 14 characters and keep a copy somewhere safe. There’s no passphrase recovery. Resetting the vault deletes all of this workspace’s saved logins across devices.

Choose **Add login** and enter the exact HTTPS website that hosts the sign-in form. The vault belongs to your Kindred profile. Every bot in that profile can use a login on the matching website, including logins saved for individual bots in older versions. Other profiles have separate vaults. The host and port must match. A different subdomain needs its own login. Pasted paths, query strings and fragments are discarded.

## When a bot needs to sign in

Kindred checks the focused page when a sign-in card appears in your chat. This first check reads no saved logins and submits nothing. If the page is still loading, Kindred can retry the check twice while the card is visible.

1. Choose **Sign in** on the card or in the computer toolbar. Check the exact website and bot name shown in the private dialog. The website icon is decorative.
2. Choose **Unlock & sign in** to use a saved login. A single matching account signs in immediately. If multiple accounts match the site, choose the one to use. You can also enter a login manually.
3. For a new account, select **Save for all bots after sign-in** to keep the login. Unlock or create your vault if prompted. On supported two-step sites Kindred sends your username first, then checks the site and tab again before sending the password.
4. When Docmost confirms success, Kindred saves the login if requested. If Docmost rejects it, the dialog clears the password and lets you correct it on the same page. If a standard form only confirms delivery, choose **Yes, save login** once you know the account opened. Closing the dialog without confirmation leaves the vault unchanged.

You can allow automatic sign-in for two minutes for the named bot on the exact website. This optional approval works only with a single matching login and a visible Kindred window. Hiding Kindred, switching profiles, opening the vault in Settings or changing the vault ends reuse. A different bot can use the same saved login after you unlock it. Kindred never automatically retries a rejected password.

Typing on the computer during **Take over** won’t add a login to your vault. If Kindred can’t verify a login form, choose **Save login** on the card to save an account for later. You supply the website address. Saving leaves the bot paused and sends nothing to the website. You’ll still need to sign in manually on an unsupported page.

If the website only asks for a password, Kindred offers only entries saved without a username. To use a saved username and password together, go back to the website’s username step and choose **Sign in** again.

Private sign-in supports standard same-site HTTPS password forms and Docmost’s email and password sign-in. Embedded sign-ins, other script-only forms, passkeys, and account or permission prompts may need manual control. If you reach the password step during a sign-in takeover, select **Sign in** in the computer toolbar to check the page again while the bot stays paused. If Kindred can’t verify the form or the result is uncertain, use **Take over** to check the screen. Return to the website and close any password-manager views before choosing **Done & resume**. **Skip this step** leaves the computer closed.

## What’s private

Your device encrypts the saved list, including account and site names, before syncing it to your Kindred server. The vault passphrase stays on your device. The device derives a non-exportable 256-bit key from your passphrase using PBKDF2 with SHA-256, 600,000 iterations and a random 16-byte salt. Each AES-GCM save uses a fresh 12-byte nonce and binds the ciphertext to the vault and revision. The profile database stores the encrypted envelope and version metadata. Closing the dialog clears the decrypted list. An optional automatic sign-in approval retains the key in memory for up to two minutes. Hiding the page or switching profiles clears it immediately. Bots have no tool to list, read, export, or unlock saved logins. One-time verification codes, tokens and ordinary secure entry cards are separate and never populate the vault.

An approved sign-in sends the selected credentials through your Kindred server to the bot’s browser. For standard forms, Kindred adds the password when the browser submits the form. For a recognized Docmost login, the browser sends the same email and password request as the Docmost web app to that website. The live password field stays empty in both cases. If Docmost requests additional verification, the bot stays paused while you finish it. The model receives a handoff result without the credentials or a reusable reference. The website can show account details, including your username. Use trusted servers, computers, extensions and websites. Private sign-in does not isolate credentials from software with privileged access to the computer or from the destination website itself.

Removing a saved login or locking the vault won’t end an existing browser session. To end access, sign out on the bot’s computer or revoke the session with the service.

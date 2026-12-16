"""Compare exact release commits for UI modules shared by client and server.

Read-only: source parity is necessary, not authorization to publish or deploy.
Native-only pages are excluded; character/runtime assets are explicitly covered.
"""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

SHARED = ('ui/navigation-search.js', 'ui/navigation-search.css', 'ui/bot-center.js', 'ui/bot-center.css', 'ui/shell-polish.css', 'ui/transcript-attachments.js', 'ui/routine-flight.js', 'ui/characters.js','ui/avatar-data.js','ui/tributes.js','ui/avatar-runtime/catalog.js','ui/avatar-runtime/catalog.json','ui/avatar-runtime/host.js','ui/avatar-runtime/grok-avatar-engine.mjs','ui/avatar-runtime/rolldown-runtime.mjs','ui/avatar-runtime/portraits.json','ui/avatar-runtime/PROVENANCE.json', 'ui/docker-network.js', 'ui/chat-media.js', 'ui/sheet-editor.js', 'ui/sheet-calculation.js', 'ui/fonts/DMSans-LICENSE.txt', 'ui/fonts/DMSans-SOURCE.json', 'ui/fonts/DMSans-Variable.ttf', 'ui/fonts/DMSans-VariableItalic.ttf', 'ui/fonts/Manrope-LICENSE.txt', 'ui/fonts/Manrope-SOURCE.json', 'ui/fonts/Manrope-Variable.ttf', 'ui/fonts/Geist-LICENSE.txt', 'ui/fonts/Geist-SOURCE.json', 'ui/fonts/Geist-Variable.ttf', 'ui/fonts/Geist-VariableItalic.ttf', 'ui/startup.js', 'ui/local-server-admin.js', 'ui/index.html', 'ui/mobile.js', 'ui/mobile-regions.js', 'ui/mobile-messages.js', 'ui/standalone-access.js', 'ui/artifact-editors.js', 'ui/editor-vendor.js', 'ui/progress.css', 'ui/app-policy.txt', 'ui/artifact-frame-policy.txt', 'ui/artifact-frame.html', 'ui/reading-size.js', 'ui/profiles.js', 'ui/updates.js', 'ui/server-update.js', 'ui/fonts.css', 'ui/fonts/InterVariable.woff2', 'ui/fonts/InterVariable-Italic.woff2', 'ui/fonts/LiberationMono-Regular.ttf', 'ui/fonts/LiberationMono-Bold.ttf', 'ui/fonts/LiberationMono-Italic.ttf', 'ui/fonts/LiberationMono-BoldItalic.ttf', 'ui/app.js', 'ui/markup-cache.js', 'ui/dictation.js', 'ui/style.css', 'ui/composer-text.js', 'ui/composer-resize-motion.js', 'ui/nametag-status.js', 'ui/activity-carousel.js', 'ui/commands.js', 'ui/artifacts.js', 'ui/workspace-artifacts.js', 'ui/settings-header-art.js',
          'ui/vendor.js', 'ui/visual-panels.js', 'ui/decision-receipts.js', 'ui/connector-cards.js', 'ui/connector-brands.js', 'ui/connector-catalog.js', 'ui/email-recipients.js', 'ui/group-activity.js', 'ui/computer-pointer.js', 'ui/document-preview.js', 'ui/document-worker.js', 'ui/profile-home.html',
          'ui/profile-home.css', 'ui/profile-home.js', 'ui/bundled-dialog.css')

SHARED += ('ui/favicon.svg', 'ui/brand-icon.svg', 'ui/brand-icon-light.svg', 'ui/brand-icon-dark.svg', 'ui/brand-icon.png', 'ui/brand-wordmark.svg', 'ui/apple-touch-icon.png')

SHARED += ('ui/document-review.js', 'ui/file-downloads.js', 'ui/computer-popout.js', 'ui/computer-popout.css', 'ui/voice.js', 'ui/voice-audio-worklet.js', 'ui/microphone-permission.js', 'ui/slack-monitoring.js', 'ui/gmail-monitoring.js', 'ui/login-vault.js', 'ui/website-login.js')

def verify(desktop, server, desktop_source, server_source):
    for source in (desktop_source, server_source):
        if not re.fullmatch(r'[0-9a-f]{40}', source):
            raise ValueError('Exact desktop and server source commits are required')
    hashes, mismatches = {}, []
    for name in SHARED:
        values = []
        for repo, source in ((desktop, desktop_source), (server, server_source)):
            result = subprocess.run(['git', '-C', str(repo), 'show', source + ':' + name], capture_output=True)
            if result.returncode:
                raise ValueError(f'Cannot read {name} at {source} in {repo}')
            values.append(hashlib.sha256(result.stdout).hexdigest())
        if values[0] != values[1]:
            mismatches.append(name)
        hashes[name] = values[0]
    if mismatches:
        raise ValueError('Desktop/server UI source mismatch: ' + ', '.join(mismatches))
    return {'passed': True, 'desktop_source': desktop_source, 'server_source': server_source, 'sha256': hashes}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--desktop', type=Path, required=True)
    parser.add_argument('--server', type=Path, required=True)
    parser.add_argument('--desktop-source', required=True)
    parser.add_argument('--server-source', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.desktop, args.server, args.desktop_source, args.server_source), indent=2))
    except (ValueError, OSError) as error:
        raise SystemExit('Release blocked: ' + str(error))

if __name__ == '__main__':
    main()

# GitPal

GitPal is a small personal, just-for-fun Chrome extension. I wanted my own way to save accepted LeetCode solutions to GitHub instead of relying on a third-party extension, so I built one.

Want to make it your own? Feel free to clone the project, change it, and build your own copy. The setup steps are below. GitPal is a hobby project and is not published on the Chrome Web Store.

## Features

- Detects Python/Python3 submissions and waits for an Accepted result.
- Captures source at submit time, rather than reading the editor after judging.
- Queues accepted submissions for review in the extension popup.
- Adds optional user-authored notes to the generated README.
- Retrieves the submitted runtime, memory usage, and time/space complexity from LeetCode when available and includes them in the README.
- Uploads to `problems/<problem-slug>/solution.py` with a metadata README.
- Updates extension-managed files using GitHub Contents API SHAs.
- Refuses to overwrite unrelated or externally changed solution files.
- Supports public repositories; private repository access is optional and requires broader GitHub permission.

## How it works

```mermaid
flowchart LR
  LC[LeetCode page] --> CS[Content script<br/>capture submit snapshot]
  CS -->|Accepted Python snapshot| SW[MV3 background service worker]
  SW -->|Queue metadata and source| ST[(chrome.storage.local)]
  PU[Popup] -->|Read pending metadata| SW
  PU -->|Explicit upload confirmation| SW
  OP[Options page] -->|Device Flow and repo selection| SW
  SW <-->|OAuth Device Flow / REST API| GH[GitHub]
  SW -->|Contents API writes| GH
  GH -->|Confirmed result| PU
```

The background service worker owns GitHub API requests and access-token handling. Popup and options pages use typed runtime messages. The popup does not upload automatically: open it and confirm each upload. The content script does not receive the GitHub token.

## Technology

- TypeScript, React, Tailwind CSS, Vite
- Chrome Extension Manifest V3
- GitHub OAuth App Device Flow and GitHub REST Contents API
- `chrome.storage.local` for credentials/settings/pending submissions and `chrome.storage.session` for temporary device authorization
- Vitest and jsdom

## Requirements

- Chrome 114 or later.
- Node.js 22.22.2 or later for the current toolchain and test dependencies.
- A GitHub OAuth App configured with Device Flow enabled.

## Make your own copy

1. Clone the repository and install its dependencies:

   ```sh
   git clone https://github.com/devnish0x/GitPal.git
   cd GitPal
   npm ci
   ```

2. Create your own GitHub OAuth App and configure its Client ID:

   ```sh
   cp .env.example .env.local
   ```

   Edit `.env.local` and set `VITE_GITHUB_CLIENT_ID` to your OAuth App Client ID. The Client ID is public and is embedded in the build. **Do not add a client secret**; this extension does not use one. `.env.local` is gitignored, so your local settings won't be included in your commit.

3. Build the extension:

   ```sh
   npm run build
   ```

   When the build succeeds, the ready-to-load extension is in `dist/`.

4. In Chrome, open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the `dist/` folder.

5. Open GitPal's settings to connect your GitHub account and choose a repository.

If setup or the build fails, [open an issue](https://github.com/devnish0x/GitPal/issues) with the command you ran and the relevant error output. Please remove any account details or other private information before sharing logs.

## Configure a GitHub OAuth App

Each developer cloning this project must configure their own OAuth App and Client ID:

1. In GitHub, create an OAuth App in **Settings → Developer settings → OAuth Apps**.
2. Set its homepage URL to `https://github.com`.
3. Enable **Device Flow** in that app's settings.
4. Copy the app's Client ID into `.env.local` as `VITE_GITHUB_CLIENT_ID`.
5. Rebuild and reload the extension.

No callback URL is used by this Device Flow implementation. GitHub's client secret is neither required nor safe to distribute in an extension.

### Repository permissions

The default authorization requests the `public_repo` scope, which allows syncing public repositories. To include private repositories, check **Include private repositories**, save, disconnect, then reconnect. GitHub's classic OAuth `repo` scope is broad: it can grant access to all private repositories available to the account, not only the repository selected in this extension. Review the authorization screen before approving it.

## Usage

1. Open the extension Settings page.
2. Choose **Connect GitHub**, visit the GitHub verification page, and enter the displayed device code.
3. Select a writable repository and branch.
4. On LeetCode, select Python/Python3 and submit a solution.
5. After LeetCode reports Accepted, open the extension popup.
6. Optionally add your own notes in the confirmation dialog, then choose **Push**. **Cancel** closes the dialog.
7. Check `problems/<slug>/solution.py` and `problems/<slug>/README.md` in the selected repository.

The README contains the problem title, LeetCode URL, language, upload date, difficulty when available, and the accepted submission's runtime, memory usage, and time/space complexity when LeetCode exposes those values. Runtime and memory are LeetCode submission performance data, not estimated Big-O complexity. Your optional notes appear in a **Notes** section; blank notes do not add the section. The current content script does not yet extract difficulty, so it is omitted in normal captures.

## Tests and development

```sh
npm test
npm run typecheck
npm run build
```

The Vitest suite exercises submission snapshot/result handling, duplicate events, queued submissions, SPA navigation, OAuth response handling, token-safe errors, storage persistence/cancellation, Contents API create/update SHAs, unmanaged-file protection, and recovery after partial sync failures.

For a manual end-to-end check, use a test repository and the locally built unpacked extension. Connect your own OAuth App, submit both accepted and rejected Python solutions, and confirm only the accepted submission is queued. Then confirm an upload and verify the resulting files in GitHub.

## Troubleshooting

### GitHub connection cannot start

- Verify `.env.local` contains the OAuth App Client ID and rebuild.
- Confirm Device Flow is enabled for the OAuth App.
- Reload the extension after rebuilding; then retry from Settings.

### No accepted submission appears

- Confirm the problem page is under `https://leetcode.com/problems/`.
- Select Python or Python3 and wait for judging to finish.
- Open the popup after the Accepted result. The extension does not open the popup or send a notification automatically.
- LeetCode may change its editor/result DOM; check the page console and report reproducible selector changes.

### "Extension context invalidated" after reloading GitPal

Reloading the extension invalidates its content scripts in tabs that were already open. Refresh the LeetCode tab to load the reloaded extension; restarting the computer is not necessary. If an upload dialog was open, submit again after refreshing.

### Repository is missing or upload is denied

- Refresh the repository list and ensure the account has push permission.
- For private repositories, reconnect using the private-repository option and review the `repo` scope.
- Reconnect if GitHub reports expired or revoked authorization.

### Sync reports a conflict or unmanaged file

The extension deliberately stops rather than overwrite unrecognized files. Review the README and solution in GitHub. If a prior Contents API update stopped partway through, retry only the same solution; a different or externally edited solution requires manual review.

### Rate limit or network error

Check connectivity and retry after GitHub's suggested delay. The extension does not retry writes automatically.

## Security

- No client secret is embedded or requested.
- Access tokens are stored in `chrome.storage.local`; temporary device codes use `chrome.storage.session`.
- Storage access is restricted away from content scripts. GitHub requests run in the background worker and tokens are not included in extension messages, UI, logs, or error text.
- Chrome extension storage is not encrypted by an OS-backed vault and trusted extension pages share the extension's storage capability. Protect your browser profile and only install code you trust.
- Disconnect removes the local token. To revoke the OAuth grant itself, remove the app under GitHub **Settings → Applications → Authorized OAuth Apps**.
- The private-repository `repo` scope is broad. Use public repositories if that access is not acceptable.
- Host access is limited to `github.com`, `api.github.com`, and the LeetCode problem-page content-script match.

## Known limitations

- LeetCode DOM selectors are not a stable public API and may need updates. Automated tests use simulated DOM, not LeetCode live end-to-end tests.
- No automatic popup/notification is shown; open the toolbar popup to review pending submissions.
- The content script captures at most five in-flight submit snapshots and expires unjudged snapshots after five minutes. The background keeps at most five accepted submissions pending user review.
- Difficulty is currently unavailable to the capture pipeline.
- GitHub Contents API updates individual files, not a single atomic multi-file commit. The sync stages a README marker to make same-content retries safe and blocks conflicting changes.
- Private repository support uses GitHub's broad classic OAuth `repo` scope.
- This project has no Chrome Web Store release.

## Future ideas

GitPal currently supports Python solutions. If I keep working on it, I'd like to add Java and C++ support too.

## Contributing

This is a personal side project, so there are no expectations to contribute—but ideas, issue reports, and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) for a few helpful notes. Please don't include access tokens, private source code, or other sensitive information in an issue.

## License

GitPal uses the permissive [MIT License](./LICENSE). It allows people to use, change, and share their own copies, while asking them to keep the copyright and license notice.

# GitHub OAuth and upload setup

## Configure the OAuth application

1. Create a GitHub **OAuth App** under your GitHub account or organization.
2. Set its homepage URL to `https://github.com`.
3. Enable **Device Flow** in the OAuth application's settings.
4. Copy the OAuth App's **Client ID** (not a client secret).
5. Copy `.env.example` to `.env.local` and set `VITE_GITHUB_CLIENT_ID`.
6. Rebuild and reload the unpacked extension.

The client ID is public in a browser extension; the client secret is never used and
must never be added to the extension. Device Flow is only available after it is
enabled for the OAuth App.

## Permissions

The extension first requests `public_repo`, which permits writing to public
repositories. To access private repositories, enable **Include private
repositories** in Settings and connect again; GitHub's classic OAuth `repo` scope
is required and grants broad access to private repositories, not just the selected
repository. Review that tradeoff before authorizing. The extension filters the
repository picker to repositories where GitHub reports push access.

The GitHub API token is stored in `chrome.storage.local`; pending device codes
are kept in `chrome.storage.session`. Storage access is restricted away from
content scripts, API calls run in the background service worker, and the token is
never sent to the popup, settings page, or content script. Chrome extension
storage is not an OS-backed secret vault, so users who need stronger at-rest
protection should disconnect after use and secure their browser profile.
Disconnect removes the locally stored token; to revoke the OAuth grant itself,
remove the extension from GitHub's **Settings → Applications → Authorized OAuth
Apps**.

## Upload behavior

The Contents API first reads `problems/<slug>/solution.py` and its README. If a
solution exists, it is updated using the SHA returned by GitHub. An existing file
is only considered extension-managed if its sibling README starts with the
`Managed by LeetCode GitHub Sync` marker; otherwise the operation stops rather
than overwriting unrelated content. The README is updated with its own SHA.

GitHub's Contents API updates one file per request, so the solution and README
cannot be committed atomically using this implementation. Before changing the
solution, the service writes the intended hash and the current base hash to its
managed README. A retry of that same solution can resume, but if the file no
longer matches either expected hash, the sync stops rather than overwriting it.
A different solution is blocked until the incomplete sync is resolved.

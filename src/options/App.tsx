import { useEffect, useState } from "react";
import { EXTENSION_NAME } from "@/shared/constants";
import { DEFAULT_SETTINGS } from "@/shared/mockData";
import type { GitHubRepository } from "@/shared/githubTypes";
import { sendGitHubMessage, type PublicDeviceAuthorization } from "@/shared/githubMessages";
import type { ExtensionSettings } from "@/shared/uiTypes";

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [repositories, setRepositories] = useState<GitHubRepository[]>([]);
  const [username, setUsername] = useState<string | null>(null);
  const [authorization, setAuthorization] = useState<PublicDeviceAuthorization | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void sendGitHubMessage({ type: "github:state" }).then((response) => {
      if (!active) return;
      if (!response.ok) {
        setError(response.error.message);
        return;
      }
      if (response.data.status !== "state") return;
      setSettings(response.data.settings);
      setRepositories(response.data.repositories);
      setUsername(response.data.username);
    }).catch(() => {
      if (active) setError("Could not load extension settings.");
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!authorization) return;
    let active = true;
    let delay = Math.max(authorization.interval, 5) * 1000;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const response = await sendGitHubMessage({ type: "github:auth:poll" });
        if (!active) return;
        if (!response.ok) {
          setError(response.error.message);
          setAuthorization(null);
          void sendGitHubMessage({ type: "github:auth:cancel" });
          return;
        }
        if (response.data.status === "connected") {
          setUsername(response.data.username);
          setRepositories(response.data.repositories);
          setAuthorization(null);
          return;
        }
        delay = (response.data.status === "slow_down" ? delay / 1000 + 5 : delay / 1000) * 1000;
        timer = window.setTimeout(() => void poll(), delay);
      } catch {
        if (!active) return;
        setError("Could not check GitHub authorization status.");
        setAuthorization(null);
        void sendGitHubMessage({ type: "github:auth:cancel" });
      }
    };

    timer = window.setTimeout(() => void poll(), delay);
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [authorization]);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await sendGitHubMessage({
        type: "github:auth:start",
        includePrivateRepositories: settings.includePrivateRepositories,
      });
      if (!response.ok) throw new Error(response.error.message);
      if (response.data.status !== "started") throw new Error("Could not start GitHub authorization.");
      setAuthorization(response.data.authorization);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start GitHub authorization.");
    } finally {
      setBusy(false);
    }
  };

  const cancelAuthorization = async () => {
    setAuthorization(null);
    const response = await sendGitHubMessage({ type: "github:auth:cancel" });
    if (!response.ok) setError(response.error.message);
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      const response = await sendGitHubMessage({ type: "github:disconnect" });
      if (!response.ok) throw new Error(response.error.message);
      setUsername(null);
      setRepositories([]);
      setSettings((current) => ({ ...current, repository: "", githubStatus: "disconnected" }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not disconnect GitHub.");
    } finally {
      setBusy(false);
    }
  };

  const refreshRepositories = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await sendGitHubMessage({ type: "github:repositories:refresh" });
      if (!response.ok) throw new Error(response.error.message);
      if (response.data.status === "repositories") setRepositories(response.data.repositories);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not refresh repositories.");
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async () => {
    setBusy(true);
    setError(null);
    try {
      const preferences = await sendGitHubMessage({
        type: "github:settings:save",
        includePrivateRepositories: settings.includePrivateRepositories,
      });
      if (!preferences.ok) throw new Error(preferences.error.message);

      if (username) {
        const selected = await sendGitHubMessage({
          type: "github:repository:select",
          repository: settings.repository,
          branch: settings.branch,
        });
        if (!selected.ok) throw new Error(selected.error.message);
        if (selected.data.status === "selected") setSettings(selected.data.settings);
      }
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save settings.");
    } finally {
      setBusy(false);
    }
  };

  const openVerificationPage = () => {
    if (authorization) void chrome.tabs.create({ url: authorization.verification_uri });
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-800">
      <div className="mx-auto max-w-xl px-6 py-10">
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">LeetCode GitHub Sync</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{EXTENSION_NAME} Settings</h1>
        </header>

        {error && (
          <div className="mb-5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {error}
          </div>
        )}

        <div className="space-y-5">
          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">GitHub connection</h2>
            <p className="mt-1 text-sm text-slate-500">
              {username
                ? `Connected as ${username}. Disconnect removes the saved token from this extension.`
                : "Authorize this extension using GitHub Device Flow."}
            </p>
            {authorization ? (
              <div className="mt-4 rounded-md border border-sky-200 bg-sky-50 p-4">
                <p className="text-sm font-medium text-sky-900">Enter this code on GitHub</p>
                <p className="my-2 font-mono text-2xl font-semibold tracking-widest text-sky-950">
                  {authorization.user_code}
                </p>
                <button
                  type="button"
                  onClick={openVerificationPage}
                  className="text-sm font-semibold text-sky-800 underline"
                >
                  Open GitHub verification page
                </button>
                <p className="mt-2 text-xs text-sky-800">Keep this page open while authorization completes.</p>
                <button type="button" onClick={() => void cancelAuthorization()} className="mt-3 text-xs font-medium text-slate-600 underline">
                  Cancel authorization
                </button>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between rounded-md border border-slate-200 px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className={`size-2 rounded-full ${username ? "bg-emerald-500" : "bg-slate-300"}`} />
                  <span className="text-sm">{username ? "Connected" : "Not connected"}</span>
                </div>
                {username ? (
                  <button
                    type="button"
                    onClick={() => void disconnect()}
                    disabled={busy}
                    className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void connect()}
                    disabled={busy}
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {busy ? "Starting..." : "Connect GitHub"}
                  </button>
                )}
              </div>
            )}

            <label className="mt-4 flex items-start gap-3 text-xs leading-5 text-slate-600">
              <input
                type="checkbox"
                checked={settings.includePrivateRepositories}
                onChange={(event) => setSettings({ ...settings, includePrivateRepositories: event.target.checked })}
                className="mt-1"
              />
              Include private repositories. GitHub's `repo` OAuth scope grants broad access to private repositories.
            </label>
            <p className="mt-2 text-xs text-slate-500">
              Public repositories use `public_repo`. Disconnect and reconnect after changing this permission.
            </p>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Repository</h2>
                <p className="mt-1 text-xs text-slate-500">Choose a repository where your account can push.</p>
              </div>
              {username && (
                <button type="button" onClick={() => void refreshRepositories()} disabled={busy} className="text-xs font-semibold text-slate-600 underline disabled:opacity-50">
                  Refresh
                </button>
              )}
            </div>
            <div className="mt-4 grid gap-4">
              <label className="grid gap-1.5 text-xs font-medium text-slate-600">
                Repository
                <select
                  value={settings.repository}
                  disabled={!username || !repositories.length}
                  onChange={(event) => setSettings({ ...settings, repository: event.target.value })}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 disabled:bg-slate-100"
                >
                  <option value="">Select a repository</option>
                  {repositories.map((repository) => (
                    <option key={repository.id} value={repository.full_name}>
                      {repository.full_name}{repository.private ? " (private)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-xs font-medium text-slate-600">
                Branch
                <input
                  value={settings.branch}
                  onChange={(event) => setSettings({ ...settings, branch: event.target.value })}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-slate-500"
                />
              </label>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3">
            {saved && <span className="text-xs font-medium text-emerald-700" role="status">Saved</span>}
            <button
              type="button"
              onClick={() => void saveSettings()}
              disabled={busy}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Save settings
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

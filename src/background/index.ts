// Background service worker entry point.
// MV3 workers are ephemeral: register listeners synchronously at top level and
// never keep state in module-level variables (use chrome.storage instead).
import { EXTENSION_NAME } from "@/shared/constants";
import { registerGitHubMessageHandler } from "./github/messageHandler";

void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {
  console.error(`[${EXTENSION_NAME}] Could not restrict local storage access.`);
});
void chrome.storage.session.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch(() => {
  console.error(`[${EXTENSION_NAME}] Could not restrict session storage access.`);
});
registerGitHubMessageHandler();

chrome.runtime.onInstalled.addListener((details) => {
  console.info(`[${EXTENSION_NAME}] installed (${details.reason})`);
});

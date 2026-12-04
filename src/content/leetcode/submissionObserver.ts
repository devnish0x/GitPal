import { captureSubmission } from "./editor";
import { LEETCODE_SELECTORS } from "./selectors";
import type { SubmissionSnapshot, SubmissionStatus } from "./types";

const MAX_PENDING_SUBMISSIONS = 5;
const PENDING_SUBMISSION_TTL_MS = 5 * 60 * 1000;

export interface SubmissionObserverOptions {
  document: Document;
  location: Location;
  onAccepted: (submission: SubmissionSnapshot) => void;
  onIgnored?: (status: SubmissionStatus) => void;
}

export class SubmissionObserver {
  private readonly pending: Array<{
    snapshot: SubmissionSnapshot;
    baselineResult: string;
    resultChanged: boolean;
  }> = [];
  private readonly document: Document;
  private readonly location: Location;
  private readonly onAccepted: (submission: SubmissionSnapshot) => void;
  private readonly onIgnored: ((status: SubmissionStatus) => void) | undefined;
  private readonly mutationObserver: MutationObserver;
  private readonly submitListener: (event: Event) => void;
  private readonly popStateListener: () => void;
  private cleanUrl = "";
  private stopped = false;
  private originalPushState: History["pushState"] | null = null;
  private originalReplaceState: History["replaceState"] | null = null;

  constructor(options: SubmissionObserverOptions) {
    this.document = options.document;
    this.location = options.location;
    this.onAccepted = options.onAccepted;
    this.onIgnored = options.onIgnored;
    this.cleanUrl = this.location.href;

    this.submitListener = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!matchesAnySubmitButton(target, this.document)) return;

      this.pruneExpiredSubmissions();
      const snapshot = captureSubmission(this.document, this.location);
      if (snapshot && this.pending.length < MAX_PENDING_SUBMISSIONS) {
        this.pending.push({
          snapshot,
          baselineResult: readResultFingerprint(this.document),
          resultChanged: false,
        });
      }
    };

    this.popStateListener = () => this.handleNavigation();

    this.mutationObserver = new MutationObserver((mutations) => {
      this.handleNavigation();
      this.pruneExpiredSubmissions();
      for (const mutation of mutations) {
        if (mutation.type !== "childList" && mutation.type !== "characterData") continue;
        const pending = this.pending[0];
        if (!pending) continue;
        const fingerprint = readResultFingerprint(this.document);
        if (fingerprint !== pending.baselineResult) pending.resultChanged = true;
        if (!pending.resultChanged) continue;

        const status = parseSubmissionStatus(fingerprint);
        if (status === "Unknown") continue;

        this.pending.shift();
        const next = this.pending[0];
        if (next) {
          next.baselineResult = fingerprint;
          next.resultChanged = false;
        }
        if (status === "Accepted") {
          this.onAccepted(pending.snapshot);
        } else {
          this.onIgnored?.(status);
        }
        break;
      }
    });
  }

  start(): void {
    if (this.stopped) return;
    this.document.addEventListener("click", this.submitListener, true);
    this.document.defaultView?.addEventListener("popstate", this.popStateListener);
    this.installHistoryHooks();
    this.mutationObserver.observe(this.document.documentElement, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  stop(): void {
    this.stopped = true;
    this.pending.length = 0;
    this.document.removeEventListener("click", this.submitListener, true);
    this.document.defaultView?.removeEventListener("popstate", this.popStateListener);
    this.restoreHistoryHooks();
    this.mutationObserver.disconnect();
  }

  private handleNavigation(): void {
    if (this.location.href === this.cleanUrl) return;
    this.cleanUrl = this.location.href;
    this.pending.length = 0;
  }

  private pruneExpiredSubmissions(): void {
    const cutoff = Date.now() - PENDING_SUBMISSION_TTL_MS;
    while (this.pending[0] && this.pending[0].snapshot.submittedAt < cutoff) {
      this.pending.shift();
    }
  }

  private installHistoryHooks(): void {
    const view = this.document.defaultView;
    if (!view) return;
    this.originalPushState = view.history.pushState.bind(view.history);
    this.originalReplaceState = view.history.replaceState.bind(view.history);

    view.history.pushState = ((...args: Parameters<History["pushState"]>) => {
      const result = this.originalPushState?.(...args);
      this.handleNavigation();
      return result;
    }) as History["pushState"];

    view.history.replaceState = ((...args: Parameters<History["replaceState"]>) => {
      const result = this.originalReplaceState?.(...args);
      this.handleNavigation();
      return result;
    }) as History["replaceState"];
  }

  private restoreHistoryHooks(): void {
    const view = this.document.defaultView;
    if (!view) return;
    if (this.originalPushState) view.history.pushState = this.originalPushState;
    if (this.originalReplaceState) view.history.replaceState = this.originalReplaceState;
  }
}

export function matchesAnySubmitButton(target: Element, document: Document): boolean {
  for (const selector of LEETCODE_SELECTORS.submit) {
    const submitButton = target.closest(selector);
    if (submitButton && document.documentElement.contains(submitButton)) return true;
  }

  const text = target.closest("button")?.textContent?.replace(/\s+/g, " ").trim().toLowerCase();
  return text === "submit";
}

export function parseSubmissionStatus(text: string): SubmissionStatus {
  const normalized = text.replace(/\s+/g, " ").trim().toLowerCase();
  if (normalized === "accepted" || normalized.startsWith("accepted ")) return "Accepted";
  if (normalized === "wrong answer" || normalized.startsWith("wrong answer")) return "Wrong Answer";
  if (normalized.includes("time limit exceeded")) return "Time Limit Exceeded";
  if (normalized.includes("runtime error")) return "Runtime Error";
  if (normalized.includes("compile error")) return "Compile Error";
  if (normalized.includes("memory limit exceeded")) return "Memory Limit Exceeded";
  if (normalized.includes("output limit exceeded")) return "Output Limit Exceeded";
  return "Unknown";
}

export function findSubmissionStatus(document: Document): SubmissionStatus {
  return parseSubmissionStatus(readResultFingerprint(document));
}

function readResultFingerprint(document: Document): string {
  for (const selector of LEETCODE_SELECTORS.result) {
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      const text = element.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (text) return text;
    }
  }

  const candidates = Array.from(document.querySelectorAll<HTMLElement>(
    '[data-e2e-locator], [class*="status"], [class*="result"], [role="status"]',
  ));
  for (const element of candidates) {
    const text = element.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (parseSubmissionStatus(text) !== "Unknown") return text;
  }
  return "";
}

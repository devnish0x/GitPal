// Detects LeetCode submissions, captures their source at click time, and reports judge results.
import {
  captureSubmission,
  extractLanguage,
  extractSourceCode,
  extractSubmissionPerformance,
  getProblemMetadata,
  normalizeSlug,
  startMonacoCodeListener,
  stopMonacoCodeListener,
} from "./editor";
import { LEETCODE_SELECTORS } from "./selectors";
import type { SubmissionSnapshot, SubmissionStatus } from "./types";

const MAX_PENDING_SUBMISSIONS = 5;
const PENDING_SUBMISSION_TTL_MS = 5 * 60 * 1000;

export interface SubmissionObserverOptions {
  document: Document;
  location: Location;
  onAccepted: (submission: SubmissionSnapshot) => void;
  onAcceptedUpdate?: (submission: SubmissionSnapshot) => void;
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
  private readonly onAcceptedUpdate: ((submission: SubmissionSnapshot) => void) | undefined;
  private readonly onIgnored: ((status: SubmissionStatus) => void) | undefined;
  private readonly mutationObserver: MutationObserver;
  private readonly submitListener: (event: Event) => void;
  private readonly keydownListener: (event: KeyboardEvent) => void;
  private readonly popStateListener: () => void;
  private cleanSlug: string | null = null;
  private lastKeyboardSubmitAt = 0;
  private started = false;
  private stopped = false;
  private readonly performanceTimers = new Set<number>();
  private originalPushState: History["pushState"] | null = null;
  private originalReplaceState: History["replaceState"] | null = null;

  constructor(options: SubmissionObserverOptions) {
    this.document = options.document;
    this.location = options.location;
    this.onAccepted = options.onAccepted;
    this.onAcceptedUpdate = options.onAcceptedUpdate;
    this.onIgnored = options.onIgnored;
    this.cleanSlug = normalizeSlug(this.location.pathname);

    this.submitListener = (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!matchesAnySubmitButton(target, this.document)) return;
      console.log("[LC→GH] submit click detected");
      this.beginPending();
    };

    this.keydownListener = (event) => {
      if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey)) return;

      const now = Date.now();
      if (now - this.lastKeyboardSubmitAt < 1000) return;
      this.lastKeyboardSubmitAt = now;
      this.beginPending();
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

        console.log("[LC→GH] status:", status);
        this.pending.shift();
        const next = this.pending[0];
        if (next) {
          next.baselineResult = fingerprint;
          next.resultChanged = false;
        }
        if (status === "Accepted") {
          const performance = extractSubmissionPerformance(this.document);
          const acceptedSubmission: SubmissionSnapshot = {
            ...pending.snapshot,
            ...(performance.runtime ? { runtime: performance.runtime } : {}),
            ...(performance.memory ? { memory: performance.memory } : {}),
            ...(performance.timeComplexity ? { timeComplexity: performance.timeComplexity } : {}),
            ...(performance.spaceComplexity ? { spaceComplexity: performance.spaceComplexity } : {}),
          };
          this.onAccepted(acceptedSubmission);
          this.pollSubmissionPerformance(acceptedSubmission);
        } else {
          this.onIgnored?.(status);
        }
        break;
      }
    });
  }

  start(): void {
    if (this.stopped || this.started) return;
    this.started = true;
    const view = this.document.defaultView;
    if (view) startMonacoCodeListener(view);
    this.document.addEventListener("click", this.submitListener, true);
    this.document.addEventListener("keydown", this.keydownListener, true);
    view?.addEventListener("popstate", this.popStateListener);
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
    this.clearPerformanceTimers();
    stopMonacoCodeListener();
    this.document.removeEventListener("click", this.submitListener, true);
    this.document.removeEventListener("keydown", this.keydownListener, true);
    this.document.defaultView?.removeEventListener("popstate", this.popStateListener);
    this.restoreHistoryHooks();
    this.mutationObserver.disconnect();
  }

  private clearPerformanceTimers(): void {
    const view = this.document.defaultView;
    for (const timer of this.performanceTimers) view?.clearTimeout(timer);
    this.performanceTimers.clear();
  }

  private pollSubmissionPerformance(submission: SubmissionSnapshot): void {
    if (!this.onAcceptedUpdate) return;
    const delays = [250, 750, 1500, 3000, 5000];
    let lastRuntime = submission.runtime;
    let lastMemory = submission.memory;
    let lastTimeComplexity = submission.timeComplexity;
    let lastSpaceComplexity = submission.spaceComplexity;

    for (const delay of delays) {
      const view = this.document.defaultView;
      if (!view) return;
      const timer = view.setTimeout(() => {
        this.performanceTimers.delete(timer);
        if (this.stopped) return;
        const performance = extractSubmissionPerformance(this.document);
        const nextRuntime = performance.runtime ?? lastRuntime;
        const nextMemory = performance.memory ?? lastMemory;
        const nextTimeComplexity = performance.timeComplexity ?? lastTimeComplexity;
        const nextSpaceComplexity = performance.spaceComplexity ?? lastSpaceComplexity;
        if (
          nextRuntime === lastRuntime
          && nextMemory === lastMemory
          && nextTimeComplexity === lastTimeComplexity
          && nextSpaceComplexity === lastSpaceComplexity
        ) return;
        lastRuntime = nextRuntime;
        lastMemory = nextMemory;
        lastTimeComplexity = nextTimeComplexity;
        lastSpaceComplexity = nextSpaceComplexity;
        this.onAcceptedUpdate?.({
          ...submission,
          ...(nextRuntime ? { runtime: nextRuntime } : {}),
          ...(nextMemory ? { memory: nextMemory } : {}),
          ...(nextTimeComplexity ? { timeComplexity: nextTimeComplexity } : {}),
          ...(nextSpaceComplexity ? { spaceComplexity: nextSpaceComplexity } : {}),
        });
      }, delay);
      this.performanceTimers.add(timer);
    }
  }

  private beginPending(): void {
    this.pruneExpiredSubmissions();
    const snapshot = captureSubmission(this.document, this.location);
    if (!snapshot) {
      console.warn("[LC→GH] capture failed", {
        problem: getProblemMetadata(this.document, this.location),
        language: extractLanguage(this.document),
        codeLength: extractSourceCode(this.document)?.length ?? 0,
      });
      return;
    }
    if (this.pending.length < MAX_PENDING_SUBMISSIONS) {
      console.log("[LC→GH] submission captured", snapshot.problem.slug);
      this.pending.push({
        snapshot,
        baselineResult: readResultFingerprint(this.document),
        resultChanged: false,
      });
    }
  }

  private handleNavigation(): void {
    const slug = normalizeSlug(this.location.pathname);
    if (slug === this.cleanSlug) return;
    this.cleanSlug = slug;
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
    this.originalPushState = view.history.pushState;
    this.originalReplaceState = view.history.replaceState;
    const originalPushState = this.originalPushState;
    const originalReplaceState = this.originalReplaceState;

    view.history.pushState = ((...args: Parameters<History["pushState"]>) => {
      const result = originalPushState.apply(view.history, args);
      this.handleNavigation();
      return result;
    }) as History["pushState"];

    view.history.replaceState = ((...args: Parameters<History["replaceState"]>) => {
      const result = originalReplaceState.apply(view.history, args);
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
    '[data-e2e-locator*="submission"], [data-e2e-locator*="result"], [class*="status"], [class*="result"], [role="status"]',
  ));
  for (const element of candidates) {
    const text = element.textContent?.replace(/\s+/g, " ").trim() ?? "";
    if (parseSubmissionStatus(text) !== "Unknown") return text;
  }
  return "";
}

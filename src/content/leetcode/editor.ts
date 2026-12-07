// Extracts problem details, the selected Python language, and editor source for a submission.
import { LEETCODE_SELECTORS } from "./selectors";
import type { ProblemMetadata, SubmissionSnapshot, SupportedLanguage } from "./types";

let latestMonacoCode: string | null = null;
let monacoMessageWindow: Window | null = null;
let monacoMessageListener: ((event: MessageEvent) => void) | null = null;

export function startMonacoCodeListener(view: Window): void {
  if (monacoMessageListener) return;

  monacoMessageWindow = view;
  monacoMessageListener = (event) => {
    const data: unknown = event.data;
    if (event.source !== view || typeof data !== "object" || data === null) return;
    if (!("type" in data) || data.type !== "LC_GH_CODE") return;
    if (!("code" in data) || typeof data.code !== "string") return;
    latestMonacoCode = data.code;
  };
  view.addEventListener("message", monacoMessageListener);
  view.postMessage({ type: "LC_GH_CODE_REQUEST" }, "*");
}

export function stopMonacoCodeListener(): void {
  if (monacoMessageWindow && monacoMessageListener) {
    monacoMessageWindow.removeEventListener("message", monacoMessageListener);
  }
  monacoMessageWindow = null;
  monacoMessageListener = null;
  latestMonacoCode = null;
}

export function normalizeSlug(pathname: string): string | null {
  const match = /^\/problems\/([^/]+)(?:\/|$)/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function getProblemMetadata(
  document: Document,
  location: Pick<Location, "pathname" | "href">,
): ProblemMetadata | null {
  const slug = normalizeSlug(location.pathname);
  if (!slug) return null;

  let title = "";
  for (const selector of LEETCODE_SELECTORS.title) {
    const element = document.querySelector(selector);
    title = element?.textContent?.trim() ?? "";
    if (title) break;
  }

  return {
    title: title || slug,
    slug,
    url: new URL(`/problems/${encodeURIComponent(slug)}/`, location.href).href,
  };
}

export function extractLanguage(document: Document): SupportedLanguage | null {
  for (const selector of LEETCODE_SELECTORS.language) {
    const element = document.querySelector(selector);
    if (!element) continue;

    const candidates = [
      element.textContent,
      element.getAttribute("data-mode-id"),
      element.getAttribute("aria-label"),
      element.getAttribute("title"),
    ];

    for (const candidate of candidates) {
      const normalized = candidate?.replace(/\s+/g, "").toLowerCase() ?? "";
      if (normalized.includes("python3")) return "Python3";
      if (normalized === "python" || normalized.includes("python")) return "Python";
    }
  }

  for (const button of document.querySelectorAll("button")) {
    const normalized = button.textContent?.replace(/\s+/g, "").trim().toLowerCase();
    if (normalized === "python3") return "Python3";
    if (normalized === "python") return "Python";
  }

  console.warn("[LC→GH] Python language not found; first buttons:", Array.from(
    document.querySelectorAll("button"),
  ).slice(0, 5).map((button) => button.textContent?.replace(/\s+/g, " ").trim() ?? ""));
  return null;
}

export function extractSourceCode(document: Document): string | null {
  if (latestMonacoCode !== null) return latestMonacoCode;

  for (const selector of LEETCODE_SELECTORS.editor) {
    const element = document.querySelector(selector);
    if (!element) continue;

    if (element instanceof HTMLTextAreaElement) {
      if (element.value.length > 0) return element.value;
    } else if (element instanceof HTMLInputElement) {
      if (element.value.length > 0) return element.value;
    } else if (element instanceof HTMLElement && element.isContentEditable) {
      if (element.textContent?.trim()) return element.textContent;
    }
  }

  // The rendered view is a fallback only: select the largest code line collection.
  const viewLines = Array.from(document.querySelectorAll<HTMLElement>(".view-lines"));
  const rendered = viewLines
    .map((container) => Array.from(container.querySelectorAll<HTMLElement>(".view-line"))
      .map((line) => line.textContent ?? "")
      .join("\n"))
    .filter((text) => text.length > 0)
    .sort((a, b) => b.length - a.length)[0];

  return rendered?.trim() ? rendered : null;
}

export function extractSubmissionPerformance(document: Document): {
  runtime?: string;
  memory?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
} {
  const parts = Array.from(document.querySelectorAll<HTMLElement>(
    '[data-e2e-locator*="submission"], [data-e2e-locator*="result"], [class*="result"], [role="status"]',
  ))
    .map((element) => element.textContent?.replace(/\s+/g, " ").trim() ?? "")
    .filter(Boolean);
  const bodyText = document.body?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const text = [parts.join("\n"), bodyText].filter(Boolean).join("\n");

  const runtimeMatch = /\bRuntime\b[\s:*_-]*([0-9]+(?:\.[0-9]+)?\s*(?:ms|s)\b)/i.exec(text);
  const memoryMatch = /\bMemory\b[\s:*_-]*([0-9]+(?:\.[0-9]+)?\s*(?:MB|KB|GB)\b)/i.exec(text);
  const timeComplexityMatch = /\bTime\s+Complexity\b\s*[:：]?\s*(O\s*\([^)]{1,100}\))/i.exec(text);
  const spaceComplexityMatch = /\bSpace\s+Complexity\b\s*[:：]?\s*(O\s*\([^)]{1,100}\))/i.exec(text);
  const runtime = runtimeMatch?.[1]?.replace(/\s+/g, "");
  const memory = memoryMatch?.[1]?.replace(/\s+/g, "");
  const timeComplexity = timeComplexityMatch?.[1]?.replace(/\s+/g, " ").replace(/^O\s+\(/i, "O(").trim();
  const spaceComplexity = spaceComplexityMatch?.[1]?.replace(/\s+/g, " ").replace(/^O\s+\(/i, "O(").trim();

  return {
    ...(runtime ? { runtime } : {}),
    ...(memory ? { memory } : {}),
    ...(timeComplexity ? { timeComplexity } : {}),
    ...(spaceComplexity ? { spaceComplexity } : {}),
  };
}

export function captureSubmission(
  document: Document,
  location: Pick<Location, "pathname" | "href">,
  now = Date.now(),
): SubmissionSnapshot | null {
  const problem = getProblemMetadata(document, location);
  const language = extractLanguage(document);
  const sourceCode = extractSourceCode(document);

  if (!problem || !language || !sourceCode) return null;

  return {
    problem,
    language,
    sourceCode,
    submittedAt: now,
    submissionId: `${problem.slug}:${now}:${cryptoRandomId()}`,
  };
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

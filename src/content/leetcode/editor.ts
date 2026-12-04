import { LEETCODE_SELECTORS } from "./selectors";
import type { ProblemMetadata, SubmissionSnapshot, SupportedLanguage } from "./types";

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
    url: location.href,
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
  return null;
}

export function extractSourceCode(document: Document): string | null {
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

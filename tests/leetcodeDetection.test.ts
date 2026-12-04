import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureSubmission,
  extractLanguage,
  extractSourceCode,
  getProblemMetadata,
  normalizeSlug,
} from "@/content/leetcode/editor";
import {
  findSubmissionStatus,
  parseSubmissionStatus,
  SubmissionObserver,
} from "@/content/leetcode/submissionObserver";

function createLeetCodeDom(html = "") {
  const dom = new JSDOM(`<!doctype html><html><body>
    <h1 data-testid="title">Two Sum</h1>
    <button data-cy="lang-select">Python3</button>
    <textarea class="inputarea">class Solution:
    def twoSum(self, nums, target):
        return []</textarea>
    <button data-e2e-locator="console-submit-button">Submit</button>
    ${html}
  </body></html>`, { url: "https://leetcode.com/problems/two-sum/" });

  const { window } = dom;
  vi.stubGlobal("MutationObserver", window.MutationObserver);
  vi.stubGlobal("Element", window.Element);
  vi.stubGlobal("HTMLElement", window.HTMLElement);
  vi.stubGlobal("HTMLTextAreaElement", window.HTMLTextAreaElement);
  vi.stubGlobal("HTMLInputElement", window.HTMLInputElement);
  vi.stubGlobal("crypto", window.crypto);
  return dom;
}

async function flushMutations() {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

describe("LeetCode submission detection", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("normalizes problem slugs and captures an accepted submission snapshot", () => {
    const dom = createLeetCodeDom();
    const location = dom.window.location as unknown as Location;
    const snapshot = captureSubmission(dom.window.document, location, 1234);

    expect(normalizeSlug("/problems/two-sum/submissions/")).toBe("two-sum");
    expect(getProblemMetadata(dom.window.document, location)?.title).toBe("Two Sum");
    expect(extractLanguage(dom.window.document)).toBe("Python3");
    expect(extractSourceCode(dom.window.document)).toContain("def twoSum");
    expect(snapshot?.problem.slug).toBe("two-sum");
    expect(snapshot?.problem.url).toBe("https://leetcode.com/problems/two-sum/");
  });

  it("ignores wrong answers and other unsuccessful statuses", () => {
    expect(parseSubmissionStatus("Wrong Answer")).toBe("Wrong Answer");
    expect(parseSubmissionStatus("Time Limit Exceeded")).toBe("Time Limit Exceeded");
    expect(parseSubmissionStatus("Runtime Error")).toBe("Runtime Error");
    expect(parseSubmissionStatus("not a judge status")).toBe("Unknown");
  });

  it("supports multiple submissions and snapshots editor changes at submit time", async () => {
    const dom = createLeetCodeDom('<div data-e2e-locator="submission-result"></div>');
    const result = dom.window.document.querySelector('[data-e2e-locator="submission-result"]')!;
    const textarea = dom.window.document.querySelector("textarea") as HTMLTextAreaElement;
    const submit = dom.window.document.querySelector('[data-e2e-locator="console-submit-button"]')!;
    const accepted: string[] = [];
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: (submission) => accepted.push(submission.sourceCode),
    });

    observer.start();
    textarea.value = "first solution";
    submit.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    textarea.value = "edited after submit";
    result.textContent = "Accepted";
    await flushMutations();

    textarea.value = "second solution";
    submit.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    result.textContent = "Judging";
    await flushMutations();
    result.textContent = "Wrong Answer";
    await flushMutations();

    textarea.value = "third solution";
    submit.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    result.textContent = "Judging";
    await flushMutations();
    result.textContent = "Accepted";
    await flushMutations();

    expect(accepted).toEqual(["first solution", "third solution"]);
    observer.stop();
  });

  it("pairs overlapping judging results with queued snapshots in submission order", async () => {
    const dom = createLeetCodeDom('<div data-e2e-locator="submission-result"></div>');
    const result = dom.window.document.querySelector('[data-e2e-locator="submission-result"]')!;
    const textarea = dom.window.document.querySelector("textarea") as HTMLTextAreaElement;
    const submit = dom.window.document.querySelector('[data-e2e-locator="console-submit-button"]')!;
    const accepted: string[] = [];
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: (submission) => accepted.push(submission.sourceCode),
    });

    observer.start();
    textarea.value = "first queued solution";
    submit.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    textarea.value = "second queued solution";
    submit.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

    result.textContent = "Judging";
    await flushMutations();
    result.textContent = "Accepted";
    await flushMutations();
    result.textContent = "Judging";
    await flushMutations();
    result.textContent = "Accepted";
    await flushMutations();

    expect(accepted).toEqual(["first queued solution", "second queued solution"]);
    observer.stop();
  });

  it("rejects unsupported languages and missing editor snapshots", () => {
    const dom = createLeetCodeDom();
    const language = dom.window.document.querySelector('[data-cy="lang-select"]')!;
    const textarea = dom.window.document.querySelector("textarea")!;
    language.textContent = "JavaScript";
    textarea.remove();

    expect(extractLanguage(dom.window.document)).toBeNull();
    expect(extractSourceCode(dom.window.document)).toBeNull();
    expect(captureSubmission(
      dom.window.document,
      dom.window.location as unknown as Location,
    )).toBeNull();
  });

  it("clears pending work on SPA navigation", () => {
    const dom = createLeetCodeDom();
    const location = dom.window.location as unknown as Location;
    const accepted = vi.fn();
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location,
      onAccepted: accepted,
    });

    observer.start();
    dom.window.document.querySelector('[data-e2e-locator="console-submit-button"]')!
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    dom.window.history.pushState({}, "", "/problems/add-two-numbers/");
    dom.window.document.querySelector("body")!.setAttribute("data-spa-change", "1");

    expect(accepted).not.toHaveBeenCalled();
    observer.stop();
  });

  it("handles duplicate accepted result events only once", async () => {
    const dom = createLeetCodeDom('<div data-e2e-locator="submission-result"></div>');
    const accepted = vi.fn();
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: accepted,
    });

    observer.start();
    dom.window.document.querySelector('[data-e2e-locator="console-submit-button"]')!
      .dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    const result = dom.window.document.querySelector('[data-e2e-locator="submission-result"]')!;
    result.textContent = "Accepted";
    await flushMutations();
    result.textContent = "Accepted";
    await flushMutations();

    expect(accepted).toHaveBeenCalledTimes(1);
    observer.stop();
  });

  it("finds accepted and wrong-answer status text in result containers", () => {
    const dom = createLeetCodeDom('<div class="submission-result"><span>Accepted</span></div>');
    expect(findSubmissionStatus(dom.window.document)).toBe("Accepted");

    dom.window.document.querySelector(".submission-result")!.textContent = "Wrong Answer";
    expect(findSubmissionStatus(dom.window.document)).toBe("Wrong Answer");
  });
});

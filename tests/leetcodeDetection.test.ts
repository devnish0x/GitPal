import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureSubmission,
  extractLanguage,
  extractSourceCode,
  extractSubmissionPerformance,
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

  it("uses the canonical problem URL when captured from a section with query parameters", () => {
    const dom = new JSDOM(`<!doctype html><html><body>
      <h1 data-testid="title">Two Sum</h1>
      <button data-cy="lang-select">Python3</button>
      <textarea class="inputarea">class Solution: pass</textarea>
    </body></html>`, {
      url: "https://leetcode.com/problems/two-sum/description/?envType=study-plan&id=1",
    });

    expect(getProblemMetadata(dom.window.document, dom.window.location as unknown as Location)?.url)
      .toBe("https://leetcode.com/problems/two-sum/");
  });

  it("captures submissions with the current LeetCode language and title selectors", () => {
    const dom = createLeetCodeDom();
    dom.window.document.querySelector('[data-cy="lang-select"]')?.remove();
    const langButton = dom.window.document.createElement("button");
    langButton.setAttribute("data-e2e-locator", "lang-selector-button");
    langButton.textContent = "Python3";
    dom.window.document.body.append(langButton);
    dom.window.document.querySelector("h1")!.setAttribute("data-e2e-locator", "question-title");

    const snapshot = captureSubmission(
      dom.window.document,
      dom.window.location as unknown as Location,
      1234,
    );

    expect(extractLanguage(dom.window.document)).toBe("Python3");
    expect(snapshot?.problem.title).toBe("Two Sum");
    expect(snapshot?.sourceCode).toContain("def twoSum");
  });

  it("extracts runtime and memory shown by LeetCode", () => {
    const dom = createLeetCodeDom(`
      <div data-e2e-locator="submission-result">
        <span>Accepted</span>
        <span>Runtime: 45 ms</span>
        <span>Memory: 16.2 MB</span>
      </div>
    `);

    expect(extractSubmissionPerformance(dom.window.document)).toEqual({
      runtime: "45ms",
      memory: "16.2MB",
    });
  });

  it("extracts separated runtime and memory labels with fallback body text", () => {
    const dom = createLeetCodeDom(`
      <div data-e2e-locator="submission-result">
        Accepted
        <div>Runtime <strong>44 ms</strong></div>
        <div>Beats 91.2%</div>
        <div>Memory <strong>17.49 MB</strong></div>
      </div>
    `);

    expect(extractSubmissionPerformance(dom.window.document)).toEqual({
      runtime: "44ms",
      memory: "17.49MB",
    });
  });

  it("extracts time and space complexity labels from the submission result", () => {
    const dom = createLeetCodeDom(`
      <div data-e2e-locator="submission-result">
        <span>Accepted</span>
        <div>Time Complexity: <strong>O(n log n)</strong></div>
        <div>Space Complexity: <strong>O(1)</strong></div>
      </div>
    `);

    expect(extractSubmissionPerformance(dom.window.document)).toEqual({
      timeComplexity: "O(n log n)",
      spaceComplexity: "O(1)",
    });
  });

  it("updates an accepted submission when performance metrics arrive after the result", async () => {
    const dom = createLeetCodeDom('<div data-e2e-locator="submission-result"></div>');
    const submit = dom.window.document.querySelector('[data-e2e-locator="console-submit-button"]')!;
    const result = dom.window.document.querySelector('[data-e2e-locator="submission-result"]')!;
    const accepted = vi.fn();
    const updated = vi.fn();
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: accepted,
      onAcceptedUpdate: updated,
    });

    observer.start();
    submit.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    result.textContent = "Accepted";
    await flushMutations();

    result.textContent = "Accepted Runtime: 52 ms Memory: 18.4 MB";
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(accepted).toHaveBeenCalledTimes(1);
    expect(updated).toHaveBeenCalledWith(expect.objectContaining({
      runtime: "52ms",
      memory: "18.4MB",
    }));

    result.textContent = [
      "Accepted",
      "Runtime: 52 ms",
      "Memory: 18.4 MB",
      "Time Complexity: O(n)",
      "Space Complexity: O(1)",
    ].join(" ");
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(updated).toHaveBeenCalledWith(expect.objectContaining({
      timeComplexity: "O(n)",
      spaceComplexity: "O(1)",
    }));
    observer.stop();
  });

  it("falls back to an exact Python language button match", () => {
    const dom = createLeetCodeDom();
    dom.window.document.querySelector('[data-cy="lang-select"]')?.remove();
    const pythonButton = dom.window.document.createElement("button");
    pythonButton.textContent = " Python ";
    dom.window.document.body.append(pythonButton);

    expect(extractLanguage(dom.window.document)).toBe("Python");
  });

  it("uses Monaco bridge code and clears its listener and cached code on stop", () => {
    const dom = createLeetCodeDom();
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: vi.fn(),
    });

    observer.start();
    dom.window.dispatchEvent(new dom.window.MessageEvent("message", {
      data: { type: "LC_GH_CODE", code: "complete model source" },
      source: dom.window as unknown as MessageEventSource,
    }));

    expect(extractSourceCode(dom.window.document)).toBe("complete model source");
    observer.stop();
    expect(extractSourceCode(dom.window.document)).toContain("def twoSum");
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

  it("restores original history methods when stopped", () => {
    const dom = createLeetCodeDom();
    const history = dom.window.history;
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: vi.fn(),
    });

    observer.start();
    observer.stop();

    expect(history.pushState).toBe(originalPushState);
    expect(history.replaceState).toBe(originalReplaceState);
  });

  it("keeps a pending submission when the URL changes within the same problem", async () => {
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
    dom.window.history.pushState({}, "", "/problems/two-sum/submissions/12345/");

    const result = dom.window.document.querySelector('[data-e2e-locator="submission-result"]')!;
    result.textContent = "Accepted";
    await flushMutations();

    expect(accepted).toHaveBeenCalledTimes(1);
    observer.stop();
  });

  it("detects Ctrl+Enter and debounces repeated keyboard submissions", async () => {
    const dom = createLeetCodeDom('<div data-e2e-locator="submission-result"></div>');
    const accepted = vi.fn();
    const observer = new SubmissionObserver({
      document: dom.window.document,
      location: dom.window.location as unknown as Location,
      onAccepted: accepted,
    });

    observer.start();
    const submitEvent = () => dom.window.document.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }),
    );
    submitEvent();
    submitEvent();

    const result = dom.window.document.querySelector('[data-e2e-locator="submission-result"]')!;
    result.textContent = "Accepted";
    await flushMutations();
    result.textContent = "Judging";
    await flushMutations();
    result.textContent = "Accepted";
    await flushMutations();

    expect(accepted).toHaveBeenCalledTimes(1);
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

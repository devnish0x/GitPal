// Centralizes LeetCode DOM selectors used to find submission controls, results, and editor data.
export const LEETCODE_SELECTORS = {
  submit: [
    '[data-e2e-locator="console-submit-button"]',
    'button[data-tooltip="Submit"]',
    'button[data-cy="submit-code-btn"]',
  ],
  language: [
    '[data-e2e-locator="lang-selector-button"]',
    '[data-cy="lang-select"]',
    '[class*="language-select"]',
    '[class*="lang-select"]',
    '[data-mode-id]',
  ],
  title: [
    '[data-e2e-locator="question-title"]',
    '[data-cy="question-title"]',
    "h1[data-testid]",
    ".text-title-large",
    "h1",
  ],
  editor: [
    "textarea.inputarea",
    ".monaco-editor textarea",
    ".CodeMirror textarea",
    'textarea[aria-label*="editor" i]',
    '[role="textbox"][contenteditable="true"]',
  ],
  result: [
    '[data-e2e-locator="submission-result"]',
    '[data-cy="submission-result"]',
    '[class*="result-detail"]',
    '[class*="submission-result"]',
  ],
} as const;

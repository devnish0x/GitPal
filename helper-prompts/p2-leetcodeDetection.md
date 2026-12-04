Act as a senior browser automation and Chrome Extension engineer.

Implement the LeetCode submission detection module for LeetCode GitHub Sync.

### Objective

Detect when the user submits a Python solution on LeetCode and determine whether the submission was Accepted.

### Requirements

1. Detect the Submit action.
2. Capture a snapshot of the submitted Python source code.
3. Identify the problem title and slug.
4. Identify the problem URL.
5. Identify the programming language.
6. Detect the final Accepted result.
7. Ignore Wrong Answer, Time Limit Exceeded, Runtime Error and other unsuccessful results.
8. Avoid processing the same submission multiple times.
9. Handle asynchronous judging.
10. Handle LeetCode SPA navigation.
11. Handle editor content changes and submission timing correctly.

### Technical constraints

- Use TypeScript.
- Use Chrome Extension Manifest V3.
- Keep LeetCode-specific DOM selectors isolated.
- Do not rely on undocumented private APIs as the primary solution.
- Investigate how the current LeetCode editor exposes its source code.
- Do not assume Monaco is always available without verifying it.
- Do not read the editor after judging and assume that it is necessarily the submitted snapshot.
- Avoid unnecessary polling and memory leaks.
- Handle missing elements and unexpected DOM changes gracefully.

### Testing

Provide tests for:
- Accepted submission.
- Wrong Answer.
- Multiple submissions.
- Unsupported language.
- Missing editor.
- SPA navigation.
- Duplicate result events.

### Output

Generate the related content script, editor extraction, submission observer, types and tests together.

Explain how to test this against the actual LeetCode website.

Do not implement GitHub functionality yet.
Act as a senior QA engineer and TypeScript software architect.

Integrate all modules of LeetCode GitHub Sync.

### Objective

Ensure the entire extension works from LeetCode submission to GitHub upload.

### Test scenarios

1. Submit an accepted Python solution.
2. Submit a Wrong Answer.
3. Submit Java or another unsupported language.
4. Submit the same problem twice.
5. Cancel an upload.
6. Upload with GitHub disconnected.
7. Upload with an expired token.
8. Upload when the network fails.
9. Upload when GitHub API rate limits are reached.
10. Navigate between LeetCode problems.
11. Close and reopen the popup during a pending submission.
12. Trigger duplicate submission events.
13. Modify the editor after submitting but before judging completes.

### Tasks

- Audit module integration.
- Identify incorrect imports and message contracts.
- Check Chrome Manifest V3 compatibility.
- Check service worker lifecycle issues.
- Add missing tests.
- Check token handling and permissions.
- Check duplicate processing.
- Check error propagation.
- Verify production build.

Do not rewrite working code unnecessarily.

Provide a test report with passed tests, failed tests, known limitations and recommended fixes.
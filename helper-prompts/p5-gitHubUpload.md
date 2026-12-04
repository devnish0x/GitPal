Act as a senior GitHub API and TypeScript engineer.

Implement the GitHub synchronization engine for LeetCode GitHub Sync.

### Objective

Upload accepted Python solutions to the user's configured GitHub repository.

### Repository structure

problems/
  problem-slug/
    solution.py
    README.md

### Requirements

1. Create the problem folder when it does not exist.
2. Create solution.py with the captured Python code.
3. Generate README.md with verified metadata:
   - Problem title.
   - LeetCode URL.
   - Language.
   - Difficulty, if available.
   - Upload date.
4. If the problem already exists, update solution.py.
5. Retrieve the existing file SHA before updating.
6. Handle API conflicts.
7. Handle rate limits.
8. Handle network failures.
9. Handle insufficient permissions.
10. Return meaningful upload results to the UI.

### Technical requirements

- Use GitHub REST API.
- Use TypeScript.
- Keep GitHub API operations separate from UI.
- Validate all input.
- Do not log access tokens.
- Use atomic, understandable synchronization operations where possible.
- Prevent duplicate upload operations.

### Important

Do not silently overwrite an unrelated file.

Explain the GitHub Contents API create/update workflow and the role of the SHA.

Generate the GitHub client, repository service, synchronization service and related tests together.
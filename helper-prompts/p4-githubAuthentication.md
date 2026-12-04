Act as a senior security-focused TypeScript engineer.

Implement GitHub authentication for LeetCode GitHub Sync.

### Objective

Allow users to connect their own GitHub accounts and select one target repository.

### Requirements

1. Use GitHub OAuth Device Flow, provided it is supported by the configured OAuth application.
2. Explain the OAuth application setup required by users who clone this project.
3. Store authentication state securely using appropriate Chrome extension storage.
4. Never expose client secrets.
5. Never print access tokens to console logs.
6. Handle authorization cancellation.
7. Handle expired or revoked credentials.
8. Allow users to disconnect GitHub.
9. Retrieve the authenticated GitHub username.
10. Retrieve accessible repositories and allow selecting one.

### Security

- Apply least-privilege permissions.
- Explain public versus private repository permission requirements.
- Validate API responses.
- Avoid unnecessary host permissions.
- Ensure tokens are never included in UI logs or error messages.

### Output

Generate authentication services, GitHub types, storage integration and related tests.

Explain the complete authentication lifecycle and the security decisions.
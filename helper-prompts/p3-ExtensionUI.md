Act as a senior frontend engineer specializing in Chrome extensions.

Build the UI for LeetCode GitHub Sync using React, TypeScript and Tailwind CSS.

### Design direction

Create a clean, modern developer-tool interface.

Visual inspiration:
- GitHub Desktop
- Linear
- Raycast

Avoid excessive gradients, unnecessary animations and oversized components.

### Components

1. Extension popup.
2. Submission confirmation card.
3. Problem details.
4. Python language indicator.
5. Upload button.
6. Cancel button.
7. Upload progress indicator.
8. Success and failure states.
9. GitHub connection status.
10. Settings page.

### Confirmation card

Display:

- Problem title.
- Difficulty, when available.
- Programming language.
- Repository name.
- Upload confirmation.

### Behaviour

- Upload initiates the sync workflow.
- Cancel discards the upload request.
- Show loading during synchronization.
- Show meaningful errors.
- Never report success before GitHub confirms the operation.

### Technical requirements

- Use reusable React components.
- Use typed props.
- Keep UI separate from business logic.
- Use mock submission data initially.
- Ensure the popup works within Chrome's extension environment.

Generate all related components together and explain how they communicate.
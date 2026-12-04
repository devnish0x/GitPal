# Role: Senior Software Architect

I want to build a Chrome extension called **LeetCode GitHub Sync**.

Act as a senior software architect. Your job is to design this project before writing any code.

## Product description

The extension detects when I submit a Python solution on LeetCode.

When the submission receives an Accepted result, the extension asks:

"Upload this solution to GitHub?"

If I confirm, it uploads the Python solution to my configured GitHub repository.

## Requirements

1. Support Python submissions only.
2. Trigger only after an Accepted submission.
3. Extract the problem title, problem slug, language, source code and URL.
4. Ask for user confirmation before uploading.
5. Connect to GitHub using a secure authentication mechanism.
6. Use one configured GitHub repository.
7. Create a folder for each problem.
8. Update the existing solution when the same problem is submitted again.
9. Generate a small README containing verified problem metadata.
10. Handle API errors, network failures and duplicate submissions.
11. Never upload anything without explicit user consent.

## Technology stack

- TypeScript
- React
- Chrome Extension Manifest V3
- Vite
- Tailwind CSS
- GitHub REST API
- GitHub OAuth Device Flow
- chrome.storage.local
- Zod
- Vitest

No Python backend, no FastAPI and no database.

## Your tasks

1. Analyze the requirements.
2. Identify technical risks and limitations.
3. Design the complete architecture.
4. Explain how LeetCode submission detection should work.
5. Explain how source code extraction should work.
6. Design the communication between content scripts, popup and background service worker.
7. Design GitHub authentication and upload flows.
8. Define TypeScript interfaces and data contracts.
9. Design the error-handling strategy.
10. Create a complete project directory structure.
11. Create an implementation roadmap with dependencies between modules.

## Important constraints

- Do not generate implementation code yet.
- Do not assume LeetCode's undocumented APIs are stable.
- Never expose GitHub client secrets or access tokens.
- Consider Chrome Manifest V3 service worker lifecycle.
- Explain tradeoffs between different approaches.
- Identify assumptions that need testing against the current LeetCode website.

## Output

Produce a professional technical design document with architecture diagrams, module responsibilities, data flow, security considerations, risks and implementation order.

Be technically critical. Do not blindly agree with my design.
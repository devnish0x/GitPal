# Contributing

Thanks for taking an interest in GitPal! This is a personal side project, so contributions are completely optional. If you'd like to help, you're very welcome.

## Getting started

1. Follow the [README setup steps](./README.md#make-your-own-copy) to install dependencies and build your own copy.
2. Make a change that feels useful to you.
3. Run the checks that fit your change:

   ```sh
   npm test
   npm run typecheck
   npm run build
   ```

4. Open an issue or pull request and briefly explain what you changed.

Small fixes, suggestions, and reports about setup/build problems are all welcome. If you hit an error, include the steps and relevant output so it can be reproduced.

## A few safety notes

- Use your own GitHub OAuth App and credentials when testing.
- Never commit OAuth tokens, client secrets, private solution code, or personal account data.
- Remove credentials and private information from logs or screenshots before sharing them.
- GitPal isn't currently published on the Chrome Web Store; test your changes with a local unpacked build.

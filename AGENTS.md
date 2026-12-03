## Changing the local review tool

- Use `npm run dev:local` to iterate on the sample review. Run the relevant tests and commit the change before installing it.
- Run `npm run install:local` from the worktree you verified. It installs the CLI and browser together, refreshes the configured Agentplan skill, and checks the installed revision. Verify the changed behavior through the installed `diffroom`.
- Keep live reviews open while testing a new build. Use `DIFFROOM_BIN` to try a worktree executable for one review, and do not reload a review with an unsent draft.

# Diffroom

<img align="right" width="96" height="96" alt="Diffroom logo" src="src/ui/logo.svg">

Review code changes locally. Open a GitHub pull request or a local diff, read the full patch in **Changes**, and add line comments. Ask your agent to explain a change, or collect comments and submit them together.

<img src="docs/ui.jpg" alt="Diffroom review UI: design and UI">

<img src="docs/compromises.jpg" alt="Diffroom review UI: compromises">

## How to Use This Tool

1. Generate changes using Codex or Claude.
2. Run `/diffroom` or `$diffroom:diffroom` in the agent session _that wrote the code_.
3. The review opens automatically in your browser.
4. Review the agent’s decisions and doubts. Ask for changes.
5. Press `Finish review`. The agent will fix everything you found.
6. Run `/diffroom` again for a quick review round to check that everything was fixed.
7. Optionally, review the code for hidden side effects by asking the agent to explain any line.
8. Create a PR.

<img src="docs/tasks.jpg" alt="Diffroom review UI: comments and tasks">

## Usage

### Local installation

Use the local installer for OpenCode or terminal reviews. Install Node.js 22 or newer and sign in to the GitHub CLI (`gh auth login`). From a clean checkout:

```sh
npm run install:local
diffroom --version
diffroom pr https://github.com/OWNER/REPO/pull/123/changes
```

Add `~/.local/bin` to PATH if needed. `diffroom pr` works from any directory, saves review history locally, and starts in **Changes**. Add `--explain` or `--full-review` to request written explanations in **Review**.

To use `@diffroom <PR URL>` in OpenCode, add `.local/share/diffroom/current/opencode/skills` to `sources.skills.global` in `~/agentplan.jsonc` (adjust for `XDG_DATA_HOME`). The installer regenerates the configured Agentplan skills when `agentplan` is available. If another source provides `diffroom`, disable that source for this skill.

For development, use a worktree and run `npm run dev:local` to open the sample review through Vite. After verifying and committing an update, rerun `npm run install:local` from that worktree. The installed build is independent of the checkout. To try a worktree build for one review, set `DIFFROOM_BIN` to that worktree's `bin/diffroom`.

### Install

Claude:

```sh
/plugin marketplace add kaisermann/diffroom
/plugin install diffroom@diffroom
```

Codex:

```sh
codex plugin marketplace add kaisermann/diffroom --ref plugin
codex plugin add diffroom@diffroom
```

You can enable `Decisions` tab by enabling decisions collectings skill. Install it only locally and it will cost a small anount of context.

```sh
/plugin install diffroom-breadcrumbs@diffroom --scope local
```

<img src="docs/decisions.jpg" alt="Diffroom review UI: decisions">

### Dev Containers

Dev Containers in VS Code just work. Other IDEs may need:

```json
  "containerEnv": { "DIFFROOM_HOST": "0.0.0.0", "DIFFROOM_PORT": "3719" },
  "appPort": [3719]
```

### Update

Claude Code:

```
claude plugin marketplace update diffroom
claude plugin update diffroom@diffroom
```

Codex:

```
codex plugin marketplace upgrade diffroom
codex plugin add diffroom@diffroom
```

Then restart the session.

### Commands

In Codex, replace `/` with `$`.

Running `/diffroom` again on something that was reviewed before starts a new round: only the changes since the previous round, explained by the follow-up prompt.

- `/diffroom uncommitted changes`, `/diffroom this branch`, `/diffroom PR 12`, `/diffroom last 3 commits` (`[what]` below): review changes made by another session or agent.
- `/diffroom:customize` copies the built-in prompts into the project as `.mex/aspects.md` and `.mex/aspects-followup.md`, which then override them for every run in that project. Existing files are left alone.
- `/diffroom rerun [aspect]` regenerates all aspects (or one) for the same diff with the current `aspects.md`, without collecting the diff again.
- `/diffroom [what] full` reviews the whole change; `/diffroom [what] fresh` forgets the earlier rounds.
- `/diffroom [what] diff-only` skips the explanation, if you just want our diff tool.

## License

[MIT](LICENSE)

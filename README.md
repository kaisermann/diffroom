# Diffroom

<img align="right" width="72" height="72" alt="Diffroom logo" src="src/ui/logo.svg">

Diffroom opens a local Git diff or a GitHub pull request in your browser. Read the full patch in **Changes**, comment on a line or an entire file, and ask your coding agent to explain anything that needs context.

![A file diff with a line comment, an agent reply, and a requested change](docs/tasks.jpg)

## Contents

- [Install the CLI](#install-the-cli)
- [Open a review](#open-a-review)
- [Comment and finish](#comment-and-finish)
- [Review a follow-up](#review-a-follow-up)
- [Use Claude Code or Codex](#use-claude-code-or-codex)
- [Customize and develop](#customize-and-develop)

## Install the CLI

Install Node.js 22 or newer and Git. From a checkout of this repository:

```sh
npm run install:local
diffroom --version
```

The installer puts `diffroom` in `~/.local/bin`. Add that directory to your `PATH` if your shell cannot find it. For GitHub pull requests, also install the GitHub CLI and sign in with `gh auth login`.

## Open a review

Open a pull request from any directory. Diffroom fetches the PR's commits into a local Git cache without checking out the branch.

```sh
diffroom pr https://github.com/OWNER/REPO/pull/123
```

To review uncommitted changes, run this inside the repository:

```sh
diffroom start "Working tree" --target working-tree \
  --base HEAD --head WORKTREE --diff-only --serve
```

Use `--base MAIN --head HEAD` for the committed changes on your branch against `main` (or `master` if there is no `main`). Replace `--diff-only` with `--full-review` to open Changes and have your agent write explanations in **Review**. From the terminal, `--full-review` prints the work for the agent to do; it does not start an agent to write it.

In OpenCode, use `@diffroom` with a PR URL or say what local changes to review. If you use Agentplan, add `.local/share/diffroom/current/opencode/skills` to `sources.skills.global` in `~/agentplan.jsonc` (adjust for `XDG_DATA_HOME`), then rerun the installer to register the skill.

## Comment and finish

In Changes, filter the file list, switch between unified and split views, or expand a hunk to read the whole file. Mark files or individual hunks as **Viewed** to track your progress. Press `?` for keyboard shortcuts.

Select code and choose **Explain** to ask the agent, or **Comment** to write your own message. **Send comment now** starts a conversation. **Add to review** saves an editable comment for later. **Finish review** submits the pending comments with your final note. Diffroom keeps the discussion locally; it does not post it to GitHub.

Written explanations can include patch snippets. Comments on those snippets also appear in Changes when you open the matching comparison.

## Review a follow-up

Open the same PR again or reuse the same `--target` for a local review. When Diffroom can compare the current revisions with the previous round, Changes lets you switch between **Whole change** and **Since round N**. Earlier rounds keep their discussion, and Viewed marks carry forward when the patch for a file stays the same.

Use `--full` with `diffroom start` to review the whole change in a new round. `--full-review` selects the review workflow and leaves the Git comparison as it is.

## Use Claude Code or Codex

In Claude Code:

```text
/plugin marketplace add kaisermann/diffroom
/plugin install diffroom@diffroom
```

Run `/diffroom uncommitted changes` or `/diffroom this branch`. To log implementation decisions for a project, install `diffroom-breadcrumbs@diffroom` with `--scope local`. The **Decisions** tab appears once there are logged decisions.

For Codex, install from the built plugin tag:

```sh
codex plugin marketplace add kaisermann/diffroom --ref plugin-v0.2.0
codex plugin add diffroom@diffroom
```

In Codex, use `$diffroom:diffroom` with the changes to review.

To try a plugin build from your checkout:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm run build
```

- **Claude Code:** start `claude --plugin-dir /absolute/path/to/diffroom` from the repository you want to review. You can also load `plugins/breadcrumbs` as a second plugin directory.
- **Codex:** run `codex plugin marketplace add "$PWD"` from the built Diffroom checkout, then `codex plugin add diffroom@diffroom`.

## Customize and develop

Run `diffroom customize` in the repository under review to copy the built-in prompts for whole changes and follow-ups. Edit the copies in `.mex/` to change the questions your agent answers in Review.

Run `npm run dev:local` from the Diffroom checkout to open the sample review through Vite. See [the architecture notes](docs/ARCHITECTURE.md) for how rounds, explanations, and comments fit together.

## License

[MIT](LICENSE)

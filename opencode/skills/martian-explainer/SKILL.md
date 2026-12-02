---
name: martian-explainer
description: Open a GitHub pull request or local diff in Martian Explainer. Use to read changes, discuss code with the current OpenCode session, map what changed, or trace workspace impact.
---

## Open Changes

Use the installed `mex` on PATH. If `MEX_BIN` is set, use that executable throughout the review. If neither is available, follow the fork's [local installation instructions](https://github.com/kaisermann/martian-explainer#local-installation).

For a GitHub PR URL, run `mex pr '<url>' --no-open` from any directory. If given only a PR number, resolve its URL with `gh pr view <number> --json url --jq .url` from the target checkout. Add `--explain` only when the user asks for written explanations. For a local diff, run `mex start` in its checkout:

| Target | `--base` | `--head` |
|---|---|---|
| Uncommitted changes | `HEAD` | `WORKTREE` |
| Current branch | `MAIN` | `HEAD` |
| Last N commits | `HEAD~N` | `HEAD` |
| Commit X | `X~1` | `X` |

Use `mex start "<subject>" --target <stable-name> --base <base> --head <head> --diff-only --serve --no-open`. Without a target, try uncommitted changes first, then the current branch if there are none. Omit `--diff-only` when the user asks for written explanations.

Open the printed **Review UI** URL in OpenCode's browser and verify the page loaded. Share the URL as soon as it is ready. Save the **Review target** directory for PRs; for `mex start`, use the parent of the printed **Review directory**. Always pass `--review "$target"` to follow-up commands, so the session's working directory and other open reviews do not affect them.

## Write explanations when requested

For a new round that prints a **Prompt file**, keep its **Publication source** as `$source` and its round number as `$round`. Then read that prompt, the round's `diff.patch`, and `previous.md` if present. Save each requested aspect in order with `mex aspect NN --review "$target" --round "$round" --source "$source"` via stdin. Correct validation errors, but if the source is stale, reread the round before writing a new result. Skip aspects for unchanged or diff-only rounds.

Read [Visualize the system and the change](references/visual-explanations.md) before authoring explanations. Let the reviewer trace what happens, compare what the patch changes, and see where a different input or edit would change the outcome. Apply the same rule to substantive conversation answers.

## Map the change or trace impact when requested

Read [the visual authoring guide](references/visual-explanations.md) and [the report formats and search steps](references/overview.md). For Home, name what this round enables, then show it with a worked visual. Compose Impact as a notebook: let the reviewer follow changed contracts to named systems, select a case to see the effect, and open the exact patch and consumer source. Save only the requested reports; both work without written Review aspects.

## Handle browser comments

Run `mex wait --review "$target"` in a background shell. Give the CLI at least 50 seconds per wait; keep waiting on `timeout`, stopping the loop when it returns a `comment` or `finished` event. Use the same session for replies.

For a comment, read the referenced line, file, aspect, or decision. Use the event's `patch` when present; otherwise read `diff.patch` in the round named by `id`. Answer briefly via stdin: `mex answer "$id" --review "$target"`. Use the `round/id` exactly as printed. When the reviewer asks for a change, append `@change: <instruction>` so it appears in the draft review note. To revise one, use `@change <id>: <instruction>`.

Continue waiting after each reply. Keep the checkout free of code edits during review. On `finished`, `review.comments` contains any comments the reviewer submitted together. Read their anchors against `review.round` (`full.patch` for `comparison: "full"`, otherwise `diff.patch`), and handle them together. The final note takes precedence over any comment in conflict. Run `mex stop --review "$target"` and report the final note, the submitted comments, and any earlier requested changes the note leaves out.

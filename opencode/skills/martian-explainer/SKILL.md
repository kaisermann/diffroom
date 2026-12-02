---
name: martian-explainer
description: Use Martian Explainer to review a GitHub pull request or local diff, answer comments in the current OpenCode session, show what changed in Home, or trace effects across the workspace in Impact.
---

## Open a review

Use `mex` from PATH. If `MEX_BIN` is set, use `"$MEX_BIN"` in place of `mex` in every command. If neither is available, see [local installation](https://github.com/kaisermann/martian-explainer#local-installation).

For a GitHub pull request (PR), run `mex pr '<url>' --no-open`. If you only have a PR number, run `gh pr view <number> --json url --jq .url` in that repository. Add `--explain` only if the user asks for written explanations.

For a local diff, choose the revisions and run `mex start` in the checkout you want to review:

| Target | `--base` | `--head` |
|---|---|---|
| Uncommitted changes | `HEAD` | `WORKTREE` |
| Current branch | `MAIN` | `HEAD` |
| Last N commits | `HEAD~N` | `HEAD` |
| Commit X | `X~1` | `X` |

Run `mex start "<subject>" --target <stable-name> --base <base> --head <head> --diff-only --serve --no-open`. If the user didn't specify a diff, try uncommitted changes first, then the current branch. Omit `--diff-only` for written explanations.

Open the **Review UI** URL in OpenCode's browser. Check that the page loads and share the link. Keep the **Review target** as `$target`. For `mex start`, use the parent of **Review directory**. Pass `--review "$target"` to every follow-up command.

## Write the requested explanations

Read [how to show a change](references/visual-explanations.md) before writing an explanation, including a detailed reply.

For the Review tab, skip explanations if the round is unchanged or diff-only. If `mex` prints **Prompt file**, keep **Publication source** as `$source` and the round number as `$round`. Read the prompt, `diff.patch`, and `previous.md` if present. Save each explanation (called an *aspect* by `mex`) in order by piping it to `mex aspect NN --review "$target" --round "$round" --source "$source"`. Fix errors and retry. If the source no longer matches, read the round again before rewriting.

## Write Home or Impact

Save only the reports the user asks for. Before writing either, read [how to show a change](references/visual-explanations.md) and [how to save Home and Impact](references/overview.md). Both work even if you skip the Review tab.

## Answer comments and finish the review

Keep the reviewed code unchanged while the review is open. Run `mex wait --review "$target"` in a background shell with at least 50 seconds to finish. Handle each result in the current session:

- `timeout`: Wait again.
- `comment`: Read what the comment points to. Use the event's `patch` if present, or `diff.patch` in the round named by `id`. Pipe your reply to `mex answer "$id" --review "$target"` using the printed `round/id`. If the reviewer asks for a code change, add `@change: <instruction>` on its own line. To revise a request, use `@change <id>: <instruction>`. Then wait again.
- `finished`: Read the submitted `review.comments` together. Use `review.round` and the comment's comparison (`full.patch` for `comparison: "full"`, otherwise `diff.patch`). Follow the final note if a comment conflicts with it. Run `mex stop --review "$target"` and share the final note, the submitted comments, and any earlier requests the note leaves out.

Start replies with the answer. Use the code's own names, link to the relevant evidence, and say plainly what you didn't check.

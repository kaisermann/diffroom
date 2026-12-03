---
name: martian-explainer
description: Use Martian Explainer to review a GitHub pull request or local diff, answer comments in the current OpenCode session, show what changed in Home, or trace effects across the workspace in Impact.
---

## Write for a reviewer who's new to the code

Be concise, friendly, and direct. Use familiar words and the code's own names. Explain an unfamiliar term in a few words when it matters.

In chat, share the review link with one sentence. In replies, give the answer first, then link the evidence. Add detail when asked or when leaving it out would mislead. Say what you couldn't check if it changes the conclusion.

On Home, say what the change lets someone do and show a small worked example. In Impact, show where the change reaches and what you checked. In Review and longer replies, use a small diagram or before-and-after when it saves reading. For a walkthrough, answer one question per step: what happens, why it happens, and what it changes. Keep the patch, source, and longer notes one click away.

## Open a review

Use `mex` from PATH. If `MEX_BIN` is set, use `"$MEX_BIN"` in place of `mex` in every command. If neither is available, see [local installation](https://github.com/kaisermann/martian-explainer#local-installation).

Treat **full review** or **full explanation** as a request for Changes, Review, Home, and Impact. Pass `--full-review` and publish all three reports. `--full` only changes which Git revisions a local review compares.

For a GitHub pull request (PR), run `mex pr '<url>' --no-open`. If you only have a PR number, run `gh pr view <number> --json url --jq .url` in that repository. Use `--explain` when the user asks only for written explanations.

For a local diff, choose the revisions and run `mex start` in the checkout you want to review:

| Target | `--base` | `--head` |
|---|---|---|
| Uncommitted changes | `HEAD` | `WORKTREE` |
| Current branch | `MAIN` | `HEAD` |
| Last N commits | `HEAD~N` | `HEAD` |
| Commit X | `X~1` | `X` |

Run `mex start "<subject>" --target <stable-name> --base <base> --head <head> --diff-only --serve --no-open`. If the user didn't specify a diff, try uncommitted changes first, then the current branch. Replace `--diff-only` with `--full-review` for a full review, or omit it for written explanations only.

Open the **Review UI** URL in OpenCode's browser. Check that the page loads and share the link. Keep the **Review target** as `$target`. For `mex start`, use the parent of **Review directory**. Pass `--review "$target"` to every follow-up command.

If `mex` prints **Requested outputs: Review, Home, Impact**, start with [Home](#write-home-or-impact). Publish its opening and first useful section before finishing Review. Save each remaining section when ready. Trace Impact in the user's workspace. Before waiting for comments, check that all three tabs have content and tell the user if a report is missing or a search couldn't run.

## Write the requested explanations

Read [how to show a change](references/visual-explanations.md) before writing an explanation, including a detailed reply.

If `mex` prints **Prompt file**, write the listed explanations. Keep **Publication source** as `$source` and the round number as `$round`. Read the prompt, `diff.patch`, and `previous.md` if present. Save each explanation (called an *aspect* by `mex`) by piping it to `mex aspect NN --review "$target" --round "$round" --source "$source"`. Fix errors and retry. If the source no longer matches, read the round again before rewriting.

## Write Home or Impact

Save only the reports the user asks for. Before writing either, read [how to show a change](references/visual-explanations.md) and [how to save Home and Impact](references/overview.md). Both work even if you skip the Review tab.

## Answer comments and finish the review

Keep the reviewed code unchanged while the review is open. Run `mex wait --review "$target"` in a background shell with at least 50 seconds to finish. Handle each result in the current session:

- `timeout`: Wait again.
- `comment`: Read what the comment points to. Use the event's `patch` if present, or `diff.patch` in the round named by `id`. Pipe your reply to `mex answer "$id" --review "$target"` using the printed `round/id`. If the reviewer asks for a code change, add `@change: <instruction>` on its own line. To revise a request, use `@change <id>: <instruction>`. Then wait again.
- `finished`: Read the submitted `review.comments` together. Use `review.round` and the comment's comparison (`full.patch` for `comparison: "full"`, otherwise `diff.patch`). Follow the final note if a comment conflicts with it. Run `mex stop --review "$target"`. Summarize the final note, submitted comments, and earlier requests the note leaves out. Keep each distinct request; skip repeated discussion unless the reviewer asks for it.

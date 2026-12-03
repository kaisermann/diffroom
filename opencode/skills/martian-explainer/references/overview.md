# Home and Impact reports

Use the selected round's `diff.patch`, even if it also has `full.patch`. Keep its round number as `$round`. Before reading the patch, save the printed **Publication source** as `$source`. For an open review, get it with `mex source --review "$target" --round "$round"`. In the JSON, set `patch` to the part of `$source` after `:` (the SHA-256 hash of `diff.patch`). Use the same `mex` executable as the review:

```sh
mex overview map --review "$target" --round "$round" --source "$source" < map.json
mex overview impact --review "$target" --round "$round" --source "$source" < impact.json
```

## Home

Use a notebook for most reviews so the opening has room for context. A standalone map or diagram is enough when its visible labels and notes tell the whole story. Set exactly one of `nodes` (a concept map), `mermaid` (one diagram), or `sections` (a notebook). Use `other` for changes worth mentioning outside the main explanation.

Use up to four `nodes` with short notes. Every changed node needs a `file` from `diff.patch`: use the new path for a rename and the old path for a deletion. Changes has the complete file list.

```json
{
  "patch": "<SHA-256 of diff.patch>",
  "content": {
    "title": "Cancelling an order",
    "nodes": [
      { "name": "Order row", "note": "Confirms before sending.", "changed": true, "file": "src/ui/OrderRow.tsx" },
      { "name": "Orders API", "changed": true, "file": "src/api/orders.ts", "fromPrevious": "calls", "backToPrevious": "now returns yes/no" },
      { "name": "Orders table", "note": "The query only cancels pending orders.", "changed": false, "fromPrevious": "runs update" }
    ]
  }
}
```

Put the Mermaid text in `source` without Markdown fences, frontmatter, directives, links, or images. Use `description` to explain what the image shows. Home links to the patch paths in `files`.

```json
{
  "patch": "<SHA-256 of diff.patch>",
  "content": {
    "title": "Cancelling an order",
    "mermaid": {
      "source": "sequenceDiagram\nparticipant Row as Order row\nparticipant API as Orders API\nRow->>API: Cancel after confirmation\nAPI-->>Row: Whether a pending row changed\nNote over Row: Warn if no row changed",
      "description": "The order row calls the API after confirmation. The API reports whether it updated a pending row. The row warns if nothing changed.",
      "files": ["src/ui/OrderRow.tsx", "src/api/orders.ts"]
    }
  }
}
```

Write an `intro` that helps a new reader get started. Use one to six `sections` in reading order. Each section has a `title`, an optional `note`, and a `kind`:

- `concept-map`: use the same `nodes` as in a standalone map.
- `diagram`: use the same `mermaid` object as in a standalone diagram.
- `example`: write a short `prompt` and two to five `cases` with distinct labels. Home selects the first case. Give each case a `result`, one to six `steps`, and evidence `files` from the patch. Home shows these examples without running the code.
- `replay`: use when the order of events matters. Set a `prompt` and one to five `cases` with distinct labels. Each case has two to six `steps`. For each step give the `event`, what the person or caller sees (`visible`), what the code does (`effect`), and the patch paths that support it (`files`). Give events distinct names within a case. Use the same name for comparable events across cases so readers stay at that moment when switching.
- `pending`: reserve a section by title. Fill it in place when ready, or remove it if no longer needed.

For a UI replay, set `visible` to an object with the `screen` name, one to four `fields` (`label` and `value`), and an optional `message` with the exact feedback shown at that step. Home renders a labeled sketch. Keep the same fields across steps so a change is easy to spot. For a non-UI replay, write the caller's observable output as plain text in `visible`.

Open the review before writing so the reviewer can use Changes. `--full-review` starts Home with a draft when there is no saved report. Replace that placeholder with the opening and publish sections while the rest of the review is still being written. For a Home-only request, publish the outline if the notebook will take time. Have one writer save the full notebook as each section is ready. Home shows pending sections and marks new content with a **New** badge.

If a save would overwrite published content, read `map.json` and keep that content on retry. Use `--replace` only to replace it on purpose. If the source no longer matches, read the round again before rewriting.

```json
{
  "patch": "<SHA-256 of diff.patch>",
  "content": {
    "title": "Confirm cancellation and warn when the order has changed",
    "intro": "The orders screen offers Cancel while an order is pending. The database already skips the update if the order has since been paid, but the screen used to refresh without explaining why. Now the screen asks for confirmation and warns you if the order can no longer be cancelled.",
    "sections": [
      {
        "kind": "concept-map",
        "title": "Which parts own cancellation?",
        "nodes": [
          { "name": "Order row", "note": "Owns confirmation and feedback.", "changed": true, "file": "src/ui/OrderRow.tsx" },
          { "name": "Orders API", "note": "Owns the update.", "changed": true, "file": "src/api/orders.ts", "fromPrevious": "requests cancellation from" }
        ]
      },
      {
        "kind": "replay",
        "title": "What if the order is paid before you confirm?",
        "prompt": "Choose what happens while the confirmation is open",
        "cases": [
          {
            "label": "Order stays pending",
            "steps": [
              { "event": "Open confirmation", "visible": { "screen": "Order #42", "fields": [{ "label": "Status", "value": "Pending" }], "message": "Cancel order 42?" }, "effect": "No request yet.", "files": ["src/ui/OrderRow.tsx"] },
              { "event": "Confirm cancellation", "visible": { "screen": "Order #42 after refresh", "fields": [{ "label": "Status", "value": "Cancelled" }] }, "effect": "One row updates. The API returns true.", "files": ["src/ui/OrderRow.tsx", "src/api/orders.ts"] }
            ]
          },
          {
            "label": "Payment arrives during confirmation",
            "steps": [
              { "event": "Open confirmation", "visible": { "screen": "Order #42", "fields": [{ "label": "Status", "value": "Pending" }], "message": "Cancel order 42?" }, "effect": "No request yet.", "files": ["src/ui/OrderRow.tsx"] },
              { "event": "Payment arrives", "visible": { "screen": "Order #42", "fields": [{ "label": "Status", "value": "Pending" }], "message": "Cancel order 42?" }, "effect": "The order is now Paid. The cancellation code hasn't run.", "files": ["src/api/orders.ts"] },
              { "event": "Confirm cancellation", "visible": { "screen": "Order #42", "fields": [{ "label": "Status", "value": "Pending" }], "message": "This order can no longer be cancelled." }, "effect": "No rows update. The API returns false.", "files": ["src/ui/OrderRow.tsx", "src/api/orders.ts"] }
            ]
          }
        ]
      },
      {
        "kind": "diagram",
        "title": "Where is eligibility checked?",
        "mermaid": {
          "source": "flowchart TD\nAPI[Orders API] -->|updates only pending rows| DB[(Orders table)]",
          "description": "The Orders API applies the pending-only condition in the database update.",
          "files": ["src/api/orders.ts"]
        }
      }
    ]
  }
}
```

## Impact

Read the workspace's instructions to find its repositories and search tools. Use the cached PR checkout for the patch only. Ask which workspace to search if it is unclear.

Start with what other code can use: a function, API route, event, config key, or schema field. Find what uses it. Use docs and search indexes for leads, then check the source. Record where you searched, the file and commit behind each finding, and which checks you ran. List what you couldn't check. An empty `relationships` list means you found none in the sources you searched.

Use up to six `sections` in the notebook. Start with the one that answers the reviewer's main question:

- `trace`: list the changed `contracts`. For each, say what it does in `outcome`, link the patch in `files`, and list the `systems` you found. Set each system's `finding` to the finding's `id` and use `via` to say what connects them. If `systems` is empty, explain the search result in `outcome`.
- `compare`: use the same starting conditions on both sides of each case. Show short `before` and `after` values or calls. Use `takeaway` to say what the reviewer can do with the result. Set `basis` to `illustrated` for behavior shown by the patch or `what-if` for a proposed change. Neither runs the code. Link patch `files` and consumer `findings`.

Use short, distinct choice labels. Put the best starting case first. Each linked finding needs a stable `id`, an `effect`, and `evidence` with the verified `owner/repo`, full commit SHA, file, and line or line range. Reuse the finding if it supports more than one connection.

Use `change-required` when evidence shows the caller must change, `existing-use` for a use you found without evidence that it needs a change, or `unverified` when you couldn't check the effect. Reading a call site doesn't prove its build passes.

Put the main open question in the summary and the full limits under `unchecked`. Report checks for this round only. A test on a newer PR commit doesn't verify this patch. Use `next` for a specific follow-up supported by the evidence.

```json
{
  "patch": "<SHA-256 of diff.patch>",
  "content": {
    "searched": ["Orders API and order console call sites"],
    "relationships": [
      {
        "id": "console",
        "consumer": "Order console",
        "relationship": "The caller refreshes without reading the cancellation result.",
        "effect": "existing-use",
        "evidence": {
          "repo": "example/order-console",
          "revision": "<40-character commit SHA>",
          "file": "src/orders/cancel.ts",
          "line": 23,
          "endLine": 25
        },
        "verification": "Call site inspected; compatibility test not run."
      }
    ],
    "unchecked": ["Partner clients; source unavailable."],
    "notebook": {
      "title": "Who sees that cancellation changed nothing?",
      "summary": "The API exposes the result. The inspected console still only refreshes.",
      "next": "Check the generated client before using the return value in the console.",
      "sections": [
        {
          "kind": "trace",
          "title": "Who uses the cancellation contract?",
          "prompt": "Choose a contract",
          "contracts": [
            {
              "label": "Cancellation result",
              "outcome": "Returns false when no pending order was updated.",
              "files": ["src/api/orders.ts"],
              "systems": [{ "finding": "console", "via": "Generated API client" }]
            }
          ]
        },
        {
          "kind": "compare",
          "title": "What does a stale console row show?",
          "prompt": "Choose a situation",
          "basis": "what-if",
          "cases": [
            {
              "label": "Already paid",
              "before": "Refreshes without a warning",
              "after": "If it reads false: warns, then refreshes",
              "takeaway": "Feedback changes; the paid order still isn't written.",
              "files": ["src/api/orders.ts"],
              "findings": ["console"]
            }
          ]
        }
      ]
    }
  }
}
```

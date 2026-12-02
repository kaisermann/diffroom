# Home and Impact reports

Use the selected round's `diff.patch`, even if `full.patch` also exists. Before reading it, keep the **Publication source** printed at launch or run `mex source --review "$target" --round "$round"` for an already open round. Use the part after `:` (the SHA-256 of `diff.patch`) as `patch` in the report. Save with the same `mex` executable as the review:

```sh
mex overview map --review "$target" --round "$round" --source "$source" < map.json
mex overview impact --review "$target" --round "$round" --source "$source" < impact.json
```

## Home

Name what changed in a few words. Set exactly one of `nodes` (a short concept map), `mermaid` (one diagram), or `sections` (a notebook). Use `other` for useful changes outside the explanation, such as a formatting change in the same file.

For `nodes`, use up to four concepts with one short note each. Changed concepts need a `file` from `diff.patch`. Use the new path for renamed files and the old path for deletions. The UI lists changed files that are not referenced in the map.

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

For Mermaid, put raw diagram text in `source`, without code fences, frontmatter, directives, links, or images. Give `description` a concise text equivalent. Put the supporting paths from `diff.patch` in `files`; Martian shows them as links beside the diagram.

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

For a notebook, add an optional one-sentence `intro` and one to six ordered `sections`. Each section has a `title`, an optional `note`, and one of these kinds:

- `concept-map`: set `nodes` to the same array as in a standalone concept map. Use it where the reviewer needs to get oriented before going deeper.
- `diagram`: set `mermaid` to the same object as above. Add another diagram section when it answers a different question.
- `example`: write a short `prompt` for the choice and two to five `cases` with distinct `label`s. The first is selected initially. Each case has a `result`, one to six ordered `steps`, and supporting `files` from `diff.patch`. The browser displays the authored cases; the report contains data only.
- `pending`: reserve a section by title while writing it. Publish the outline first when the work will take time. One publisher collects section results and resubmits the complete notebook whenever a section is ready. Keep completed sections and fill each placeholder in place; remove unneeded placeholders.

If a save would drop or change published content, read the saved `map.json` and keep that content on retry. `--replace` explicitly allows rewriting a completed map, diagram, notebook section, or Other finding. If the publication source is stale, reread the round before preparing a new report.

Open the review before writing the notebook so the reviewer can use Changes immediately. Save sections as they become useful instead of waiting for the whole notebook. Home marks pending sections in place and shows a New badge elsewhere in the review when content arrives.

```json
{
  "patch": "<SHA-256 of diff.patch>",
  "content": {
    "title": "Cancelling a pending order",
    "intro": "The order row asks for confirmation before it sends a cancellation request.",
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
        "kind": "example",
        "title": "What happens at confirmation?",
        "prompt": "Choose a response",
        "cases": [
          {
            "label": "Confirm",
            "result": "The pending order is cancelled.",
            "steps": ["The order row calls the API.", "The API updates the row if it is still pending."],
            "files": ["src/ui/OrderRow.tsx", "src/api/orders.ts"]
          },
          {
            "label": "Decline",
            "result": "No request is sent.",
            "steps": ["The order row stops at the confirmation check."],
            "files": ["src/ui/OrderRow.tsx"]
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

Read the active workspace’s instructions to identify repositories, search tools, and available sources. A cached PR checkout supplies the patch; it does not define the workspace. If you cannot tell which workspace the user wants searched, confirm that before searching.

Start with concrete contracts from the patch: symbols, API routes, events, config keys, or schema fields. Follow them through imports, consumers, and runtime configuration as applicable. Use docs and indexes to find leads, then check those leads against source. Record where you searched, the source and revision that support each relationship, and what verification actually ran. List relevant sources you could not check. An empty `relationships` list means none found in the sources searched.

Use the [visual Impact guidance](visual-explanations.md#impact-show-the-result-of-the-search) to plan the notebook. Compose up to six ordered `sections`. Start with the one that best answers the reviewer’s main question:

- **`trace`**: name the changed `contracts`. For each, label what it does now, which patch `files` establish that, and which observed `systems` it connects to. A system edge names a finding by `id` and says what crosses the edge in `via`. An empty `systems` array means no edge is drawn; state the actual search result in `outcome`.
- **`compare`**: give `cases` with the same starting conditions on both sides. Show short `before` and `after` values or calls. Use `takeaway` to point to where a reviewer would act. Set `basis` to `illustrated` for behavior traced in the patch or `what-if` for a proposed change; both are authored examples rather than executions. Link relevant patch `files` and consumer `findings`.

Use short, distinct choice labels and leave the most useful case selected by default. Every linked finding needs a stable `id`, an `effect` (`change-required`, `existing-use`, or `unverified`), and structured `evidence` with the verified `owner/repo`, full commit SHA, file, and line or inclusive range. Reuse a finding when the same inspected source supports more than one edge. Use `existing-use` for an inspected edge without a demonstrated change; it makes no claim about downstream build compatibility. Put the widest relevant uncertainty in the notebook summary and the full limits under `unchecked`. Keep search scope and verification specific to this round; a test run on a newer PR head is not verification of the round being shown. Use `next` only when the evidence points to a specific follow-up.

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

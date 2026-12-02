# Home and Impact reports

Use the selected round's `diff.patch`, even if `full.patch` also exists. Record the SHA-256 of `diff.patch` before starting. Use that value as `patch` and save the result through the same `mex` executable as the review:

```sh
mex overview map --review "$target" --round "$round" < map.json
mex overview impact --review "$target" --round "$round" < impact.json
```

## Home

Name what changed in a few words. Choose `nodes` for a simple concept map or `mermaid` when the shape of the diagram explains something important. Use one visual per report. Label arrows with verbs and show only relationships supported by the patch. Do not restate arrow labels in the nodes. Use `other` for useful changes outside the diagram, such as a formatting change in the same file.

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

For Mermaid, use a `flowchart` for branches or subsystem relationships, `sequenceDiagram` for the order of handoffs, `stateDiagram-v2` for lifecycle changes, `erDiagram` or `classDiagram` for data and type relationships, or `timeline` for changes ordered in time. Keep labels short enough for a phone. Put raw Mermaid text in `source`, without code fences, frontmatter, directives, links, or images. Give `description` a concise text equivalent for screen readers. Put the patch paths that support the diagram in `files`; Martian shows them as links next to the diagram.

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

## Impact

Read the active workspace’s instructions to identify repositories, search tools, and available sources. A cached PR checkout supplies the patch; it does not define the workspace. If you cannot tell which workspace the user wants searched, confirm that before searching.

Start with concrete contracts from the patch: symbols, API routes, events, config keys, or schema fields. Follow them through imports, consumers, and runtime configuration as applicable. Use docs and indexes to find leads, then check those leads against source. Record where you searched, the source and revision that support each relationship, and what verification actually ran. List relevant sources you could not check. An empty `relationships` list means none found in the sources searched.

```json
{
  "patch": "<SHA-256 of diff.patch>",
  "content": {
    "searched": ["orders-service and order-console at their recorded revisions"],
    "relationships": [
      {
        "consumer": "Order console",
        "relationship": "Calls the cancellation API through the generated client.",
        "evidence": "order-console@<commit>:src/orders/cancel.ts:23",
        "verification": "Call site inspected; compatibility test not run."
      }
    ],
    "unchecked": ["Partner clients; source unavailable."]
  }
}
```

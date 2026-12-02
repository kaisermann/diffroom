# Home and Impact reports

Use the selected round's `diff.patch`, even if `full.patch` also exists. Record the SHA-256 of `diff.patch` before starting. Use that value as `patch` and save the result through the same `mex` executable as the review:

```sh
mex overview map --review "$target" --round "$round" < map.json
mex overview impact --review "$target" --round "$round" < impact.json
```

## Home

Name what changed in a few words. Use up to four concepts with one short note each. Label arrows with verbs and show only relationships supported by the patch. A new return value can go on the return arrow; do not restate it in the node. Omit arrows between unrelated concepts. Use `other` for useful changes outside the diagram, such as a formatting change in the same file.

Changed concepts need a `file` from `diff.patch`. Use the new path for renamed files and the old path for deletions. The UI lists changed files that are not referenced in the map.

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

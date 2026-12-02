# Explain with diagrams

Use a diagram when the reader would otherwise have to reconstruct a relationship from several sentences or files. Pick one question the picture should answer:

| Reader’s question | Use |
|---|---|
| Which part owns a decision or a write? Where does information cross a boundary? | A small `flowchart`. Label arrows with verbs such as *calls*, *publishes*, or *writes*. |
| Who sends what, in which order? Does a reply, retry, or acknowledgement change what happens next? | A `sequenceDiagram` for one scenario. Name the message or result on each arrow. |
| What event moves this object into a new state? | A `stateDiagram-v2`. Name the event or condition on each transition. |
| Which records or types depend on each other? | An `erDiagram` or `classDiagram` focused on the changed relationship. |
| What happens in each phase or round? | A `timeline` if sequence across phases is what matters. |

Show only enough surrounding system to make the change clear. Use short labels and distinguish new behavior from context that already existed. Say whether the picture comes from code, a trace, or an example. Leave unverified relationships out or label them as unverified. Put a source link or `@diff` beside the diagram where the reader can check it. Use one sentence for the takeaway; let the image carry the detail. If Home already answers the same question visually, use a different picture here only if it explains a different relationship or scenario.

Use a `mermaid` fence in Review summaries or details, Decisions prose, and conversation messages. Add `accDescr` as a short text alternative. Keep the picture legible on a phone. For one conceptual visual on Home, see [the Home format](overview.md).

````markdown
The API now tells the order row whether it changed anything.

```mermaid
sequenceDiagram
  accDescr: The order row requests cancellation. The API returns whether it updated a pending order.
  participant Row as Order row
  participant API as Orders API
  Row->>API: Cancel
  API-->>Row: Updated a pending order?
```

@diff src/api/orders.ts
````

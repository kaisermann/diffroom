# Visualize the system and the change

Use the discipline of data visualization for system behavior. Let the reviewer **trace what happens, see what the patch changes, and predict what a different input or edit would affect**. Lead with the smallest visual that helps them do that. Keep the code and evidence close enough to check the model.

Make position, arrows, and emphasis carry meaning. Align the same stages before and after. Label edges with what crosses them: a value, event, dependency, or write. Mark the changed decision or path and leave nearby unchanged behavior as context. Label an unverified effect where it appears; do not draw a proposed path as if it already runs.

Before publishing, look at the first screen at phone width using only the title, labels, and example. Can you point to **where the behavior changes** and **what that changes downstream**? If the answer is buried in a caption, move it into the visual. If the graphic only renames files or layers, cut it. Use one plain line for a fact that needs no comparison or trace.

| What the reviewer needs to do | Use |
|---|---|
| Get oriented: see which concepts changed and how the neighboring parts connect. | A short concept map (`nodes`). Trace the same request, record, or example through the changed parts, and link each claim to the patch. If the arrows add no information to the example, leave the map out. |
| Understand a boundary, sequence, branch, or lifecycle that would be hard to reconstruct from prose. | A Mermaid diagram. Give it one question and keep its scope at the level needed to answer it. |
| Find out what changes when one input, starting state, or assumption varies. | An interactive example. Give the reader an ordinary case by default, then offer contrasting cases that reveal a real branch, limit, or consequence. |
| Understand several distinct questions about one change. | A Home notebook (`sections`). Name what this round enables, then use a worked visual to show it. Add another section only if it changes what the reader learns. |
| Compare exact outcomes or the same scenario before and after the patch. | A small table or matched pair in Review. Keep inputs, labels, and capture point comparable. Use a chart only when a measured pattern or magnitude is the point; name the units and conditions. |

## Frame Home for a first-time reader

Write the title and opening so a reader can tell what changed in this round and what they can do with it before learning the example. For a follow-up that adds one operation, name that operation. Read just the title and opening on the rendered page: can you still answer what the patch enables? If swapping the sample input would make the title inaccurate, use that detail in the example heading instead, unless it is itself what changed.

## Worked comparison: the order changed while you were looking

The row still shows **Pending**, but the order is already **Paid** when the user confirms cancellation. Hold that starting state fixed:

| | Database write | What the row learns | What the user sees |
|---|---|---|---|
| Before | 0 rows changed | `void` | Refresh |
| After | 0 rows changed | **`false`** | **“This order can no longer be cancelled.”** → refresh |

This shows where the patch acts: it exposes the outcome of the existing write condition to the UI. A refund would need a different path; changing the message would still leave the paid order untouched. Link the sample's `src/api/orders.ts` for the write condition and return value, and `src/ui/OrderRow.tsx` for what the user sees.

## Worked rewrite: a layout binding

**Home title:** “Declare a Firestore layout once.” The opening says that one declaration supplies typed paths and matches, and can be bound to either SDK for native references and queries.

**Example section:** “Same stop ID, two Firestore addresses.” Hold `routeId = r` and `stopId = s` fixed. Change the parent:

```text
team t  ── routes/r ───────── stops/s  → teams/t/routes/r/stops/s
user u  ── shared_routes/r ── stops/s  → users/u/shared_routes/r/stops/s
```

If the next question is what comes back from the SDK, use a short call/result pair, such as `bound.matchDocument(foreignRef, "stop") → null`. Keep one real value visible in each branch, and link the existing test or source that supports the outcome. Add the layer names only where they help explain a difference.

If a later round only adds `.new()` to bound document selectors, title that round “Generate a document reference with an automatic ID.” A stop under an existing route can still illustrate the call.

## Impact: show the result of the search

Organize by **changed contract → consumer outcome → strength of evidence**. Show where the changed behavior reaches, where it stops, and the next check or edit the evidence actually points to. Group consumers with the same outcome. Give required changes and open checks their own visible labels. Keep paths, revisions, and the check performed with the finding; use expandable details where supported. A source sighting does not prove a downstream build passed.

For example, five inspected imports for an additive SDK export can read as one comparison:

| What the reviewer needs to know | What was found |
|---|---|
| Existing Admin imports | Three consumers still use the existing exports. |
| Existing Client imports and query types | Two consumers use existing APIs. No new layout caller was found in the searched source. |
| Still unknown | Downstream builds were not run; external consumers were not searched. |

Use that comparison to choose what goes first. In the notebook, let the reviewer choose a contract and see its edges into actual consumers. Label an edge with the used import, operation, or value; an arrow to a repository name alone doesn't explain the relationship. Keep the patch and checked consumer source clickable from the trace. Follow with a comparison only when it demonstrates something new, such as what happens if one consumer adopts the new contract. Label that scenario as a what-if, and keep the untested boundaries visible.

## Diagrams

Choose the notation for the question:

| Reader’s question | Use |
|---|---|
| Which part owns a decision or a write? Where does information cross a boundary? | A small `flowchart`. Label arrows with verbs such as *calls*, *publishes*, or *writes*. If a feedback loop matters, show what comes back and any delay that changes the behavior. |
| Who sends what, in which order? Does a reply, retry, or acknowledgement change what happens next? | A `sequenceDiagram` for one scenario. Name the message or result on each arrow. |
| What event moves this object into a new state? | A `stateDiagram-v2`. Name the event or condition on each transition. |
| Which records or types depend on each other? | An `erDiagram` or `classDiagram` focused on the changed relationship. |
| What happens in each phase or round? | A `timeline` if sequence across phases is what matters. |

Use short labels and check the rendered diagram on a phone. Give a text equivalent that preserves the answer. Mark where changed behavior ends and unchanged context begins. Trace each arrow to evidence; distinguish call order from causation and observed behavior from an inference. Put the patch link or `@diff` next to the claim. Give one sentence for the takeaway and let the image carry the detail.

Use a `mermaid` fence with `accDescr` in Review summaries or details, Decisions prose, and conversation messages. Home diagrams use raw Mermaid source and a `description` field.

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

## Interactive examples

- Ask a question the reader can answer by changing one condition. Keep the options in the reader's terms, such as **Confirm**, **Decline**, or **Order already paid**. Skip interaction if every option leads to the same explanation.
- Show the default outcome before any interaction. When the reader changes a choice, update the outcome, the steps that explain it, and the evidence links in place. Include a normal case and an edge case when the patch supports both.
- Show the actual result where the patch supports it: `matchDocument(foreignRef, "stop") → null`, which write was skipped, or where a sequence stopped. A short call or pseudocode step is often clearer than a paraphrase. Skip motion that just celebrates a choice.
- State any assumption that changes the outcome. An example in Home illustrates what the patch implies. If a separate test or trace verified a behavior, cite it and describe what it verified. Do not present an authored result as something the notebook executed.

## Sources

- [Tamara Munzner, *A Nested Model for Visualization Design and Validation*](https://www.cs.ubc.ca/labs/imager/tr/2009/NestedModel/): identify the reader’s task and the available data before choosing a visual or interaction.
- [Novak and Cañas, *The Theory Underlying Concept Maps*](https://cmap.ihmc.us/docs/theory-of-concept-maps): start with a focus question; read each pair of concepts and its labeled link as a proposition.
- [Simon Brown, *The C4 model: Diagrams*](https://c4model.com/diagrams) and [*Dynamic diagram*](https://c4model.com/diagrams/dynamic): choose the zoom level for the question; use a runtime view for a specific collaboration worth explaining.
- [Gleicher et al., *Visual Comparison for Information Visualization*](https://graphics.cs.wisc.edu/Papers/2011/GAWJHR11/): juxtaposition, overlays, and explicit differences offer different ways to make the same comparison readable.
- [Wang Baldonado et al., *Guidelines for Using Multiple Views in Information Visualization*](https://courses.ischool.berkeley.edu/i247/f05/readings/Baldonado_MultipleViews_AVI00.pdf): add a view for a distinct question or useful comparison; keep notation consistent.
- [*The Systems Thinker*, *Guidelines for Drawing Causal Loop Diagrams*](https://thesystemsthinker.com/guidelines-for-drawing-causal-loop-diagrams/): draw the boundary around the question, and include delays when they explain behavior.
- [Bret Victor, *Explorable Explanations*](https://worrydream.com/ExplorableExplanations/): put an example where a question arises, show how assumptions change outcomes, and make the explanation useful without interaction.
- [Josh W. Comeau, *An Interactive Guide to Flexbox*](https://www.joshwcomeau.com/css/interactive-guide-to-flexbox/): short, local demos let the reader vary a concrete input and immediately see its effect.
- [WAI, *Complex Images*](https://www.w3.org/WAI/tutorials/images/complex/): give informative diagrams a text alternative that preserves their meaning.

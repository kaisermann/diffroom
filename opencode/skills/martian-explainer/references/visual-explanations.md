# Visualize the system and the change

Use visuals to help the reviewer follow what happens and see what the patch changes. Show how a different input or edit would affect the result when that helps the review. Put the evidence beside the visual.

Line up the same steps before and after. Label arrows with what passes between steps, such as a value or an event. Highlight the changed step and keep enough of the rest to show where it fits. Mark proposals and unchecked effects where they appear.

Before publishing, open the page at phone width. Check that the title, labels, and example show where behavior changes and what happens as a result. Put the answer in the visual if it only appears in the caption. Use one sentence for a fact that needs no diagram.

| Show the reviewer | Use |
|---|---|
| How the changed parts work together | A concept map (`nodes`). Follow one real request or record. Skip a map that only names files or layers. |
| What happens in order, or where a path splits | A Mermaid diagram that answers one question. |
| How the result varies with an input | An interactive example. Start with a common case and offer choices that change the result. |
| Why timing or the order of events changes the outcome | A replay (`replay`). Keep the starting point fixed and let the reader step through what they see and what the code does. |
| More than one question about a change | A Home notebook (`sections`). Add a section only if it shows something new. |
| What the same case does before and after | A small table or side-by-side comparison in Review. Use the same input and compare at the same step. Use a chart for measurements and name the units and conditions. |

## Help a new reader get started on Home

Write for someone landing on Home with no chat history, PR description, or familiarity with the project. Name what this round changes in the title. In the opening, explain who or what uses the feature, what they were trying to do, what happened before, and what changes now. Define unfamiliar terms where they first matter. Use plain words and keep exact code names where they help someone find the evidence.

Give the reader enough background to follow the example. Use a short section or diagram if the opening would get crowded. For a follow-up, explain the existing feature briefly and show which part this round changes. Keep sample names out of the title unless the change is specific to them.

For a UI change, name the product screen or form and the control. Show the starting value, the action (or event), and what appears next. Use a screenshot if you can capture the real screen; otherwise show a small sketch and label it as such. If only a shared control is verified, show that control in a form and say so. For code without a UI, show a real caller or job, what starts it, and what it returns or writes.

Read Home from the top without opening another tab. Can you explain what this part of the system does, why the change matters, and how the first example shows it? Fill the gap on Home. Link the patch, tests, and longer background for readers who want to go deeper.

Example from a shared time field test: the user types `09:00` while the form receives `10:00` as its saved time. Keep that setup visible above the choices.

| What the user does | What the field shows | What the form gets |
|---|---|---|
| Press Tab to leave the field | `10:00` | No edit |
| Press Enter to choose the typed time | `09:00` | A `09:00` edit |

## Worked comparison: the order changed while you were looking

The row still shows **Pending**, but the order is already **Paid** when the cancellation request reaches the API. Hold that starting state fixed:

| | Database write | What the row learns | What the user sees |
|---|---|---|---|
| Before | 0 rows changed | `void` | Refresh |
| After | 0 rows changed | **`false`** | **“This order can no longer be cancelled.”** → refresh |

The patch tells the order row that the write changed nothing. A refund needs a separate operation. Link `src/api/orders.ts` for the write and return value, and `src/ui/OrderRow.tsx` for the warning.

## Worked rewrite: a layout binding

Home title: "Declare a Firestore layout once."

Opening: "Every Firestore document has an address made of collection names and IDs. App code needs to build those addresses and tell which IDs an existing address contains. A layout declares which document types can live at which addresses. Callers can use that declaration to build or read a path, or connect it to the Client or Admin SDK to get a reference they can use in a Firestore call."

Example section: "Same stop ID, two Firestore addresses." Use the same `routeId` and `stopId` under two parents:

```text
team t  ── routes/r ───────── stops/s  → teams/t/routes/r/stops/s
user u  ── shared_routes/r ── stops/s  → users/u/shared_routes/r/stops/s
```

If the next question is what the SDK returns, show the call and result. For example, `bound.matchDocument(foreignRef, "stop")` returns `null`. Link the source or test for each result.

If a later round only adds `.new()` to bound document selectors, title it "Generate a document reference with an automatic ID." A stop under a route can illustrate the call.

## Impact: show the result of the search

Show what changed, who uses it, and what you checked. Group callers with the same result. Mark who needs to change and what still needs checking. Keep the file, commit, and check with each finding.

Example: the SDK adds an export.

| What the reviewer needs to know | What was found |
|---|---|
| Existing Admin imports | Three consumers still use the existing exports. |
| Existing Client imports and query types | Two consumers use existing APIs. No new layout caller was found in the searched source. |
| Still unknown | Downstream builds were not run; external consumers were not searched. |

Let the reviewer choose a changed API or other dependency and see which systems use it. Label each connection with the import, call, or value. Link both the patch and the source you checked. Add a comparison if it helps the reviewer decide what to change or check next. Label proposed behavior as a what-if.

## Diagrams

| Reader's question | Use |
|---|---|
| Who decides or writes? What gets passed along? | A `flowchart`. Show any reply or delay that changes the result. |
| Who sends what, and in what order? | A `sequenceDiagram`. Name the message or result on each arrow. |
| What event moves this object into a new state? | A `stateDiagram-v2`. Name the event or condition on each transition. |
| Which records or types depend on each other? | An `erDiagram` or `classDiagram` focused on the changed relationship. |
| What happens in each phase or round? | A `timeline` if sequence across phases is what matters. |

Use short labels and give the diagram a text description that explains the result. Link the patch or use `@diff` beside the claim. When one call follows another, show whether the first causes the second or simply comes before it.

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

- Let the reader change one condition. Use labels like "Confirm" or "Order already paid."
- Show the result, the steps that led to it, and the evidence for the selected choice. A short call or the value it returns can say more than a paragraph.
- State assumptions that affect the result. The notebook illustrates the patch; it doesn't run it. If you ran a test or checked a trace separately, link it and say what it showed.
- Use a replay when the interesting part happens between the action and the result. Start at the actual screen or caller. Change one event, such as a payment arriving during confirmation. Use the same fields in each screen sketch so readers can see when the screen disagrees with the saved state. Use a shared event, such as Confirm cancellation, to compare outcomes. If the choice only reveals an obvious one-line answer, put it on the page without a picker.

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

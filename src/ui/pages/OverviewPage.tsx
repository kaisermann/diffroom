import { For, Show, createMemo } from "solid-js";
import { A } from "@solidjs/router";
import type { ChangeMap, MapNode } from "../../core/overview.ts";
import type { DiffFile, RoundInfo } from "../../core/types.ts";
import { fileAnchor } from "../components/Diff.tsx";
import { buildTree, treeFiles } from "../components/FileTree.tsx";
import { MermaidDiagram } from "../components/MermaidDiagram.tsx";
import { useReview } from "../review.tsx";

function useOverviewRound() {
  const review = useReview();
  return () => {
    const data = review();
    const selected = review.round() ?? data?.rounds.at(-1)?.id;
    return data?.round.id === selected ? data : undefined;
  };
}

/** Evidence links stay with the round and comparison that the report describes. */
function changesLink(round: RoundInfo, file?: string) {
  const query = new URLSearchParams({ round: round.id });
  if (round.kind === "incremental") query.set("diff", "round");
  return `/code?${query}${file ? `#${fileAnchor(file)}` : ""}`;
}

const fileName = (file: string) => file.split("/").at(-1);
const fileCount = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** An orientation map, or an inventory of the patch when there is no map. */
export function HomePage() {
  const round = useOverviewRound();
  return (
    <Show when={round()} fallback={<p class="muted">Loading…</p>}>
      {(data) => {
        const map = () => data().overview.map;
        const content = () => {
          const value = map();
          return value.status === "ready" ? value.content : undefined;
        };
        const outside = createMemo(() => {
          const value = content();
          if (!value) return data().diff;
          const evidence = "mermaid" in value ? value.mermaid.files : value.nodes.map((node) => node.file);
          const covered = new Set([...evidence, ...(value.other ?? []).map((other) => other.file)]);
          return data().diff.filter((file) => !covered.has(file.path));
        });
        return (
          <div class="overview-page">
            <header class="overview-header">
              <h1>{content()?.title ?? data().subject}</h1>
              <A href={changesLink(data().round)}>View {fileCount(data().diff.length)} in Changes</A>
            </header>
            <Show when={content()}>
              {(value) => <ChangeDiagram map={value()} round={data().round} />}
            </Show>
            <Show when={map().status === "stale"}>
              <p class="muted">The saved map describes an earlier patch.</p>
            </Show>
            <Show when={map().status === "invalid"}>
              <p class="muted">The saved map could not be read.</p>
            </Show>
            <Show when={!content() || outside().length > 0}>
              <section class="overview-panel">
                <h2>{content() ? "Files outside the map" : "Where edits landed"}</h2>
                <Footprint files={outside()} round={data().round} />
              </section>
            </Show>
          </div>
        );
      }}
    </Show>
  );
}

function ChangeDiagram(props: { map: ChangeMap; round: RoundInfo }) {
  return (
    <figure class="overview-panel">
      <figcaption class="overview-heading">
        <h2>What changed</h2>
        <span class="muted">Agent map · From the patch</span>
      </figcaption>
      {"mermaid" in props.map
        ? (
          <>
            <MermaidDiagram source={props.map.mermaid.source} description={props.map.mermaid.description} />
            <ul class="overview-evidence">
              <For each={props.map.mermaid.files}>
                {(file) => <li><A href={changesLink(props.round, file)}>{file} patch</A></li>}
              </For>
            </ul>
          </>
        )
        : <ConceptMap nodes={props.map.nodes} round={props.round} />}
      <Show when={props.map.other?.length}>
        <div class="overview-other">
          <h3>Also changed</h3>
          <ul>
            <For each={props.map.other}>
              {(change) => <li><A href={changesLink(props.round, change.file)}>{change.note}</A></li>}
            </For>
          </ul>
        </div>
      </Show>
    </figure>
  );
}

function ConceptMap(props: { nodes: MapNode[]; round: RoundInfo }) {
  return (
    <div class="overview-map" style={{ "--nodes": props.nodes.length }}>
      <For each={props.nodes}>
        {(node, index) => (
          <>
            <Show when={index() > 0}>
              <div class="overview-connections">
                <Show when={node.fromPrevious}>
                  {(label) => (
                    <p>
                      <span class="overview-sr">{props.nodes[index() - 1].name} </span>{label()}
                      <span class="overview-sr"> {node.name}</span>
                      <span class="overview-arrow" aria-hidden="true">→</span>
                    </p>
                  )}
                </Show>
                <Show when={node.backToPrevious}>
                  {(label) => (
                    <p>
                      <span class="overview-sr">{node.name} </span>{label()}
                      <span class="overview-sr"> to {props.nodes[index() - 1].name}</span>
                      <span class="overview-arrow" aria-hidden="true">←</span>
                    </p>
                  )}
                </Show>
              </div>
            </Show>
            <div class="overview-node" classList={{ changed: node.changed }}>
              <p class="overview-label">{node.changed ? "Changed" : "Context"}</p>
              <h3>{node.name}</h3>
              <Show when={node.note}><p>{node.note}</p></Show>
              <Show when={node.file}>
                {(file) => <A href={changesLink(props.round, file())} title={file()}>{fileName(file())} patch</A>}
              </Show>
            </div>
          </>
        )}
      </For>
    </div>
  );
}

function Footprint(props: { files: DiffFile[]; round: RoundInfo }) {
  const tree = createMemo(() => buildTree(props.files));
  return (
    <Show when={tree().length > 0} fallback={<p class="muted">No changed files in this round.</p>}>
      <ul class="overview-footprint">
        <For each={tree()}>
          {(node) => {
            if (node.kind === "file") {
              return <li><A href={changesLink(props.round, node.file.path)}>{node.name}</A></li>;
            }
            const files = treeFiles(node.children);
            return (
              <li>
                <details>
                  <summary><code>{node.name}</code> <span class="muted">{fileCount(files.length)}</span></summary>
                  <ul>
                    <For each={files}>
                      {(file) => <li><A href={changesLink(props.round, file.path)}>{file.path.slice(node.path.length + 1)}</A></li>}
                    </For>
                  </ul>
                </details>
              </li>
            );
          }}
        </For>
      </ul>
    </Show>
  );
}

/** The agent's findings and the limits of an optional workspace search. */
export function ImpactPage() {
  const round = useOverviewRound();
  return (
    <Show when={round()} fallback={<p class="muted">Loading…</p>}>
      {(data) => {
        const impact = () => data().overview.impact;
        const content = () => {
          const value = impact();
          return value.status === "ready" ? value.content : undefined;
        };
        return (
          <div class="overview-page">
            <header class="overview-header">
              <p class="overview-label">Workspace review</p>
              <h1>Impact</h1>
            </header>
            <Show when={content()} fallback={
              <section class="overview-panel">
                <h2>{impactStatus[impact().status]}</h2>
                <p>Ask your review agent to follow the changed contracts using the workspace’s instructions and available sources.</p>
              </section>
            }>
              {(report) => (
                <>
                  <section class="overview-panel">
                    <h2>Relationships found</h2>
                    <Show when={report().relationships.length > 0} fallback={<p>No relationships found in the sources searched.</p>}>
                      <For each={report().relationships}>
                        {(item) => (
                          <article class="overview-finding">
                            <h3>{item.consumer}</h3>
                            <p>{item.relationship}</p>
                            <p><strong>Evidence:</strong> {item.evidence}</p>
                            <p><strong>Verification:</strong> {item.verification}</p>
                          </article>
                        )}
                      </For>
                    </Show>
                  </section>
                  <section class="overview-panel">
                    <h2>Sources searched</h2>
                    <ul><For each={report().searched}>{(source) => <li>{source}</li>}</For></ul>
                    <Show when={report().unchecked.length > 0}>
                      <h2>Not checked</h2>
                      <ul><For each={report().unchecked}>{(source) => <li>{source}</li>}</For></ul>
                    </Show>
                  </section>
                </>
              )}
            </Show>
          </div>
        );
      }}
    </Show>
  );
}

const impactStatus = {
  ready: "Workspace search complete",
  "not-written": "Workspace search not run",
  stale: "The patch changed",
  invalid: "Report could not be read",
};

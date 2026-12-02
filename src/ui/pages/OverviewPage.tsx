import { For, Show, createMemo, createSignal, createUniqueId } from "solid-js";
import { A } from "@solidjs/router";
import type { ChangeMap, MapNode, NotebookSection } from "../../core/overview.ts";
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

/** The round's map or notebook and its patch evidence. */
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
        const notebook = () => {
          const value = content();
          return value && "sections" in value ? value : undefined;
        };
        const outside = createMemo(() => {
          const value = content();
          if (!value) return [];
          const covered = new Set([...mapFiles(value), ...(value.other ?? []).map((other) => other.file)]);
          return data().diff.filter((file) => !covered.has(file.path));
        });
        return (
          <div class="overview-page" classList={{ "notebook-page": !!notebook() }}>
            <header class="overview-header">
              <Show when={notebook()}>
                <p class="overview-label">Review notebook</p>
              </Show>
              <h1>{content()?.title ?? data().subject}</h1>
              <Show when={notebook()?.intro}>{(intro) => <p class="notebook-intro">{intro()}</p>}</Show>
              <A href={changesLink(data().round)}>View {fileCount(data().diff.length)} in Changes</A>
              <Show when={notebook()?.sections.some((section) => section.kind === "pending")}>
                <p class="notebook-draft muted">Draft · Sections will appear here as they’re ready.</p>
              </Show>
            </header>
            <Show when={content()}>
              {(value) => (
                <Show when={data().round.id} keyed>
                  {(_id) => <MapContent map={value()} round={data().round} />}
                </Show>
              )}
            </Show>
            <Show when={!content()}>
              <section class="overview-panel">
                <h2>{homeStatus[map().status]}</h2>
                <p>Ask your review agent to map what changed or show an example for this round.</p>
              </section>
            </Show>
            <Show when={outside().length > 0}>
              <section class="overview-panel">
                <details>
                  <summary>Files outside the map <span class="muted">· {fileCount(outside().length)}</span></summary>
                  <Footprint files={outside()} round={data().round} />
                </details>
              </section>
            </Show>
          </div>
        );
      }}
    </Show>
  );
}

const homeStatus = {
  ready: "Review notebook",
  "not-written": "No notebook for this round yet",
  stale: "The saved notebook describes an earlier patch",
  invalid: "The saved notebook could not be read",
};

function conceptFiles(nodes: MapNode[]): string[] {
  return nodes.flatMap((node) => node.file ? [node.file] : []);
}

function mapFiles(map: ChangeMap) {
  if ("sections" in map) {
    return map.sections.flatMap((section) => {
      if (section.kind === "concept-map") return conceptFiles(section.nodes);
      if (section.kind === "diagram") return section.mermaid.files;
      if (section.kind === "example") return section.cases.flatMap((choice) => choice.files);
      return [];
    });
  }
  if ("mermaid" in map) return map.mermaid.files;
  return conceptFiles(map.nodes);
}

function EvidenceLinks(props: { files: string[]; round: RoundInfo }) {
  return (
    <ul class="overview-evidence" aria-label="Patch evidence">
      <For each={props.files}>
        {(file) => <li><A href={changesLink(props.round, file)}>{file} patch</A></li>}
      </For>
    </ul>
  );
}

function MapContent(props: { map: ChangeMap; round: RoundInfo }) {
  return (
    <>
      {"sections" in props.map ? (
        <For each={props.map.sections}>
          {(section, index) => {
            const heading = createUniqueId();
            return (
              <section class="notebook-entry" aria-labelledby={heading}>
                <header class="notebook-entry-heading">
                  <span class="notebook-number" aria-hidden="true">{String(index() + 1).padStart(2, "0")}</span>
                  <div>
                    <h2 id={heading}>{section.title}</h2>
                    <Show when={section.note}><p class="muted">{section.note}</p></Show>
                  </div>
                </header>
                {section.kind === "concept-map" && (
                  <div class="overview-panel">
                    <ConceptMap nodes={section.nodes} round={props.round} />
                  </div>
                )}
                {section.kind === "diagram" && (
                  <div class="overview-panel">
                    <MermaidDiagram source={section.mermaid.source} description={section.mermaid.description} />
                    <details class="notebook-description">
                      <summary>Read diagram as text</summary>
                      <p>{section.mermaid.description}</p>
                    </details>
                    <EvidenceLinks files={section.mermaid.files} round={props.round} />
                  </div>
                )}
                {section.kind === "example" && <NotebookExample example={section} round={props.round} />}
                {section.kind === "pending" && <p class="overview-panel notebook-placeholder muted">Being written</p>}
              </section>
            );
          }}
        </For>
      ) : (
        <figure class="overview-panel">
          <figcaption class="overview-heading">
            <h2>What changed</h2>
            <span class="muted">Agent map · From the patch</span>
          </figcaption>
          {"mermaid" in props.map ? (
            <>
              <MermaidDiagram source={props.map.mermaid.source} description={props.map.mermaid.description} />
              <EvidenceLinks files={props.map.mermaid.files} round={props.round} />
            </>
          ) : <ConceptMap nodes={props.map.nodes} round={props.round} />}
        </figure>
      )}
      <Show when={props.map.other?.length}>
        <section class="overview-panel">
          <h2>Also changed</h2>
          <ul>
            <For each={props.map.other}>
              {(change) => <li><A href={changesLink(props.round, change.file)}>{change.note}</A></li>}
            </For>
          </ul>
        </section>
      </Show>
    </>
  );
}

function NotebookExample(props: { example: Extract<NotebookSection, { kind: "example" }>; round: RoundInfo }) {
  const name = createUniqueId();
  const [selected, setSelected] = createSignal<string>();
  const choice = () => props.example.cases.find((item) => item.label === selected()) ?? props.example.cases[0];
  return (
    <div class="overview-panel notebook-example">
      <div class="notebook-example-layout">
        <fieldset class="notebook-choices">
          <legend>{props.example.prompt}</legend>
          <div class="notebook-options">
            <For each={props.example.cases}>
              {(item) => (
                <label>
                  <input type="radio" name={name} checked={choice() === item} onChange={() => setSelected(item.label)} />
                  <span>{item.label}</span>
                </label>
              )}
            </For>
          </div>
        </fieldset>
        <div class="notebook-result">
          <p class="overview-label">Illustrated result</p>
          <div role="status"><h3>{choice().result}</h3></div>
          <Show when={choice()} keyed>
            {(item) => (
              <ol class="notebook-trace">
                <For each={item.steps}>{(step) => <li>{step}</li>}</For>
              </ol>
            )}
          </Show>
          <EvidenceLinks files={choice().files} round={props.round} />
        </div>
      </div>
    </div>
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

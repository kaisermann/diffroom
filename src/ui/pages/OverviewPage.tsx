import { For, Show, createSignal, createUniqueId } from "solid-js";
import { A } from "@solidjs/router";
import type { ChangeMap, MapNode, NotebookSection } from "../../core/overview.ts";
import type { RoundInfo } from "../../core/types.ts";
import { MermaidDiagram } from "../components/MermaidDiagram.tsx";
import { ArrowRightIcon } from "../icons.tsx";
import { useSelectedReview } from "../review.tsx";
import { changesLink } from "../reportEvidence.ts";

const fileName = (file: string) => file.split("/").at(-1);
const fileCount = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;

/** The round's map or notebook and its patch evidence. */
export function HomePage() {
  const round = useSelectedReview();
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
                <p role="status" class="notebook-draft muted">Draft · Sections will appear here as they’re ready.</p>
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
                {section.kind === "replay" && <NotebookReplay replay={section} round={props.round} />}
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

function NotebookReplay(props: { replay: Extract<NotebookSection, { kind: "replay" }>; round: RoundInfo }) {
  const name = createUniqueId();
  const [selected, setSelected] = createSignal<string>();
  const [event, setEvent] = createSignal<string>();
  const choice = () => props.replay.cases.find((item) => item.label === selected()) ?? props.replay.cases[0];
  const steps = () => choice().steps;
  const step = () => steps().find((item) => item.event.trim() === event()) ?? steps()[0];
  const index = () => steps().indexOf(step());
  const next = () => steps()[index() + 1];
  const visibleState = (visible: ReturnType<typeof step>["visible"]) => {
    if (typeof visible === "string") return visible;
    return (
      <figure class="replay-screen">
        <figcaption>{visible.screen} <span class="muted">· Sketch</span></figcaption>
        <dl>
          <For each={visible.fields}>
            {(field) => <div><dt class="muted">{field.label}</dt><dd>{field.value}</dd></div>}
          </For>
        </dl>
        <Show when={visible.message}>{(message) => <p>{message()}</p>}</Show>
      </figure>
    );
  };
  return (
    <div class="notebook-replay">
      <Show when={props.replay.cases.length === 1}>
        <p>{props.replay.prompt}</p>
      </Show>
      <div class="replay-stage">
        <div role="status" aria-atomic="true">
          <header class="replay-heading">
            <p class="replay-progress">Step {index() + 1} of {steps().length}</p>
            <h3>{step().event}</h3>
          </header>
          <dl class="replay-state">
            <div>
              <dt>What you see</dt>
              <dd>
                <Show when={step()} keyed>
                  {(current) => <div classList={{ "replay-sketch-in": !!event() }}>{visibleState(current.visible)}</div>}
                </Show>
              </dd>
            </div>
            <div>
              <dt>What the code does</dt>
              <dd>{step().effect}</dd>
            </div>
          </dl>
        </div>
        <div class="replay-actions">
          <button
            type="button"
            class="button"
            classList={{ primary: !!next() }}
            onClick={() => setEvent((next() ?? steps()[0]).event.trim())}
          >
            <span>{next() ? `Next: ${next().event}` : "Start over"}</span>
            <ArrowRightIcon />
          </button>
        </div>
      </div>
      <Show when={props.replay.cases.length > 1}>
        <fieldset class="notebook-choices">
          <legend>{props.replay.prompt}</legend>
          <div class="replay-options">
            <For each={props.replay.cases}>
              {(item) => (
                <label>
                  <input
                    type="radio"
                    name={name}
                    checked={choice() === item}
                    onChange={() => {
                      setEvent(step().event.trim());
                      setSelected(item.label);
                    }}
                  />
                  <span>{item.label}</span>
                </label>
              )}
            </For>
          </div>
        </fieldset>
      </Show>
      <ol class="replay-events" role="list" aria-label="Replay steps">
        <For each={steps()}>
          {(item, position) => (
            <li>
              <button
                type="button"
                aria-current={step() === item ? "step" : undefined}
                onClick={() => setEvent(item.event.trim())}
              >
                <span aria-hidden="true" class="replay-step-number">{position() + 1}</span>
                <span>{item.event}</span>
              </button>
            </li>
          )}
        </For>
      </ol>
      <EvidenceLinks files={step().files} round={props.round} />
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

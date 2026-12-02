import { For, Match, Show, Switch, createMemo, createSignal, createUniqueId, type JSX } from "solid-js";
import { A } from "@solidjs/router";
import { impactSourceUrl, type ImpactCase, type ImpactContract, type ImpactFinding, type ImpactReport, type ImpactSection } from "../../core/impact.ts";
import type { RoundInfo } from "../../core/types.ts";
import { changesLink } from "../reportEvidence.ts";
import { useSelectedReview } from "../review.tsx";

const reportStatus = {
  ready: "Workspace search complete",
  "not-written": "Workspace search not run",
  stale: "The patch changed",
  invalid: "Report could not be read",
};

const effectLabel = {
  "change-required": "Change required",
  "existing-use": "Existing use",
  unverified: "Unverified",
};

/** An optional, round-specific trace of the changes into the workspace. */
export function ImpactPage() {
  const round = useSelectedReview();
  return (
    <Show when={round()} fallback={<p class="muted">Loading…</p>}>
      {(data) => {
        const report = () => {
          const value = data().overview.impact;
          return value.status === "ready" ? value.content : undefined;
        };
        return (
          <div class="overview-page impact-page">
            <header class="overview-header">
              <p class="overview-label">Impact · Workspace review</p>
              <h1>{report()?.notebook?.title ?? "Impact"}</h1>
              <Show when={report()?.notebook?.summary}>{(summary) => <p class="notebook-intro">{summary()}</p>}</Show>
              <A href={changesLink(data().round)}>Open this round in Changes</A>
            </header>
            <Show when={report()} fallback={
              <section class="overview-panel">
                <h2>{reportStatus[data().overview.impact.status]}</h2>
                <p>Ask your review agent to trace the changed contracts into the workspace.</p>
              </section>
            }>
              {(content) => (
                <Show when={data().round.id} keyed>
                  {(_id) => <ImpactNotebook report={content()} round={data().round} />}
                </Show>
              )}
            </Show>
          </div>
        );
      }}
    </Show>
  );
}

function ImpactNotebook(props: { report: ImpactReport; round: RoundInfo }) {
  const byId = createMemo(() => new Map(props.report.relationships.map((finding) => [finding.id, finding])));
  const find = (id: string) => byId().get(id);
  return (
    <>
      <For each={props.report.notebook?.sections}>
        {(section, index) => {
          const heading = createUniqueId();
          return (
            <section class="notebook-entry" aria-labelledby={heading}>
              <header class="notebook-entry-heading">
                <span class="notebook-number" aria-hidden="true">{String(index() + 1).padStart(2, "0")}</span>
                <h2 id={heading}>{section.title}</h2>
              </header>
              <ImpactSectionView section={section} round={props.round} find={find} />
            </section>
          );
        }}
      </For>
      <Show when={props.report.notebook?.next}>
        {(next) => (
          <section class="overview-panel impact-next">
            <h2>What to check next</h2>
            <p>{next()}</p>
          </section>
        )}
      </Show>
      <section class="overview-panel impact-scope">
        <h2>What the search covered</h2>
        <Show when={props.report.unchecked.length}>
          <h3>Not checked</h3>
          <ul><For each={props.report.unchecked}>{(item) => <li>{item}</li>}</For></ul>
        </Show>
        <details>
          <summary>Sources searched</summary>
          <ul><For each={props.report.searched}>{(source) => <li>{source}</li>}</For></ul>
        </details>
        <Show when={props.report.relationships.length} fallback={<p>No relationships found in the sources searched.</p>}>
          <details open={!props.report.notebook}>
            <summary>Evidence index · {props.report.relationships.length} {props.report.relationships.length === 1 ? "finding" : "findings"}</summary>
            <ul class="impact-systems">
              <For each={props.report.relationships}>{(finding) => <ImpactSystem finding={finding} />}</For>
            </ul>
          </details>
        </Show>
      </section>
    </>
  );
}

function ImpactSectionView(props: {
  section: ImpactSection;
  round: RoundInfo;
  find: (id: string) => ImpactFinding | undefined;
}) {
  return (
    <div class="overview-panel impact-section">
      <Switch>
        <Match when={props.section.kind === "trace" && props.section}>
          {(section) => (
            <Choices prompt={section().prompt} options={section().contracts}>
              {(contract) => <ContractTrace contract={contract()} round={props.round} find={props.find} />}
            </Choices>
          )}
        </Match>
        <Match when={props.section.kind === "compare" && props.section}>
          {(section) => (
            <Choices prompt={section().prompt} options={section().cases}>
              {(example) => (
                <ImpactComparison example={example()} basis={section().basis} round={props.round} find={props.find} />
              )}
            </Choices>
          )}
        </Match>
      </Switch>
    </div>
  );
}

function Choices<T extends { label: string }>(props: {
  prompt: string;
  options: T[];
  children: (choice: () => T) => JSX.Element;
}) {
  const name = createUniqueId();
  const [selected, setSelected] = createSignal<string>();
  const choice = () => props.options.find((item) => item.label === selected()) ?? props.options[0];
  return (
    <>
      <Show when={props.options.length > 1}>
        <fieldset class="notebook-choices">
          <legend>{props.prompt}</legend>
          <div class="notebook-options impact-options">
            <For each={props.options.map((option) => option.label)}>
              {(label) => (
                <label>
                  <input type="radio" name={name} checked={choice().label === label} onChange={() => setSelected(label)} />
                  <span>{label}</span>
                </label>
              )}
            </For>
          </div>
        </fieldset>
      </Show>
      {props.children(choice)}
    </>
  );
}

function ContractTrace(props: { contract: ImpactContract; round: RoundInfo; find: (id: string) => ImpactFinding | undefined }) {
  const branches = () => props.contract.systems.length;
  return (
    <div class="impact-trace">
      <header class="impact-contract">
        <p class="overview-label">Changed contract</p>
        <h3>{props.contract.label}</h3>
        <p role="status">{props.contract.outcome}</p>
        <PatchLinks files={props.contract.files} round={props.round} />
      </header>
      <Show when={branches()}>
        <p class="impact-direction"><span aria-hidden="true">↓</span> Inspected connections</p>
        <ul class="impact-systems" data-fanout={branches() >= 2 && branches() <= 4 ? "" : undefined}
          style={{ "--impact-branches": branches() }}>
          <For each={props.contract.systems}>
            {(edge) => (
              <Show when={props.find(edge.finding)}>
                {(finding) => <ImpactSystem finding={finding()} via={edge.via} />}
              </Show>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

function ImpactSystem(props: { finding: ImpactFinding; via?: string }) {
  return (
    <li class="impact-system">
      <Show when={props.via}>
        {(via) => <p class="impact-edge"><span aria-hidden="true">↳</span> {via()}</p>}
      </Show>
      <div class="impact-system-heading">
        <h3>{props.finding.consumer}</h3>
        <Show when={props.finding.effect}>
          {(effect) => <span class="impact-effect" data-effect={effect()}>{effectLabel[effect()]}</span>}
        </Show>
      </div>
      <SourceLink finding={props.finding} />
      <details>
        <summary>Evidence notes</summary>
        <p>{props.finding.relationship}</p>
        <p class="muted">{props.finding.verification}</p>
        <Show when={typeof props.finding.evidence === "string" && props.finding.evidence}>
          {(evidence) => <p class="muted">{evidence()}</p>}
        </Show>
      </details>
    </li>
  );
}

function ImpactComparison(props: { example: ImpactCase; basis: "illustrated" | "what-if"; round: RoundInfo; find: (id: string) => ImpactFinding | undefined }) {
  return (
    <div class="impact-comparison">
      <p class="overview-label">{props.basis === "what-if" ? "What-if · Not executed" : "Illustrated behavior · Not executed"}</p>
      <dl class="impact-pair">
        <div><dt>Before</dt><dd>{props.example.before}</dd></div>
        <div><dt>After</dt><dd>{props.example.after}</dd></div>
      </dl>
      <p role="status">{props.example.takeaway}</p>
      <PatchLinks files={props.example.files} round={props.round} />
      <Show when={props.example.findings.length}>
        <ul class="impact-links">
          <For each={props.example.findings}>
            {(id) => <Show when={props.find(id)}>{(finding) => <li><SourceLink finding={finding()} /></li>}</Show>}
          </For>
        </ul>
      </Show>
    </div>
  );
}

function PatchLinks(props: { files: string[]; round: RoundInfo }) {
  return (
    <ul class="impact-links" aria-label="Patch evidence">
      <For each={props.files}>
        {(file) => <li><A href={changesLink(props.round, file)} title={file}>{file.split("/").at(-1)} patch</A></li>}
      </For>
    </ul>
  );
}

function SourceLink(props: { finding: ImpactFinding }) {
  const source = () => typeof props.finding.evidence === "string" ? undefined : props.finding.evidence;
  return (
    <Show when={source()}>
      {(location) => (
        <a href={impactSourceUrl(location())} target="_blank" rel="noreferrer"
          aria-label={`Open ${props.finding.consumer} source: ${location().file}, line ${location().line}`}>
          {location().file.split("/").at(-1)}:{location().line} <span aria-hidden="true">↗</span>
        </a>
      )}
    </Show>
  );
}

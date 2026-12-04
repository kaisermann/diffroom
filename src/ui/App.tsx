import { For, Show, createEffect, createMemo, type JSX } from "solid-js";
import { A, useLocation, useNavigate, useSearchParams } from "@solidjs/router";
import { ReviewProvider, useReview } from "./review.tsx";
import { CommentsProvider, useComments } from "./comments.tsx";
import { DecisionsProvider, useDecisions } from "./decisions.tsx";
import { ViewedProvider } from "./viewed.tsx";
import { serverConnected } from "./events.ts";
import { useProgress } from "./progress.ts";
import { FinishDialog, openFinishDialog } from "./components/FinishDialog.tsx";
import { ThreadsMenu } from "./components/ThreadList.tsx";
import { ThemePicker } from "./components/ThemePicker.tsx";
import type { AgentState, RoundInfo } from "../core/types.ts";
import { ArrowRightIcon, CircleCheckFillIcon } from "./icons.tsx";

export function App(props: { children?: JSX.Element }) {
  return (
    <ReviewProvider>
      <CommentsProvider>
        <DecisionsProvider>
          <ViewedProvider>
            <Layout>{props.children}</Layout>
          </ViewedProvider>
        </DecisionsProvider>
      </CommentsProvider>
    </ReviewProvider>
  );
}

function Layout(props: { children?: JSX.Element }) {
  const review = useReview();
  const comments = useComments();
  const decisions = useDecisions();
  const progress = useProgress();
  const location = useLocation();
  const [params] = useSearchParams<{ diff?: string }>();
  const pullRequest = createMemo(() => pullRequestIdentity(review()?.subject));
  const fullFileCount = () => {
    const r = review();
    return r?.round.kind === "incremental" ? r.fullDiff?.length : r?.diff.length;
  };
  // The browser tab shows review progress while it is in the background.
  createEffect(() => {
    const p = progress();
    const pr = pullRequest();
    const subject = review()?.subject;
    let title = TITLE;
    if (pr) title = `${pr.title} #${pr.number} · ${pr.repository} · ${TITLE}`;
    else if (subject) title = `${subject} · ${TITLE}`;
    document.title = p ? `[${p.done}/${p.total}${p.stopped ? " stopped" : ""}] ${title}` : title;
  });
  return (
    <>
      {/* The page's own row, like GitHub's PR header: what is under review on the left, the agent and Finish review on the right. */}
      <div class="page-head">
        <Show
          when={pullRequest()}
          fallback={
            // A local review has no GitHub identity: name the project and branch it came from instead.
            <Show when={review()}>
              {(r) => (
                <header class="review-identity">
                  <Show when={[r().project, r().branch].filter(Boolean).join(" · ")}>
                    {(origin) => <span class="review-origin">{origin()}</span>}
                  </Show>
                  <h1>{r().subject}</h1>
                </header>
              )}
            </Show>
          }
        >
          {(pr) => (
            <header class="review-identity">
              <a class="review-origin" href={pr().repositoryUrl} target="_blank" rel="noreferrer">{pr().repository}</a>
              <h1>
                {pr().title}{" "}
                <a class="pull-request-number" href={pr().url} target="_blank" rel="noreferrer">#{pr().number}</a>
              </h1>
            </header>
          )}
        </Show>
        <div class="topbar-status">
          <Show when={review.isLatest() && !comments.state()?.finished && comments.state()}>
            {(s) => (
              <>
                <Show when={s().streamingOff}>
                  {(reason) => (
                    <span class="streaming-off" title={`Answers come from the agent in the terminal, each in one piece. Streaming them failed several times in a row: ${reason()}`}>
                      answers are not streamed
                    </span>
                  )}
                </Show>
                <span class="agent-status" classList={{ [s().agent]: true }} title={AGENT_STATUS[s().agent].title + (s().agent !== "waiting" && s().agentConnected ? " Your comments are still answered." : "")}>
                  {AGENT_STATUS[s().agent].label}
                </span>
              </>
            )}
          </Show>
          <ThemePicker />
          {/* On a past round too: the review is finished as a whole, whatever round is being read. */}
          <Show when={comments.state() && !comments.state()?.finished}>
            <button class="button finish-button" onClick={openFinishDialog}>
              {comments.state()?.pending?.length ? `Pending review (${comments.state()?.pending?.length})` : "Finish review"}
              <ArrowRightIcon />
            </button>
          </Show>
        </div>
      </div>
      <div class="masthead" classList={{ finished: comments.state()?.finished }}>
        <header class="topbar">
          <nav class="topbar-nav">
            {/* A diff-only round has no review to read: the tab stays in its place, so the bar does not jump, but leads nowhere. */}
            <Show
              when={!review()?.round.diffOnly}
              fallback={
                <span class="nav-disabled" aria-disabled="true" title="Diff-only review: no explanation was written for it">
                  Review
                </span>
              }
            >
              <A href={review.link("/")} end activeClass="active">
                Review
                {/* Shown on every page, so Changes tells when the aspects are ready. */}
                <Show when={progress()}>
                  {(p) => (
                    <span
                      class="nav-progress"
                      classList={{ stopped: !!p().stopped }}
                      title={p().stopped ? `The agent stopped: ${p().done} of ${p().total} aspects written` : `The agent is writing the aspects: ${p().done} of ${p().total} ready`}
                    >
                      <Show when={!p().stopped}>
                        <span class="spinner" aria-hidden="true" />
                      </Show>
                      {p().done}/{p().total}
                    </span>
                  )}
                </Show>
              </A>
            </Show>
            <A href={review.link("/code")} activeClass="active">
              Changes
              <Show when={fullFileCount()}>{(n) => <span class="count">{n()}</span>}</Show>
            </A>
            {/* Only for projects that log decisions (the diffroom-breadcrumbs plugin): no extra UI for the rest. */}
            <Show when={decisions()?.entries.length}>
              {(n) => (
                <A href={review.link("/decisions")} activeClass="active">
                  Decisions
                  <span class="count">{n()}</span>
                </A>
              )}
            </Show>
          </nav>
          {/* In the true middle of the page, whatever the sides hold (the bar is a grid of two equal sides around it). */}
          <div class="topbar-center">
            <RoundPicker />
            <ThreadsMenu />
          </div>
        </header>
        <Show when={comments.state()?.finished}>
          <div class="banner finished">
            <CircleCheckFillIcon class="finished-icon" />
            {/* Only what is known: whether the agent took the event, and whether the server still answers. */}
            {!serverConnected()
              ? "Review finished and saved. The server is closed; this page will not update any more."
              : comments.state()?.finishTaken
                ? "Review finished. The agent is closing the server; this page will stop updating."
                : "Review finished and saved. The agent has not picked it up yet; if it does not, the server closes itself."}
          </div>
        </Show>
      </div>
      <Show when={!review.isLatest() && review()}>
        {(r) => (
          <div class="banner">
            This is round {r().round.id}, a past round: its discussion is read-only.{" "}
            <A href={review.link("/", r().rounds.at(-1)!.id)}>
              Go to the latest round
            </A>
          </div>
        )}
      </Show>
      <Show when={(location.pathname !== "/code" || params.diff === "round") && review()?.round.kind === "incremental" && review()}>
        {(r) => (
          <div class="round-note">
            This round reviews only the changes made since round {r().round.since}.{" "}
            <A href={review.link("/code")}>See the whole change</A>
            <Show when={r().round.rebased}>
              {(rebased) => (
                <>
                  {" "}
                  The base of the change moved since then; what came with the new base is left out.
                  <Show when={rebased().conflicts.length > 0}>
                    {" "}
                    Carrying the change over to the new base conflicted in {rebased().conflicts.join(", ")}: where such a file has conflict
                    markers in its removed lines, they are the conflict as git left it, and the added lines are how it was resolved.
                  </Show>
                </>
              )}
            </Show>
            <Show when={r().round.baseMoved}>
              {" "}
              The base of the change moved since then, so edits that came from upstream into the same files show up here too.
            </Show>
          </div>
        )}
      </Show>
      <Show when={!serverConnected() && !comments.state()?.finished}>
        <div class="banner warning">Lost the connection to Diffroom. Reopen this review to continue.</div>
      </Show>
      <FinishDialog />
      <main class="page">
        <Show when={!review.error()} fallback={<p class="error">Could not load the review: {review.error()}</p>}>
          {props.children}
        </Show>
      </main>
    </>
  );
}

const TITLE = "Diffroom";

/**
 * Reads the GitHub identity from the subject saved by `diffroom pr` and the
 * PR review skills. Other reviews have free-form subjects.
 */
function pullRequestIdentity(subject?: string) {
  const parts = subject?.match(/^([a-z0-9-]+)\/([a-z0-9_.-]+)#([1-9]\d*): (.+)$/i);
  if (!parts) return undefined;
  const [, owner, repo, number, title] = parts;
  if (repo === "." || repo === "..") return undefined;
  const repository = `${owner}/${repo}`;
  const repositoryUrl = `https://github.com/${repository}`;
  return {
    repository,
    repositoryUrl,
    number,
    url: `${repositoryUrl}/pull/${number}`,
    title,
  };
}

const AGENT_STATUS: Record<AgentState, { label: string; title: string }> = {
  working: { label: "agent working", title: "The agent is active." },
  waiting: { label: "agent connected", title: "The agent is waiting for your comments." },
  gone: { label: "agent stopped", title: "The agent's session has ended. Reopen the review from your agent to continue." },
  silent: { label: "agent away", title: "The agent has not been heard of for a while: it is not writing and not running diffroom wait." },
};

function RoundPicker() {
  const review = useReview();
  const location = useLocation();
  const navigate = useNavigate();
  // Aspects differ between rounds, so switching keeps only the page kind.
  const go = (id: string) => navigate(review.link(roundPage(location.pathname), id));
  return (
    <Show when={(review()?.rounds.length ?? 0) > 1 && review()}>
      {(r) => (
        <select class="round-picker" value={r().round.id} onChange={(e) => go(e.currentTarget.value)} title="Rounds of this review">
          <For each={[...r().rounds].reverse()}>{(round) => <option value={round.id}>{roundLabel(round)}</option>}</For>
        </select>
      )}
    </Show>
  );
}

function roundPage(pathname: string) {
  return pathname === "/code" || pathname === "/decisions" ? pathname : "/";
}

export function roundLabel(round: RoundInfo): string {
  const n = (id: string) => Number(id);
  return round.kind === "incremental" ? `Round ${n(round.id)} · since round ${n(round.since!)}` : `Round ${n(round.id)} · whole change`;
}

import { For, Show, createEffect, createResource, createSignal } from "solid-js";
import type { ThreadsState } from "../../core/types.ts";
import { useComments } from "../comments.tsx";
import { useReview } from "../review.tsx";
import { changeItem, draftNote } from "../finalNote.ts";
import { ThreadsInFull } from "./ThreadList.tsx";
import { ChevronRightIcon, XmarkIcon } from "../icons.tsx";
import { describeAnchor } from "../../core/anchor.ts";

// Module-level so that any "Finish review" button can open the one dialog
// rendered by the layout, and a draft survives closing and reopening it.
const [open, setOpen] = createSignal(false);
const [draft, setDraft] = createSignal("");
// The lines the draft was given for the changes asked for in the threads, by `<round>/<thread>/<change>` (see `draftNote`).
const drafted = new Map<string, string>();

/** Opens the "Finish review" dialog. */
export function openFinishDialog() {
  setOpen(true);
}

/**
 * Finishing the review: a large box for the final review note, which goes to
 * the agent with the `finished` event and is saved with the round's threads.
 * The note is optional, and starts as a draft: the changes asked for in the
 * conversations (`Thread.changes`), one line each, kept up to date while the
 * reviewer has not rewritten them. Cmd/Ctrl+Enter finishes, Esc closes. Below the note,
 * a collapsed block holds every thread of the round in full, to look through
 * the discussion while writing the verdict; "Show in the review" closes the
 * dialog (the draft stays) and goes to the thread.
 *
 * The review is finished as a whole, from any round. Opened on a past round,
 * the dialog says so and lists the threads of the latest round, the ones the
 * agent gets; they are only read there, since "Show in the review" would
 * have to leave the round being read.
 */
export function FinishDialog() {
  const comments = useComments();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string>();
  const [edit, setEdit] = createSignal<{ id: number; text: string }>();
  const review = useReview();
  const past = () => !review.isLatest();
  const [latest, { refetch: refetchLatest }] = createResource(
    () => open() && past(),
    async () => (await (await fetch("/api/threads")).json()) as ThreadsState,
  );
  const current = () => {
    const state = past() ? latest() : comments.state();
    return state?.round === review()?.rounds.at(-1)?.id ? state : undefined;
  };
  const threads = () => current()?.threads ?? [];
  const pending = () => current()?.pending ?? [];
  const unanswered = () => threads().filter((t) => t.messages.at(-1)?.author === "user").length;
  const changes = () => threads().reduce((n, t) => n + (t.changes?.length ?? 0), 0);
  createEffect(() => {
    const round = review()?.rounds.at(-1)?.id;
    if (!open() || !round) return;
    // Only the threads of the latest round, once they are here: an empty list would take every drafted line back.
    const list = current()?.threads;
    if (!list) return;
    const items = new Map(list.flatMap((t) => (t.changes ?? []).map((c) => [`${round}/${t.id}/${c.id}`, changeItem(round, t, c)] as const)));
    setDraft((note) => draftNote(note, items, drafted));
  });

  // Closing fades the dialog out, faster than it came in (150ms against 200ms), then takes it away.
  // "Show in the review" takes it away at once: the page moves to a thread under it.
  let backdrop: HTMLDivElement | undefined;
  let dialog: HTMLDivElement | undefined;
  let leaving = false;
  const leave = () => {
    if (leaving) return;
    if (!backdrop || !dialog || matchMedia("(prefers-reduced-motion: reduce)").matches) return setOpen(false);
    leaving = true;
    const timing = { duration: 150, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" as const };
    backdrop.animate({ opacity: [1, 0] }, timing);
    dialog.animate({ opacity: [1, 0], scale: [1, 0.97] }, timing).finished.then(() => {
      leaving = false;
      setOpen(false);
    });
  };
  const close = () => {
    if (!busy()) {
      setEdit(undefined);
      leave();
    }
  };
  const savePending = async (id: number, text: string | null) => {
    const round = current()?.round;
    if (!round || busy()) return;
    setBusy(true);
    setError(undefined);
    try {
      await comments.editPending(round, id, text);
      if (past()) await refetchLatest();
      setEdit(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const finish = async () => {
    const round = current()?.round;
    if (busy() || edit() || !round) return;
    setBusy(true);
    setError(undefined);
    try {
      await comments.finish(draft(), round);
      setDraft("");
      leave();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={open()}>
      <div class="modal-backdrop" ref={backdrop} onClick={close}>
        <div
          ref={dialog}
          class="modal finish-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="finish-title"
          onClick={(e) => e.stopPropagation()}
          // Keep page shortcuts (the Code page's j/k/…) from firing behind the dialog.
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") close();
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void finish();
          }}
        >
          <header class="finish-header">
            <h2
              id="finish-title"
              tabindex="-1"
              ref={(el) => queueMicrotask(() => el.isConnected && el.focus({ preventScroll: true }))}
            >
              {pending().length ? "Pending review" : "Finish review"}
            </h2>
            <button class="icon-button" onClick={close} title="Close (Esc)" aria-label="Close">
              <XmarkIcon />
            </button>
          </header>
          <div class="finish-body">
            <p class="muted finish-summary">
              {threads().length === 0 ? "No conversations" : threads().length === 1 ? "1 conversation" : `${threads().length} conversations`}
              {changes() === 0 ? "" : changes() === 1 ? ", 1 requested change" : `, ${changes()} requested changes`}.
              <Show when={unanswered() > 0}> {unanswered() === 1 ? "1 is" : `${unanswered()} are`} still waiting for an answer.</Show>{" "}
              {pending().length ? "The agent receives these comments and your note together." : "The agent gets your note and closes the server."}
              <Show when={past() && review()}>{(r) => <> You are reading round {r().round.id}; this finishes the whole review, and the conversations are those of the latest round, {r().rounds.at(-1)!.id}.</>}</Show>
            </p>
            <Show when={pending().length > 0}>
              <section class="pending-review-comments" aria-labelledby="pending-comments-title">
                <h3 id="pending-comments-title">{pending().length} {pending().length === 1 ? "comment" : "comments"} to submit</h3>
                <ul role="list" class="pending-review-list">
                  <For each={pending()}>{(item) => (
                    <li>
                      <strong>{describeAnchor(item.anchor)}</strong>
                      <Show when={edit()?.id === item.id && edit()} fallback={
                        <>
                          <p>{item.text}</p>
                          <div class="pending-comment-actions">
                            <button class="button" disabled={busy() || !!edit()} onClick={() => setEdit({ id: item.id, text: item.text })}>Edit</button>
                            <button class="button" disabled={busy() || !!edit()} onClick={() => void savePending(item.id, null)}>Remove</button>
                          </div>
                        </>
                      }>
                        {(editing) => (
                          <>
                            <textarea class="finish-note" aria-label="Edit pending comment" value={editing().text} onInput={(e) => setEdit({ id: item.id, text: e.currentTarget.value })} />
                            <div class="pending-comment-actions">
                              <button class="button" disabled={busy()} onClick={() => setEdit(undefined)}>Cancel edit</button>
                              <button class="button" disabled={busy() || !editing().text.trim()} onClick={() => void savePending(item.id, editing().text)}>Save</button>
                            </div>
                          </>
                        )}
                      </Show>
                    </li>
                  )}</For>
                </ul>
              </section>
            </Show>
            <div class="finish-note-field">
              <label for="final-review-note">Final note <span class="muted">(optional)</span></label>
              <textarea
                id="final-review-note"
                class="finish-note"
                placeholder="What should the agent take away?"
                value={draft()}
                onInput={(e) => setDraft(e.currentTarget.value)}
              />
            </div>
            <Show when={threads().length > 0}>
              <details class="finish-threads">
                <summary>
                  <ChevronRightIcon class="chevron" />
                  {threads().length === 1 ? "Read the conversation" : `Read all ${threads().length} conversations`}
                </summary>
                <ThreadsInFull threads={threads()} onShow={past() ? undefined : () => setOpen(false)} />
              </details>
            </Show>
            <Show when={error()}>
              <p class="error" role="alert">{error()}</p>
            </Show>
          </div>
          <div class="finish-actions">
            <span class="muted finish-hint">
              <kbd>⌘/Ctrl</kbd> <kbd>Enter</kbd> to {pending().length ? "submit" : "finish"}
            </span>
            <button class="button" onClick={close} disabled={busy()}>
              Cancel
            </button>
            <button class="button primary" onClick={() => void finish()} disabled={busy() || !!edit() || !current()}>
              {pending().length ? "Submit review" : "Finish review"}
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}

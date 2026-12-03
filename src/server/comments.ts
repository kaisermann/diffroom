import { renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderMarkdown } from "../core/aspect.ts";
import { applyChangeEdits, hideChanges, readThreadsFile, splitChanges, THREADS_FILE, type ThreadsFile } from "../core/threads.ts";
import type { AgentEvent, Anchor, CommentEvent, Draft, Message, PendingReviewComment, Thread, ThreadsState } from "../core/types.ts";

/** How long after its last `diffroom wait` the agent still counts as connected. */
const AGENT_CONNECTED_MS = 90_000;

/** The UI hears about an answer being written at most this often. */
const DRAFT_INTERVAL_MS = 80;

/**
 * The comment threads of one round plus the queue of events for the agent.
 * The UI adds user messages, `diffroom wait` drains the queue, `diffroom answer` adds
 * agent messages. Threads are saved to the round's `threads.json` on every
 * change and loaded from it on start; questions left without an answer are
 * queued for the agent again.
 *
 * With a streaming answerer (`answerWith`) the comments go to it instead of
 * the queue, and what it has written so far reaches the UI through `draft`.
 * The agent still gets `finished`, the comments the answerer hands back, and
 * all of them once the answerer has given up (`stopAnswering`).
 */
export class Comments {
  private threads: Thread[];
  private nextId: number;
  private queue: AgentEvent[] = [];
  private waiters: Array<(e: AgentEvent) => void> = [];
  private lastWait = 0;
  private expiry: NodeJS.Timeout | null = null;
  private finished = false;
  private note: string | undefined;
  private pending: PendingReviewComment[];
  private submitted: PendingReviewComment[];
  private listeners: Array<() => void> = [];
  private answerer: ((event: CommentEvent) => void) | null = null;
  /** Why the answerer handed back the last comment of a thread, by thread id; until it is answered. */
  private unstreamed = new Map<number, string>();
  private streamingOff: string | undefined;
  /** Answers in progress, by thread: what is written, or what the answerer is doing before it writes. */
  private drafts = new Map<number, { text: string; activity?: string }>();
  /** The threads whose draft the UI has not been told the latest of. */
  private staleDrafts = new Set<number>();
  private draftTimer: NodeJS.Timeout | null = null;
  private draftListeners: Array<(draft: Draft) => void> = [];
  private roundDir: string;

  constructor(roundDir: string) {
    this.roundDir = roundDir;
    const saved = readThreadsFile(roundDir);
    ({ threads: this.threads, nextId: this.nextId, note: this.note } = saved);
    this.pending = saved.pending ?? [];
    this.submitted = saved.submitted ?? [];
    for (const t of this.threads) {
      const last = t.messages.at(-1);
      if (last?.author !== "user") continue;
      const history = t.messages.slice(0, -1).map((m) => ({ author: m.author, text: m.text }));
      this.queue.push({ type: "comment", id: t.id, anchor: t.anchor, text: last.text, history, ...noted(t) });
    }
  }

  onChange(listener: () => void) {
    this.listeners.push(listener);
  }

  onDraft(listener: (draft: Draft) => void) {
    this.draftListeners.push(listener);
  }

  /** From now on comments go to `take` (the streaming answerer), the ones already queued first. */
  answerWith(take: (event: CommentEvent) => void) {
    this.answerer = take;
    const queued = this.queue.filter((e) => e.type === "comment");
    this.queue = this.queue.filter((e) => e.type !== "comment");
    queued.forEach(take);
    this.changed();
  }

  /** The answerer could not answer `event` because of `reason`: the agent's `diffroom wait` gets it. */
  handBack(event: CommentEvent, reason: string) {
    this.unstreamed.set(event.id, reason);
    this.drafts.set(event.id, { text: "" });
    this.emitDraft(event.id);
    this.drafts.delete(event.id);
    this.queueForAgent(event);
    this.changed();
  }

  /** The answerer gave up because of `reason`: from now on every comment goes to the agent's `diffroom wait`. */
  stopAnswering(reason: string) {
    this.answerer = null;
    this.streamingOff = reason;
    this.changed();
  }

  /** What the answerer has written so far in reply to thread `threadId`; empty when it starts over. */
  draft(threadId: number, text: string) {
    // What it was doing stays on show until there are words to show instead.
    this.drafts.set(threadId, text.trim() ? { text } : { text, activity: this.drafts.get(threadId)?.activity });
    this.draftChanged(threadId);
  }

  /** What the answerer is doing before it writes its reply to thread `threadId`: `Reading src/a.ts`. */
  activity(threadId: number, activity: string) {
    this.drafts.set(threadId, { text: this.drafts.get(threadId)?.text ?? "", activity });
    this.draftChanged(threadId);
  }

  private draftChanged(threadId: number) {
    this.staleDrafts.add(threadId);
    this.draftTimer ??= setTimeout(() => {
      this.draftTimer = null;
      for (const id of this.staleDrafts) this.emitDraft(id);
      this.staleDrafts.clear();
    }, DRAFT_INTERVAL_MS);
  }

  /** Everything but the agent's state, which is the server's to tell (see agentWatch.ts). */
  state(): Omit<ThreadsState, "round" | "agent" | "finishTaken"> {
    return {
      threads: this.threads,
      pending: this.pending,
      agentConnected: this.agentConnected(),
      finished: this.finished,
      note: this.note,
      readOnly: false,
      ...(this.unstreamed.size > 0 ? { unstreamed: Object.fromEntries(this.unstreamed) } : {}),
      ...(this.streamingOff ? { streamingOff: this.streamingOff } : {}),
    };
  }

  agentConnected(): boolean {
    return this.answerer !== null || this.agentWaiting();
  }

  /** The agent is in its `diffroom wait` loop, whoever answers the comments. */
  agentWaiting(): boolean {
    return Date.now() - this.lastWait < AGENT_CONNECTED_MS;
  }

  /** When `diffroom wait` was last called; 0 = never. */
  waitedAt(): number {
    return this.lastWait;
  }

  /** A new user comment; starts a thread when `threadId` is absent. */
  comment(text: string, target: { anchor: Anchor } | { threadId: number }): Thread {
    let thread: Thread;
    if ("threadId" in target) {
      const found = this.threads.find((t) => t.id === target.threadId);
      if (!found) throw new HttpError(404, `no thread ${target.threadId}`);
      thread = found;
    } else {
      thread = { id: this.nextId++, anchor: target.anchor, messages: [] };
      this.threads.push(thread);
    }
    const history = thread.messages.map((m) => ({ author: m.author, text: m.text }));
    thread.messages.push(this.message("user", text));
    this.push({ type: "comment", id: thread.id, anchor: thread.anchor, text, history, ...noted(thread) });
    this.save();
    this.changed();
    return thread;
  }

  /** Saves a comment without adding a conversation or notifying the agent. */
  addPending(text: string, target: { anchor: Anchor } | { threadId: number }) {
    let item: PendingReviewComment;
    if ("threadId" in target) {
      const thread = this.threads.find((t) => t.id === target.threadId);
      if (!thread) throw new HttpError(404, `no thread ${target.threadId}`);
      item = { id: this.nextId, anchor: thread.anchor, threadId: thread.id, text };
    } else {
      item = { id: this.nextId, anchor: target.anchor, text };
    }
    const pending = [...this.pending, item];
    this.save({ pending, nextId: item.id + 1 });
    this.pending = pending;
    this.nextId = item.id + 1;
    this.changed();
    return item;
  }

  /** Updates or removes a pending comment without changing its anchor. */
  editPending(id: number, text: string | null) {
    if (!this.pending.some((item) => item.id === id)) throw new HttpError(404, `no pending comment ${id}`);
    const pending = text === null
      ? this.pending.filter((item) => item.id !== id)
      : this.pending.map((item) => item.id === id ? { ...item, text } : item);
    this.save({ pending });
    this.pending = pending;
    this.changed();
  }

  /**
   * The reply to a thread: the agent's (`diffroom answer`) or the answerer's. The
   * `@change` lines it ends with are not part of the answer: they note the
   * changes the thread asks for (see `splitChanges`).
   */
  answer(threadId: number, reply: string): Thread {
    const thread = this.threads.find((t) => t.id === threadId);
    if (!thread) throw new HttpError(404, `no thread ${threadId}`);
    const { text, edits } = splitChanges(reply);
    this.drafts.delete(threadId);
    this.unstreamed.delete(threadId);
    thread.messages.push(this.message("agent", text));
    const changes = applyChangeEdits(thread.changes ?? [], edits);
    if (changes.length > 0) thread.changes = changes;
    else delete thread.changes;
    this.save();
    this.changed();
    return thread;
  }

  /**
   * "Finish review", with the reviewer's final note (saved with the threads).
   * The note is the list of changes to make; the agent also gets what the
   * threads ask for, to warn about the changes the reviewer took out of it.
   */
  finish(note?: string) {
    const finalNote = note?.trim() || undefined;
    const batch = this.pending;
    const submitted = this.submitted.concat(batch);
    this.save({ note: finalNote, pending: [], submitted });
    this.finished = true;
    this.note = finalNote;
    this.submitted = submitted;
    this.pending = [];
    const changes = this.threads.flatMap((t) => (t.changes ?? []).map((c) => ({ thread: t.id, text: c.text })));
    this.push({
      type: "finished",
      ...(this.note ? { note: this.note } : {}),
      ...(changes.length > 0 ? { changes } : {}),
      ...(batch.length > 0 ? { review: { round: path.basename(this.roundDir), comments: batch } } : {}),
    });
    this.changed();
  }

  /**
   * Resolves with the next event, or `timeout` after `timeoutMs` or once
   * `signal` aborts (the `diffroom wait` that asked is gone, so an event handed to
   * it would be lost).
   */
  wait(timeoutMs: number, signal?: AbortSignal): Promise<AgentEvent> {
    this.touchAgent();
    const next = this.queue.shift();
    if (next) return Promise.resolve(next);
    return new Promise((resolve) => {
      const giveUp = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", giveUp);
        this.waiters = this.waiters.filter((w) => w !== waiter);
        resolve({ type: "timeout" });
      };
      const timer = setTimeout(giveUp, timeoutMs);
      const waiter = (e: AgentEvent) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", giveUp);
        resolve(e);
      };
      signal?.addEventListener("abort", giveUp);
      this.waiters.push(waiter);
    });
  }

  /** Puts back an event `wait` returned but could not deliver; it is handed out first. */
  undeliver(event: AgentEvent) {
    if (event.type === "timeout") return;
    const waiter = this.waiters.shift();
    if (waiter) waiter(event);
    else this.queue.unshift(event);
  }

  /** Records agent activity; notifies the UI only when `agentWaiting` flips. */
  private touchAgent() {
    const wasConnected = this.agentWaiting();
    this.lastWait = Date.now();
    if (this.expiry) clearTimeout(this.expiry);
    this.expiry = setTimeout(() => this.changed(), AGENT_CONNECTED_MS + 100);
    this.expiry.unref();
    if (!wasConnected) this.changed();
  }

  private emitDraft(threadId: number) {
    const state = this.drafts.get(threadId);
    const question = this.threads.find((t) => t.id === threadId)?.messages.at(-1);
    if (!state || question?.author !== "user") return; // answered meanwhile
    const text = hideChanges(state.text);
    const written = text.trim() !== "";
    const draft: Draft = {
      thread: threadId,
      question: question.id,
      html: written ? renderMarkdown(text) : "",
      ...(!written && state.activity ? { activity: state.activity } : {}),
    };
    this.draftListeners.forEach((l) => l(draft));
  }

  private push(event: AgentEvent) {
    if (event.type === "comment" && this.answerer) return this.answerer(event);
    this.queueForAgent(event);
  }

  private queueForAgent(event: AgentEvent) {
    const waiter = this.waiters.shift();
    if (waiter) waiter(event);
    else this.queue.push(event);
  }

  private message(author: Message["author"], text: string): Message {
    return { id: this.nextId++, author, text, html: renderMarkdown(text), createdAt: new Date().toISOString() };
  }

  private save(overrides: Partial<ThreadsFile> = {}) {
    const file: ThreadsFile = { nextId: this.nextId, threads: this.threads, note: this.note, pending: this.pending, submitted: this.submitted, ...overrides };
    if (!file.pending?.length) delete file.pending;
    if (!file.submitted?.length) delete file.submitted;
    const target = path.join(this.roundDir, THREADS_FILE);
    const temporary = `${target}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify(file, null, 2) + "\n");
    renameSync(temporary, target);
  }

  private changed() {
    this.listeners.forEach((l) => l());
  }
}

/** The changes a thread has noted so far, for the comment event. */
const noted = (thread: Thread) => (thread.changes ? { changes: thread.changes } : {});

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

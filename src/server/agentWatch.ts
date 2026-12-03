// OpenCode reports whether the session that opened the review is running.
// Otherwise Diffroom infers activity from `wait`, the agent's process and review files.

import { execFile, execFileSync } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import type { AgentState } from "../core/types.ts";

/** Writing one aspect takes a couple of minutes at most; nothing for this long means the agent has stopped. */
export const AGENT_SILENT_MS = 10 * 60_000;

export interface AgentSigns {
  /** The agent has called `diffroom wait` recently. */
  waiting: boolean;
  /** When `diffroom wait` was last called; 0 = never. */
  lastWait: number;
}

type OpenCodeSession = { id: string; running?: boolean; checking?: boolean };
type ReadOpenCodeSession = (id: string) => Promise<boolean | undefined>;

export class AgentWatch {
  private pid: number | undefined;
  private lastWork = 0;
  private now: () => number;
  private alive: (pid: number) => boolean;
  private silentMs: number;
  private openCode?: OpenCodeSession;
  private readOpenCode: ReadOpenCodeSession;

  constructor(opts: {
    pid?: number;
    openCodeSessionID?: string;
    now?: () => number;
    alive?: (pid: number) => boolean;
    silentMs?: number;
    readOpenCode?: ReadOpenCodeSession;
  } = {}) {
    this.now = opts.now ?? Date.now;
    this.alive = opts.alive ?? processAlive;
    this.silentMs = opts.silentMs ?? AGENT_SILENT_MS;
    this.readOpenCode = opts.readOpenCode ?? readOpenCodeSession;
    this.register(opts.pid, opts.openCodeSessionID);
  }

  /** Selects the agent to track when the review opens or reopens. */
  register(pid: number | undefined, openCodeSessionID?: string) {
    this.pid = pid;
    this.openCode = openCodeSessionID && /^ses_[0-9A-Za-z]+$/.test(openCodeSessionID)
      ? { id: openCodeSessionID }
      : undefined;
    this.work();
  }

  /** Refreshes the status of the registered OpenCode session, if any. */
  async refreshOpenCode() {
    const session = this.openCode;
    if (!session || session.checking) return;
    session.checking = true;
    try {
      session.running = await this.readOpenCode(session.id);
    } catch {
      session.running = undefined;
    } finally {
      session.checking = false;
    }
  }

  /** The agent did something other than waiting: wrote a file of the review, answered a comment. */
  work() {
    this.lastWork = this.now();
  }

  /** The agent's process is known and has exited: a fact, where `silent` is a guess. */
  exited(): boolean {
    return this.pid !== undefined && !this.alive(this.pid);
  }

  state(signs: AgentSigns): AgentState {
    if (this.openCode?.running === true) return "working";
    if (signs.waiting) return "waiting";
    if (this.exited()) return "gone";
    if (this.openCode?.running === false) return "silent";
    // It was in its `diffroom wait` loop and left it without doing anything since.
    if (signs.lastWait > this.lastWork) return "silent";
    return this.now() - this.lastWork > this.silentMs ? "silent" : "working";
  }
}

const exec = promisify(execFile);

/** Uses the OpenCode CLI to query the local service with its normal authentication. */
async function readOpenCodeSession(id: string): Promise<boolean | undefined> {
  const { stdout } = await exec("opencode", ["api", "get", "/api/session/active"], { timeout: 1_500 });
  const response: unknown = JSON.parse(stdout);
  if (!response || typeof response !== "object" || !("data" in response)) return undefined;
  const { data } = response;
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  if (!Object.hasOwn(data, id)) return false;
  const status: unknown = (data as Record<string, unknown>)[id];
  if (status && typeof status === "object" && "type" in status && status.type === "running") return true;
  return undefined;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM"; // exists, owned by somebody else
  }
}

const SHELLS = new Set(["sh", "bash", "zsh", "dash", "fish", "ksh"]);
const RUNTIMES = new Set(["node", "bun", "deno"]);

/**
 * The process of the agent (`claude`, `codex`) that runs this command: the
 * nearest ancestor that is the agent's binary, or a JS runtime running it.
 * Undefined when there is none (run by hand, or on a platform without `ps`);
 * the agent's state is then told from its activity alone.
 */
export function findAgentPid(agent: string, from = process.ppid): number | undefined {
  const ps = (pid: number, column: string) => execFileSync("ps", ["-o", `${column}=`, "-p", String(pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    for (let pid = from, depth = 0; pid > 1 && depth < 12; depth++) {
      const name = path.basename(ps(pid, "comm")).replace(/^-/, "");
      if (!SHELLS.has(name)) {
        if (name.includes(agent)) return pid;
        if (RUNTIMES.has(name) && ps(pid, "command").includes(agent)) return pid;
      }
      pid = Number(ps(pid, "ppid"));
    }
  } catch {
    // no `ps`, or the chain ended
  }
  return undefined;
}

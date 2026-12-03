#!/usr/bin/env node
// `mex` CLI: the agent-agnostic side of the skill. See MVP.md, "Agent <-> UI loop".

import { parseArgs } from "node:util";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REVIEWS_DIR, aspectSpecs, currentTarget, listRounds, roundInfo, startReview, type StartResult } from "../core/review.ts";
import { checkAspect } from "../core/aspect.ts";
import { parseDiff } from "../core/diff.ts";
import { checkOverview, prepareHome, publishMap, type Overview } from "../core/overview.ts";
import { issueSource, patchHash, publicationPatch, publishArtifact } from "../core/publication.ts";
import { formatThreads, readThreadsFile } from "../core/threads.ts";
import { MAIN, WORKTREE } from "../core/git.ts";
import { startServer, defaultUiDir, AGENTS, SERVER_INFO_FILE, type ServerInfo } from "../server/index.ts";
import { findAgentPid } from "../server/agentWatch.ts";
import { fetchPullRequest } from "./pullRequest.ts";

const USAGE = `Usage:
  mex pr <url> [--explain | --full-review] [--no-open]
                                            open a GitHub pull request in Changes; no checkout needed
  mex --version                            print the installed build revision
  mex start "<subject>" --target <name> --base <rev|${MAIN}> --head <rev|${WORKTREE}> [--full] [--fresh] [--diff-only | --full-review] [--branch <name>]
                                            start a round of the review of <name>: the whole change, or the changes
                                            since the previous round when there is one (--full: the whole change anyway);
                                            --diff-only: a round without aspects, only the diff to read and ask about;
                                            --base ${MAIN}: main, or master where there is no main
  --full-review                            request Review, Home, and workspace Impact; does not change the Git comparison
  mex start ... --serve [--agent <claude|codex>] [--no-open]
                                            then open the review as \`mex serve\` does, in the same command
  git diff ... | mex start "<subject>"      start a round from a diff on stdin (always reviews the whole change)
  mex start --reuse [--clear]               keep the latest round's diff, refresh aspects.md; --clear also removes aspects/
  mex source --review <dir> --round NN      print the source ID to keep before reading this round's diff.patch
  mex aspect <NN> --review <dir> --round NN --source <id> < text
                                            save an aspect for the source read (its markdown on stdin)
  mex overview <map|impact> --review <dir> --round NN --source <id> < report.json
                                            save an agent report for this round's diff.patch
                                            --replace: intentionally replace published Home content
  mex serve [--review <dir>] [--host H] [--port N] [--no-open] [--foreground] [--idle-timeout <minutes>] [--agent <claude|codex>]
                                            --agent: comments are answered by a headless session of that agent and
                                            shown as they are written (model: $MEX_ANSWER_MODEL, default the agent's
                                            own); \`mex wait\` gets a comment only when that session fails
  mex wait  [--timeout <seconds>]           print the next UI event as JSON (or {"type":"timeout"})
  mex answer <round/id> [text]              reply to the thread from mex wait (text from the argument or stdin)
  mex threads [--round NN]                  print the comments of a round (default: the latest) as markdown
  mex stop  [--review <dir>]
  mex customize                             copy the built-in prompts to .mex/ for editing

Options:
  --aspects <file>   prompt for full rounds (default: .mex/aspects.md in the project, else the built-in one)
  --followup <file>  prompt for incremental rounds (default: .mex/aspects-followup.md, else the built-in one)
  --branch <name>    the branch the change was made on, for the Decisions page (default: the checked-out
                     branch when the round reviews it: the working tree, stdin, or a head that is HEAD)
  --review <dir>     target directory (default: the one \`mex start\` last used, in ./${REVIEWS_DIR})
  --host <addr>      interface to listen on (default: $MEX_HOST, else 127.0.0.1; 0.0.0.0 inside a container)
  --port <n>         port to listen on (default: $MEX_PORT, else a random free one)

The browser is opened with $BROWSER when it is set (VS Code dev containers and Codespaces set it).
`;

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROMPTS = ["aspects.md", "aspects-followup.md"];
const builtinPrompt = (name: string) => path.join(PACKAGE_ROOT, "skills", "mex", name);

async function main(argv: string[]) {
  const [command, ...rest] = argv;
  switch (command) {
    case "pr":
      return pullRequest(rest);
    case "--version":
      console.log(`mex ${(await readFile(path.join(PACKAGE_ROOT, "REVISION"), "utf8").catch(() => "dev")).trim()}`);
      return;
    case "start":
      return start(rest);
    case "source":
      return source(rest);
    case "aspect":
      return aspect(rest);
    case "overview":
      return overview(rest);
    case "serve":
      return serve(rest);
    case "wait":
      return wait(rest);
    case "answer":
      return answer(rest);
    case "stop":
      return stop(rest);
    case "threads":
      return threads(rest);
    case "customize":
      return customize();

    default:
      process.stderr.write(USAGE);
      process.exit(command === undefined || command === "help" ? 0 : 1);
  }
}

async function pullRequest(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowNegative: true,
    allowPositionals: true,
    options: { explain: { type: "boolean" }, "full-review": { type: "boolean" }, open: { type: "boolean", default: true } },
  });
  if (positionals.length !== 1) fail("Usage: mex pr <url> [--explain | --full-review] [--no-open]");
  const pr = await fetchPullRequest(positionals[0]).catch((err) => fail(`mex pr: ${err.message}`));
  const result = await startReview({
    ...pr,
    aspectsFile: defaultPrompt(pr.projectDir, "aspects.md"),
    followupFile: defaultPrompt(pr.projectDir, "aspects-followup.md"),
    diffOnly: !values.explain && !values["full-review"],
  }).catch((err) => fail(`mex pr: ${err.message}`));
  describeStart(result, values["full-review"]);
  const targetDir = path.dirname(result.dir);
  console.log(`Review target: ${targetDir}`);
  process.stdout.write("Review UI: ");
  await serve(["--review", targetDir, ...(values.open ? [] : ["--no-open"])], true);
}

async function start(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowNegative: true, // --no-open
    options: {
      serve: { type: "boolean", default: false },
      agent: { type: "string" },
      open: { type: "boolean", default: true },
      reuse: { type: "boolean", default: false },
      clear: { type: "boolean", default: false },
      full: { type: "boolean", default: false },
      "full-review": { type: "boolean", default: false },
      fresh: { type: "boolean", default: false },
      "diff-only": { type: "boolean", default: false },
      target: { type: "string" },
      base: { type: "string" },
      head: { type: "string" },
      aspects: { type: "string" },
      followup: { type: "string" },
      branch: { type: "string" },
    },
    allowPositionals: true,
  });
  const subject = positionals.join(" ").trim();
  if (!subject && !values.reuse) fail("mex start: subject is required");
  if (values["full-review"] && values["diff-only"]) fail("mex start: choose --full-review or --diff-only");
  if (values.reuse && values["diff-only"]) fail("mex start: --reuse is for writing aspects, it does not go with --diff-only");
  // Checked before the round is made: a round that is then not opened would be reported as unchanged on the next try.
  if (values.agent && !AGENTS[values.agent]) fail(`mex start: --agent is one of ${Object.keys(AGENTS).join(", ")}`);
  if (!values.serve && (values.agent || !values.open)) fail("mex start: --agent and --no-open go with --serve");
  const projectDir = process.cwd();
  const fromGit = Boolean(values.base || values.head);
  const patch = values.reuse || fromGit ? undefined : await readStdin();
  if (!values.reuse && !fromGit && !patch?.trim()) fail("mex start: empty diff on stdin");

  const result = await startReview({
    projectDir,
    subject,
    target: values.target,
    base: values.base,
    head: values.head,
    patch,
    aspectsFile: values.aspects ?? defaultPrompt(projectDir, "aspects.md"),
    followupFile: values.followup ?? defaultPrompt(projectDir, "aspects-followup.md"),
    full: values.full,
    fresh: values.fresh,
    diffOnly: values["diff-only"],
    reuse: values.reuse,
    branch: values.branch,
    clear: values.clear,
  }).catch((err) => fail(`mex start: ${err.message}`));
  describeStart(result, values["full-review"]);
  if (!values.serve) return;
  // The URL comes last, so it is the line the agent reports to the user.
  process.stdout.write("Review UI: ");
  await serve(["--review", path.dirname(result.dir), ...(values.agent ? ["--agent", values.agent] : []), ...(values.open ? [] : ["--no-open"])], values["full-review"]);
}

/** What `mex start` made, for the agent: the kind of round and what there is to write. */
function describeStart(result: StartResult, fullReview = false) {
  const { dir, round } = result;
  const source = issueSource(dir);
  console.log(`Review directory: ${dir}`);
  console.log(`Publication source: ${source}`);
  if (fullReview) {
    prepareHome(dir, source, round.subject);
    console.log("Requested outputs: Review, Home, Impact");
  }
  if (result.unchanged) {
    if (fullReview) {
      console.log(`Unchanged: using round ${round.id} and keeping its discussion.`);
      describeAspects(result, result.aspects.filter(({ file }) => !existsSync(path.join(dir, "aspects", file))));
      return;
    }
    console.log(`Unchanged: nothing changed since round ${round.id}. Do not write aspects; opened again (\`--serve\` here, or \`mex serve\`), it comes back with its discussion.`);
    return;
  }
  if (round.kind === "incremental") {
    console.log(`Round ${round.id}: incremental, reviews the changes since round ${round.since} (diff.patch); the whole change is in full.patch.`);
    console.log(`The previous round's discussion and summaries: ${path.join(dir, "previous.md")}`);
    if (round.rebased) {
      console.log("The base of the change moved since then (a rebase, a merge of the base branch, a new commit under it): diff.patch leaves out what came with the new base.");
      if (round.rebased.conflicts.length > 0) {
        console.log(`Carrying the change over to the new base conflicted in ${round.rebased.conflicts.join(", ")}: where such a file has conflict markers in the removed lines`);
        console.log(`of diff.patch, they are the conflict as git left it (between the round ${round.since} version and the new base), and the added lines are how it was resolved.`);
      }
    }
  } else {
    console.log(`Round ${round.id}: reviews the whole change.`);
    if (result.baseNotCarriedOver) {
      console.log("The base of the change moved since the previous round and git could not tell its changes from the work of this round,");
      console.log("so this is not a follow-up round. The usual cause is a git older than 2.40; otherwise the previous round's commits are gone.");
    }
  }
  if (round.diffOnly) {
    console.log("Diff only: this round has no aspects. Write nothing; once it is open (`--serve` here, or `mex serve`), wait for comments.");
    return;
  }
  describeAspects(result, result.aspects);
}

function describeAspects(result: StartResult, aspects: StartResult["aspects"]) {
  if (!aspects.length) return;
  console.log(`Prompt file: ${path.join(result.dir, "aspects.md")}`);
  console.log("Aspects to write, each saved with `mex aspect NN --review <target> --round NN --source <id>`:");
  for (const a of aspects) console.log(`  ${a.file}  # ${a.question}`);
}

function defaultPrompt(projectDir: string, name: string): string {
  const local = path.join(projectDir, ".mex", name);
  return existsSync(local) ? local : builtinPrompt(name);
}

async function customize() {
  const copied: string[] = [];
  for (const name of PROMPTS) {
    const target = path.join(process.cwd(), ".mex", name);
    if (existsSync(target)) continue;
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(builtinPrompt(name), target);
    copied.push(target);
  }
  if (copied.length === 0) fail(`mex customize: ${PROMPTS.map((n) => path.join(".mex", n)).join(" and ")} already exist`);
  for (const file of copied) console.log(`Prompt file: ${file}`);
}

const roundOptions = { review: { type: "string" }, round: { type: "string" } } as const;
const publicationOptions = { ...roundOptions, source: { type: "string" } } as const;

/** Resolves the explicitly named round, independently of the current review. */
function publicationDir(command: string, values: { review?: string; round?: string }): string {
  if (!values.review || !values.round) fail(`mex ${command}: --review and --round are required`);
  const dir = reviewDir(values.review);
  const round = values.round.padStart(2, "0");
  if (!listRounds(dir).includes(round)) fail(`mex ${command}: no round ${round} in ${dir}`);
  return path.join(dir, round);
}

function source(args: string[]) {
  const { values } = parseArgs({ args, options: roundOptions });
  console.log(issueSource(publicationDir("source", values)));
}

/** Saves validated aspect markdown to the round the producer read. */
async function aspect(args: string[]) {
  const { values, positionals } = parseArgs({ args, options: publicationOptions, allowPositionals: true });
  const [name] = positionals;
  if (!name || positionals.length > 1) fail("mex aspect: the aspect number is required, its text goes to stdin");
  if (!values.source) fail("mex aspect: --source is required (keep the publication source from before reading the patch)");
  const roundDir = publicationDir("aspect", values);
  const source = await readStdin();
  publicationPatch(roundDir, values.source);
  const specs = aspectSpecs(await readFile(path.join(roundDir, "aspects.md"), "utf8").catch(() => ""));
  const wanted = name.replace(/\.md$/, "");
  const spec = /^\d+$/.test(wanted) ? specs[Number(wanted) - 1] : specs.find((s) => s.file === `${wanted}.md`);
  if (!spec) fail(`mex aspect: round ${path.basename(roundDir)} has no aspect ${name}; its aspects are:\n${specs.map((s) => `  ${s.file}`).join("\n")}`);
  if (!source.trim()) fail("mex aspect: empty text on stdin");
  const problems = checkAspect(source);
  if (problems.length > 0) {
    fail(`mex aspect: ${spec.file} was not saved. Fix this and run the command again:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  }
  const target = path.join(roundDir, "aspects", spec.file);
  publishArtifact(roundDir, values.source, target, source.endsWith("\n") ? source : source + "\n");
  console.log(`mex: saved ${target}`);
}

async function threads(args: string[]) {
  const { values } = parseArgs({ args, options: { review: { type: "string" }, round: { type: "string" } } });
  const dir = reviewDir(values.review);
  const round = values.round?.padStart(2, "0") ?? listRounds(dir).at(-1);
  if (!round || !existsSync(path.join(dir, round))) fail(`mex threads: no round ${values.round ?? ""} in ${dir}`);
  const file = readThreadsFile(path.join(dir, round));
  process.stdout.write(formatThreads(round, file.threads, file.note, file.submitted));
}

async function overview(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    options: { ...publicationOptions, replace: { type: "boolean" } },
    allowPositionals: true,
  });
  const [kind] = positionals;
  if (positionals.length !== 1 || (kind !== "map" && kind !== "impact") || !values.source) {
    fail("Usage: mex overview <map|impact> --review <dir> --round NN --source <id> < report.json");
  }
  if (values.replace && kind !== "map") fail("mex overview: --replace is only for Home maps");
  const roundDir = publicationDir("overview", values);
  const source = await readStdin();
  const patch = publicationPatch(roundDir, values.source);
  const hash = patchHash(patch);
  const files = new Set(parseDiff(patch.toString("utf8")).map((file) => file.path));
  const target = path.join(roundDir, `${kind}.json`);
  if (kind === "map") {
    const map = requireReport(checkOverview("map", source, hash, files));
    publishMap(roundDir, values.source, source, map, hash, files, values.replace ?? false);
  } else {
    requireReport(checkOverview("impact", source, hash, files));
    publishArtifact(roundDir, values.source, target, source);
  }
  console.log(`mex: saved ${target}`);
}

function requireReport<T>(result: Overview<T>): T {
  if (result.status === "stale") fail("mex overview: patch hash does not match the round's diff.patch");
  if (result.status !== "ready") fail("mex overview: invalid report shape or evidence file outside this round's diff.patch");
  return result.content;
}

/** The target directory: `--review`, else the one `mex start` last worked on. */
function reviewDir(review: string | undefined): string {
  if (review) return path.resolve(review);
  const dir = currentTarget(process.cwd());
  if (!dir) fail(`mex: no review in ${REVIEWS_DIR} (run \`mex start\` first)`);
  return dir;
}

async function serve(args: string[], openChanges = false) {
  const { values } = parseArgs({
    args,
    allowNegative: true, // --no-open
    options: {
      review: { type: "string" },
      host: { type: "string", default: process.env.MEX_HOST || "127.0.0.1" },
      port: { type: "string", default: process.env.MEX_PORT || "0" },
      open: { type: "boolean", default: true },
      foreground: { type: "boolean", default: false },
      "idle-timeout": { type: "string", default: "30" },
      agent: { type: "string" },
      "agent-pid": { type: "string" }, // internal: passed to the background server
    },
  });
  const dir = reviewDir(values.review);
  if (!existsSync(dir)) fail(`mex serve: ${dir} does not exist (run \`mex start\` first)`);
  if (values.agent && !AGENTS[values.agent]) fail(`mex serve: --agent is one of ${Object.keys(AGENTS).join(", ")}`);
  const open = values.open;
  const page = (url: string) => openChanges ? `${url}code` : startPage(dir, url);

  if (values.foreground) {
    const info = await startServer({
      reviewDir: dir,
      port: Number(values.port),
      host: values.host,
      uiDir: defaultUiDir(),
      idleTimeoutMs: Number(values["idle-timeout"]) * 60_000,
      agent: values.agent,
      agentPid: Number(values["agent-pid"]) || undefined,
    });
    console.log(`mex: serving ${dir} at ${page(info.url)}`);
    if (open) openBrowser(page(info.url));
    return;
  }

  // Background mode: a running server for this review is reused.
  const agentPid = values.agent ? findAgentPid(values.agent) : undefined;
  const existing = await readServerInfo(dir);
  if (existing) {
    // The review may have been left by another session of the agent: this one runs it now.
    await fetch(`${existing.url}api/agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pid: agentPid }),
    }).catch(() => {});
    console.log(page(existing.url));
    if (open) openBrowser(page(existing.url));
    return;
  }
  const childArgs = [
    "serve", "--foreground", "--no-open",
    "--review", dir,
    "--host", values.host,
    "--port", values.port,
    "--idle-timeout", values["idle-timeout"],
    ...(values.agent ? ["--agent", values.agent] : []),
    ...(agentPid ? ["--agent-pid", String(agentPid)] : []),
  ];
  const child = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), ...childArgs], {
    detached: true,
    stdio: "ignore",
  });
  child.unref();
  const info = await waitFor(() => readServerInfo(dir), 10_000);
  if (!info) fail("mex serve: server did not start");
  console.log(page(info.url));
  if (open) openBrowser(page(info.url));
}

/** Where the review opens: a diff-only round has nothing on the main page, so it opens on its diff. */
function startPage(dir: string, url: string): string {
  const round = listRounds(dir).at(-1);
  return round && roundInfo(dir, round).diffOnly ? `${url}code` : url;
}

async function stop(args: string[]) {
  const { values } = parseArgs({ args, options: { review: { type: "string" } } });
  const info = await readServerInfo(reviewDir(values.review));
  if (!info) return console.log("mex: no server running");
  try {
    process.kill(info.pid, "SIGTERM");
    console.log(`mex: stopped server ${info.url}`);
  } catch {
    console.log("mex: server already gone");
  }
}

async function wait(args: string[]) {
  const { values } = parseArgs({
    args,
    options: { review: { type: "string" }, timeout: { type: "string", default: "50" } },
  });
  const info = await requireServer(values.review);
  const res = await fetch(`${info.url}api/wait?timeout=${Number(values.timeout) * 1000}`);
  const event = await res.json();
  if (event.type === "comment") {
    const { round, id, ...comment } = event;
    console.log(JSON.stringify({ ...comment, id: `${round}/${id}` }));
  } else console.log(JSON.stringify(event));
}

async function answer(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    options: { review: { type: "string" } },
    allowPositionals: true,
  });
  const [thread, ...rest] = positionals;
  const ref = thread?.match(/^(\d+)\/(\d+)$/);
  if (!ref) fail("mex answer: use the round/id from mex wait");
  const [, round, id] = ref;
  const text = rest.length > 0 ? rest.join(" ") : await readStdin();
  if (!text.trim()) fail("mex answer: empty text");
  const info = await requireServer(values.review);
  const res = await fetch(`${info.url}api/threads/${id}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, round }),
  });
  if (!res.ok) fail(`mex answer: ${(await res.json()).error ?? res.status}`);
  console.log(`mex: answered thread ${thread}`);
}

async function requireServer(review: string | undefined): Promise<ServerInfo> {
  const info = await readServerInfo(reviewDir(review));
  if (!info) fail("mex: no server running (run `mex serve` first)");
  return info;
}

async function readServerInfo(reviewDir: string): Promise<ServerInfo | null> {
  const file = path.join(reviewDir, SERVER_INFO_FILE);
  if (!existsSync(file)) return null;
  const info: ServerInfo = JSON.parse(await readFile(file, "utf8"));
  try {
    process.kill(info.pid, 0); // alive?
    return info;
  } catch {
    return null; // stale file from a crashed server
  }
}

async function waitFor<T>(probe: () => Promise<T | null>, timeoutMs: number): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const v = await probe();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

/**
 * Best effort: the URL is printed anyway. `$BROWSER` comes first because in a
 * VS Code dev container or Codespaces it is a helper that opens the page on the
 * host (through the forwarded port), while `xdg-open` is usually not installed.
 */
function openBrowser(url: string) {
  const cmd = process.env.BROWSER
    || (process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open");
  const child = spawn(cmd, [url], { stdio: "ignore", detached: true, shell: process.platform === "win32" });
  child.on("error", () => {}); // no opener (e.g. a container without xdg-open): not an error of `mex serve`
  child.unref();
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

main(process.argv.slice(2)).catch((err) => fail(String(err?.stack ?? err)));

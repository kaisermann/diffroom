import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, publicationArgs, test } from "./fixtures.ts";

const cli = path.resolve("dist/cli.js");
const patch = (text: string) => `diff --git a/file.txt b/file.txt\nnew file mode 100644\n--- /dev/null\n+++ b/file.txt\n@@ -0,0 +1 @@\n+${text}\n`;
const aspect = "# Question\n\nA delayed explanation.\n\n---\n\nDetails.\n";

test("late aspects stay in their historical round and cannot write to recreated or different rounds", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "mex-publication-"));
  const run = (args: string[], input?: string) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, input, encoding: "utf8" });
  const start = (target: string, text: string, ...options: string[]) => {
    const result = run(["start", "Publication", "--target", target, ...options], patch(text));
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.match(/^Publication source: (.+)$/m)![1];
  };
  const dir = path.join(cwd, ".mex", "reviews", "publication");
  const other = path.join(cwd, ".mex", "reviews", "other");
  const save = (target: string, round: string, source: string) =>
    run(["aspect", "01", "--review", target, "--round", round, "--source", source], aspect);
  const files = (target: string, round: string) => readdir(path.join(target, round, "aspects"));
  try {
    const source = start("publication", "same");
    start("publication", "same", "--full");
    start("other", "same");

    expect(run(["aspect", "01", "--review", dir], aspect).status).toBe(1);
    expect(save(dir, "02", source).status).toBe(1);
    expect(save(other, "01", source).status).toBe(1);
    expect(await files(dir, "02")).toEqual([]);
    expect(await files(other, "01")).toEqual([]);
    const late = save(dir, "01", source);
    expect(late.status, late.stderr).toBe(0);
    const [saved] = await files(dir, "01");
    expect(await readFile(path.join(dir, "01", "aspects", saved), "utf8")).toBe(aspect);

    const replacement = start("publication", "same", "--fresh");
    expect(replacement.split(":")[1]).toBe(source.split(":")[1]);
    expect(save(dir, "01", source).status).toBe(1);
    expect(await files(dir, "01")).toEqual([]);
    const current = save(dir, "01", replacement);
    expect(current.status, current.stderr).toBe(0);
  } finally {
    await rm(cwd, { force: true, recursive: true });
  }
});

test("a stale Home snapshot cannot erase either independently completed section", async ({ mex }) => {
  const target = ["--review", mex.dir, "--round", "02"];
  const issued = spawnSync(process.execPath, [cli, "source", ...target], { encoding: "utf8" });
  expect(issued.status, issued.stderr).toBe(0);
  const source = issued.stdout.trim();
  const hash = source.split(":")[1];
  const write = (sections: unknown[], ...options: string[]) =>
    spawnSync(process.execPath, [cli, "overview", "map", ...target, "--source", source, ...options], {
      input: JSON.stringify({ patch: hash, content: { title: "Notebook", sections } }),
      encoding: "utf8",
    });
  const report = () => readFile(path.join(mex.dir, "02", "map.json"), "utf8");
  const pending = (title: string) => ({ title, kind: "pending" });
  const completed = (title: string) => ({ title, kind: "concept-map", nodes: [{ name: title, changed: false }] });
  const outline = [pending("First"), pending("Second")];
  const complete = [completed("First"), completed("Second")];
  const snapshots = [[complete[0], outline[1]], [outline[0], complete[1]]];
  for (const [first, second] of [snapshots, [...snapshots].reverse()]) {
    expect(write(outline, "--replace").status).toBe(0);
    expect(write(first).status).toBe(0);
    const saved = await report();
    const rejected = write(second);
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain("would replace completed content");
    expect(await report()).toBe(saved);
    expect(write(complete).status).toBe(0);
    expect(JSON.parse(await report()).content.sections).toEqual(complete);
  }

  const repeated = [complete[0], complete[0]];
  const replaced = write(repeated, "--replace");
  expect(replaced.status, replaced.stderr).toBe(0);
  const saved = await report();
  expect(write([complete[0]]).status).toBe(1);
  expect(await report()).toBe(saved);
});

test("overlapping standalone Home saves cannot remove findings added by another save", async ({ mex }) => {
  const args = publicationArgs(mex.dir);
  const hash = args.at(-1)!.split(":")[1];
  const primary = { title: "Context", nodes: [{ name: "Context", changed: false }] };
  const finding = { note: "Cancellation test", file: "src/api/orders.ts" };
  const write = (content: unknown, ...options: string[]) =>
    spawnSync(process.execPath, [cli, "overview", "map", ...args, ...options], {
      input: JSON.stringify({ patch: hash, content }), encoding: "utf8",
    });
  const report = () => readFile(path.join(mex.dir, "02", "map.json"), "utf8");
  expect(write(primary, "--replace").status).toBe(0);
  expect(write({ ...primary, other: [finding] }).status).toBe(0);
  const saved = await report();
  for (const content of [primary, { ...primary, title: "Another map", other: [finding] }]) {
    const rejected = write(content);
    expect(rejected.status).toBe(1);
    expect(rejected.stderr).toContain("would replace completed content");
    expect(await report()).toBe(saved);
  }
  expect(write(primary, "--replace").status).toBe(0);
  expect(JSON.parse(await report()).content).toEqual(primary);
});

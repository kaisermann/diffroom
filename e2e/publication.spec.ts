import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

const cli = path.resolve("dist/cli.js");
const patch = (text: string) => `diff --git a/file.txt b/file.txt\nnew file mode 100644\n--- /dev/null\n+++ b/file.txt\n@@ -0,0 +1 @@\n+${text}\n`;
const aspect = "# Question\n\nA delayed explanation.\n\n---\n\nDetails.\n";

test("late aspects stay in their historical round and cannot write to recreated or different rounds", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "diffroom-publication-"));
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

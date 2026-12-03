import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

test("full review opens Changes, publishes written Review, and resumes the same round", async ({ page }) => {
  const cwd = await mkdtemp(path.join(tmpdir(), "diffroom-full-review-"));
  const cli = path.resolve("dist/cli.js");
  const patch = "diff --git a/file.txt b/file.txt\nnew file mode 100644\n--- /dev/null\n+++ b/file.txt\n@@ -0,0 +1 @@\n+example\n";
  const run = (args: string[], input?: string) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, input, encoding: "utf8" });
  const target = path.join(cwd, ".mex", "reviews", "example");
  const round = path.join(target, "01");
  const start = ["start", "Example change", "--target", "example"];
  try {
    const plain = run([...start, "--diff-only"], patch);
    expect(plain.status, plain.stderr).toBe(0);
    expect(plain.stdout).not.toContain("Aspects to write");

    const full = run([...start, "--full-review", "--serve", "--no-open"], patch);
    expect(full.status, full.stderr).toBe(0);
    expect(full.stdout).toContain("Aspects to write");
    const files = await readdir(round);
    expect(files).not.toContain("map.json");
    expect(files).not.toContain("impact.json");
    const url = full.stdout.match(/^Review UI: (http:\/\/.+\/code)$/m)![1];
    await page.goto(url);
    await expect(page.locator("section.diff[data-path='file.txt']")).toBeVisible();
    await expect(page.locator(".topbar-nav a")).toHaveText([/^Review/, /^Changes/]);

    const source = full.stdout.match(/^Publication source: (.+)$/m)![1];
    const finished = "# What changed?\n\nThis round adds the sample file.\n\n---\n\n@diff file.txt\n";
    const saved = run(["aspect", "01", "--review", target, "--round", "01", "--source", source], finished);
    expect(saved.status, saved.stderr).toBe(0);
    await page.getByRole("link", { name: /^Review/ }).click();
    await expect(page.getByText("This round adds the sample file.")).toBeVisible();

    const resumed = run([...start, "--full-review"], patch);
    expect(resumed.status, resumed.stderr).toBe(0);
    expect(resumed.stdout).toContain("Unchanged: using round 01");
    expect(resumed.stdout).toContain("Aspects to write");
    const [file] = await readdir(path.join(round, "aspects"));
    expect(await readFile(path.join(round, "aspects", file), "utf8")).toBe(finished);
  } finally {
    run(["stop", "--review", target]);
    await rm(cwd, { force: true, recursive: true });
  }
});

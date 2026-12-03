import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

test("full review opens Changes with a Home draft and resumes the same round", async ({ page }) => {
  const cwd = await mkdtemp(path.join(tmpdir(), "mex-full-review-"));
  const cli = path.resolve("dist/cli.js");
  const patch = "diff --git a/file.txt b/file.txt\nnew file mode 100644\n--- /dev/null\n+++ b/file.txt\n@@ -0,0 +1 @@\n+example\n";
  const run = (args: string[], input?: string) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, input, encoding: "utf8" });
  const target = path.join(cwd, ".mex", "reviews", "example");
  const start = ["start", "Example change", "--target", "example"];
  try {
    const plain = run([...start, "--diff-only"], patch);
    expect(plain.status, plain.stderr).toBe(0);
    expect(plain.stdout).not.toContain("Requested outputs");
    expect(await readdir(path.join(target, "01"))).not.toContain("map.json");

    const full = run([...start, "--full-review", "--serve", "--no-open"], patch);
    expect(full.status, full.stderr).toBe(0);
    expect(full.stdout).toContain("Requested outputs: Review, Home, Impact");
    expect(full.stdout).toContain("Aspects to write");
    const url = full.stdout.match(/^Review UI: (http:\/\/.+\/code)$/m)![1];
    await page.goto(url);
    await expect(page.locator("section.diff[data-path='file.txt']")).toBeVisible();
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await expect(page.getByText("Draft · Sections will appear here as they’re ready.")).toBeVisible();
    await expect(page.getByText("Being written", { exact: true })).toBeVisible();
    await expect(page.getByText(/Where edits landed|Files outside the map/)).toHaveCount(0);

    const source = full.stdout.match(/^Publication source: (.+)$/m)![1];
    const finished = JSON.stringify({
      patch: source.split(":")[1],
      content: { title: "Adds the sample file", nodes: [{ name: "Sample file", changed: true, file: "file.txt" }] },
    });
    const saved = run(["overview", "map", "--review", target, "--round", "01", "--source", source], finished);
    expect(saved.status, saved.stderr).toBe(0);
    await expect(page.getByRole("heading", { name: "Adds the sample file" })).toBeVisible();
    await expect(page.getByText("Being written", { exact: true })).toHaveCount(0);

    const impact = run(["overview", "impact", "--review", target, "--round", "01", "--source", source], JSON.stringify({
      patch: source.split(":")[1],
      content: { searched: ["Example files"], relationships: [], unchecked: [] },
    }));
    expect(impact.status, impact.stderr).toBe(0);
    await page.getByRole("link", { name: "Impact", exact: true }).click();
    await expect(page.getByText("No relationships found in the sources searched.")).toBeVisible();

    const resumed = run([...start, "--full-review"], patch);
    expect(resumed.status, resumed.stderr).toBe(0);
    expect(resumed.stdout).toContain("Unchanged: using round 01");
    expect(resumed.stdout).toContain("Aspects to write");
    expect(await readFile(path.join(target, "01", "map.json"), "utf8")).toBe(finished);
  } finally {
    run(["stop", "--review", target]);
    await rm(cwd, { force: true, recursive: true });
  }
});

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, publicationArgs, test } from "./fixtures.ts";

test("Home links to the round delta and an unwritten round points to the notebook and Changes", async ({ page, mex }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${mex.url}home`);
  await expect(page.getByRole("heading", { name: "Confirm before cancelling an order" })).toBeVisible();
  await expect(page.getByText("now returns yes/no")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole("region", { name: "Where the warning comes from" }).getByRole("link", { name: "OrderRow.tsx patch" }).click();
  await expect(page).toHaveURL(/\/code\?round=02&diff=round#file-/);
  await expect(page.getByRole("button", { name: "Since round 1" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".file-sidebar .tree-file")).toHaveCount(2);

  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.locator(".round-picker").selectOption("01");
  await expect(page).toHaveURL(`${mex.url}home?round=01`);
  await expect(page.getByRole("heading", { name: "No notebook for this round yet" })).toBeVisible();
  await expect(page.getByText("Ask your review agent to map what changed", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: /View \d+ files in Changes/ })).toHaveAttribute("href", "/code?round=01");
  await expect(page.locator(".overview-footprint")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Confirm before cancelling an order" })).toHaveCount(0);
});

test("the Home replay shows why the same action can end differently", async ({ page, mex }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto(`${mex.url}home`);
  const replay = page.getByRole("region", { name: "What if the payment arrives before you confirm?" });
  const state = replay.getByRole("status");
  const screen = state.getByRole("figure");
  await expect(screen).toContainText("Order #42 · Sketch");
  await expect(screen).toContainText("Cancel order 42?");
  const choices = replay.getByRole("group", { name: "Choose when the payment arrives" });
  const ordinary = choices.getByRole("radio", { name: "No payment before confirmation" });
  const paid = choices.getByRole("radio", { name: "Payment arrives during confirmation" });
  expect((await choices.boundingBox())!.y).toBeLessThan((await state.boundingBox())!.y);
  const advance = replay.getByRole("button", { name: /^(Next:|Start over)/ });
  await expect(advance).toHaveAccessibleName("Next: Confirm cancellation");
  await ordinary.focus();
  await page.keyboard.press("Tab");
  await expect(advance).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(advance).toBeFocused();
  await expect(advance).toHaveAccessibleName("Start over");
  await expect(screen).toContainText("Cancelled");
  await expect(state).toContainText("API returns true");

  await ordinary.focus();
  await page.keyboard.press("ArrowRight");
  await expect(paid).toBeChecked();
  await expect(state).toContainText("matches zero rows");
  await replay.getByRole("button", { name: "Payment arrives", exact: true }).click();
  await expect(screen).toContainText("Pending");
  await expect(screen).toContainText("Cancel order 42?");
  await expect(state).toContainText("Paid in the database");
  const confirm = replay.getByRole("button", { name: "Confirm cancellation", exact: true });
  await confirm.focus();
  await page.keyboard.press("Enter");
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAttribute("aria-current", "step");
  await expect(state).toContainText("This order can no longer be cancelled");
  await expect(state).toContainText("matches zero rows");

  const report = JSON.parse(await readFile(path.join(mex.dir, "02", "map.json"), "utf8"));
  const publish = () => spawnSync(
    process.execPath,
    [path.resolve("dist/cli.js"), "overview", "map", ...publicationArgs(mex.dir), "--replace"],
    { input: JSON.stringify(report), encoding: "utf8" },
  );
  const payment = report.content.sections[0].cases[1].steps[1];
  const files = payment.files;
  const fields = payment.visible.fields;
  payment.visible.fields = [];
  expect(publish().status).toBe(1);
  payment.visible.fields = fields;
  payment.files = ["outside-the-patch.ts"];
  expect(publish().status).toBe(1);
  payment.files = files;
  report.content.sections.push({ kind: "pending", title: "Where refunds are handled" });
  const published = publish();
  expect(published.status, published.stderr).toBe(0);
  await expect(page.getByRole("heading", { name: "Where refunds are handled" })).toBeVisible();
  await expect(paid).toBeChecked();
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAttribute("aria-current", "step");
  await expect(state).toContainText("matches zero rows");
  await expect(advance).toHaveAccessibleName("Next: Dismiss warning");
  await advance.click();
  await expect(screen).toContainText("Paid");
  await expect(screen).not.toContainText("This order can no longer be cancelled");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await replay.getByRole("link", { name: "src/api/orders.ts patch" }).click();
  await expect(page).toHaveURL(/\/code\?round=02&diff=round#file-src:2Fapi:2Forders.ts$/);
});

test("Home distinguishes a saved notebook that is invalid from one describing an earlier patch", async ({ page, mex }) => {
  const report = path.join(mex.dir, "02", "map.json");
  await writeFile(report, "{");
  await page.goto(`${mex.url}home`);
  await expect(page.getByRole("heading", { name: "The saved notebook could not be read" })).toBeVisible();
  await expect(page.locator(".overview-footprint")).toHaveCount(0);

  await writeFile(report, JSON.stringify({ patch: "earlier-patch", content: { title: "Earlier notebook" } }));
  await expect(page.getByRole("heading", { name: "The saved notebook describes an earlier patch" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View 2 files in Changes" })).toBeVisible();
  await expect(page.locator(".overview-footprint")).toHaveCount(0);
});

test("notebook sections arrive during review without stealing focus or losing a comment draft", async ({ page, mex }) => {
  const file = "src/ui/OrderRow.tsx";
  const args = publicationArgs(mex.dir);
  const patch = createHash("sha256").update(await readFile(path.join(mex.dir, "02", "diff.patch"))).digest("hex");
  const publish = (sections: unknown[], ...options: string[]) => {
    const saved = spawnSync(
      process.execPath,
      [path.resolve("dist/cli.js"), "overview", "map", ...args, ...options],
      { input: JSON.stringify({ patch, content: { title: "Cancellation notebook", sections } }), encoding: "utf8" },
    );
    expect(saved.status, saved.stderr).toBe(0);
  };
  const cancellation = { kind: "pending", title: "Cancellation example" };
  const lifecycle = { kind: "pending", title: "Order states" };
  const example = {
    ...cancellation,
    kind: "example",
    prompt: "Choose a response",
    cases: [
      { label: "Confirm", result: "Send the request", steps: ["Call the API."], files: [file] },
      { label: "Decline", result: "No request sent", steps: ["Stop at confirmation."], files: [file] },
    ],
  };
  publish([cancellation, lifecycle], "--replace");
  await page.goto(`${mex.url}home`);
  const home = page.getByRole("link", { name: "Home", exact: true });
  const draft = page.getByText("Draft · Sections will appear here as they’re ready.");
  await expect(draft).toBeVisible();
  await expect(page.getByText("Being written", { exact: true })).toHaveCount(2);
  await page.getByRole("link", { name: "View 2 files in Changes" }).click();
  const diff = page.locator(`section.diff[data-path="${file}"]`);
  await diff.getByRole("button", { name: "Comment on file" }).click();
  const composer = diff.locator(".file-threads textarea");
  await composer.fill("Keep this draft while the notebook loads.");
  await expect(home).not.toContainText("New");

  publish([example, lifecycle]);
  await expect(home).toContainText("New");
  await expect(page).toHaveTitle(/^New in Home/);
  await expect(page).toHaveURL(/\/code\?/);
  await expect(composer).toHaveValue("Keep this draft while the notebook loads.");
  await expect(composer).toBeFocused();
  await home.click();
  await expect(home).not.toContainText("New");
  await expect(page).not.toHaveTitle(/^New in Home/);
  await expect(draft).toBeVisible();
  await expect(page.getByText("Being written", { exact: true })).toHaveCount(1);
  const decline = page.getByRole("radio", { name: "Decline" });
  await decline.check();

  publish([example, {
    ...lifecycle,
    kind: "diagram",
    mermaid: { source: "stateDiagram-v2\nPending --> Cancelled", description: "Pending can become cancelled.", files: [file] },
  }]);
  await expect(page.getByRole("img", { name: "Pending can become cancelled." })).toBeVisible();
  await expect(draft).toHaveCount(0);
  await expect(decline).toBeChecked();
  await expect(home).not.toContainText("New");
});

test("an explicit Impact report loads live and a mismatched report cannot overwrite it", async ({ page, mex }) => {
  await page.goto(`${mex.url}impact`);
  await expect(page.getByRole("heading", { name: "Workspace search not run" })).toBeVisible();
  const args = publicationArgs(mex.dir);
  const patch = createHash("sha256").update(await readFile(path.join(mex.dir, "02", "diff.patch"))).digest("hex");
  const content = {
    searched: ["orders-service at the sample revision"],
    relationships: [],
    unchecked: ["Partner clients; source unavailable."],
  };
  const write = (hash: string) => spawnSync(
    process.execPath,
    [path.resolve("dist/cli.js"), "overview", "impact", ...args],
    { input: JSON.stringify({ patch: hash, content }), encoding: "utf8" },
  );
  const accepted = write(patch);
  expect(accepted.status, accepted.stderr).toBe(0);
  await expect(page.getByText("No relationships found in the sources searched.")).toBeVisible();
  await expect(page.getByText("Partner clients; source unavailable.")).toBeVisible();
  const rejected = write("earlier-patch");
  expect(rejected.status).toBe(1);
  expect(rejected.stderr).toContain("patch hash does not match");
  expect(JSON.parse(await readFile(path.join(mex.dir, "02", "impact.json"), "utf8")).patch).toBe(patch);
});

test("a Mermaid sequence replaces the concept map, with evidence links even if rendering fails", async ({ page, mex }) => {
  const round = path.join(mex.dir, "02");
  const args = publicationArgs(mex.dir);
  const patch = createHash("sha256").update(await readFile(path.join(round, "diff.patch"))).digest("hex");
  const description = "The API reports whether it cancelled the order.";
  const write = (source: string) => spawnSync(
    process.execPath,
    [path.resolve("dist/cli.js"), "overview", "map", ...args, "--replace"],
    {
      input: JSON.stringify({
        patch,
        content: { title: "Cancellation sequence", mermaid: { source, description, files: ["src/api/orders.ts"] } },
      }),
      encoding: "utf8",
    },
  );
  const saved = write("sequenceDiagram\nRow->>API: Cancel\nAPI-->>Row: Updated or not");
  expect(saved.status, saved.stderr).toBe(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${mex.url}home`);
  const image = page.getByRole("img", { name: description });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await expect(page.getByRole("heading", { name: "Order row" })).toHaveCount(0);
  const evidence = page.getByRole("link", { name: "src/api/orders.ts patch" });
  await expect(evidence).toHaveAttribute("href", "/code?round=02&diff=round#file-src:2Fapi:2Forders.ts");
  await expect(page.getByText("Files outside the map")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "View 2 files in Changes" })).toBeVisible();

  expect(write("flowchart TD\n%%{init: {'securityLevel':'loose'}}%%\nA --> B").status).toBe(1);
  expect(write("sequenceDiagram\nthis is not a sequence").status).toBe(0);
  await expect(page.getByText("Could not render the diagram.", { exact: false })).toBeVisible();
  await expect(image).toHaveCount(0);
  await expect(evidence).toBeVisible();
});

test("the Home notebook mixes a concept map, multiple diagrams, and a keyboard-operated example", async ({ page, mex }) => {
  const row = "src/ui/OrderRow.tsx";
  const api = "src/api/orders.ts";
  const policy = "src/api/cancel-policy.ts";
  const patchFile = path.join(mex.dir, "02", "diff.patch");
  await appendFile(patchFile, `\ndiff --git a/${policy} b/${policy}\nnew file mode 100644\n--- /dev/null\n+++ b/${policy}\n@@ -0,0 +1 @@\n+export const cancellableStatus = "pending";\n`);
  const args = publicationArgs(mex.dir);
  const patch = createHash("sha256").update(await readFile(patchFile)).digest("hex");
  const nodes = [
    { name: "Order row", changed: true, file: row },
    { name: "Cancellation policy", changed: true, file: policy, fromPrevious: "uses" },
  ];
  const sections = [
    {
      kind: "concept-map",
      title: "Where do the cancellation rules live?",
      nodes,
    },
    {
      kind: "example",
      title: "What happens at confirmation?",
      prompt: "Choose a response",
      cases: [
        { label: "Confirm", result: "Order cancelled", steps: ["Send the request."], files: [api] },
        { label: "Decline", result: "No request sent", steps: ["Stop at confirmation."], files: [row] },
      ],
    },
    {
      kind: "diagram",
      title: "Who sends the request?",
      mermaid: { source: "sequenceDiagram\nRow->>API: Cancel", description: "The row asks the API to cancel.", files: [row] },
    },
    {
      kind: "diagram",
      title: "What state can change?",
      mermaid: { source: "stateDiagram-v2\nPending --> Cancelled", description: "Only pending can become cancelled.", files: [api] },
    },
  ];
  const write = () => spawnSync(
    process.execPath,
    [path.resolve("dist/cli.js"), "overview", "map", ...args],
    { input: JSON.stringify({ patch, content: { title: "Cancellation notebook", sections } }), encoding: "utf8" },
  );
  nodes[1].file = "outside-the-patch.ts";
  const rejected = write();
  expect(rejected.status, rejected.stderr).toBe(1);
  nodes[1].file = policy;
  const saved = write();
  expect(saved.status, saved.stderr).toBe(0);

  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto(`${mex.url}home`);
  const conceptMap = page.getByRole("region", { name: "Where do the cancellation rules live?" });
  await expect(conceptMap.getByRole("heading", { name: "Cancellation policy" })).toBeVisible();
  await expect(conceptMap.getByRole("link", { name: "cancel-policy.ts patch" })).toHaveAttribute(
    "href", "/code?round=02&diff=round#file-src:2Fapi:2Fcancel-policy.ts",
  );
  const example = page.getByRole("region", { name: "What happens at confirmation?" });
  await expect(example.getByRole("heading", { name: "Order cancelled" })).toBeVisible();
  await expect(example.getByRole("link", { name: `${api} patch` })).toBeVisible();
  await example.getByRole("radio", { name: "Confirm" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(example.getByRole("radio", { name: "Decline" })).toBeChecked();
  await expect(example.getByRole("status")).toHaveText("No request sent");
  await expect(example.getByText("Stop at confirmation.")).toBeVisible();
  await expect(example.getByRole("link", { name: `${api} patch` })).toHaveCount(0);

  for (const name of ["The row asks the API to cancel.", "Only pending can become cancelled."]) {
    const diagram = page.getByRole("img", { name });
    await expect.poll(() => diagram.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator("summary").filter({ hasText: "Files outside the map" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await example.getByRole("link", { name: `${row} patch` }).click();
  await expect(page).toHaveURL(/\/code\?round=02&diff=round#file-src:2Fui:2FOrderRow.tsx$/);
});

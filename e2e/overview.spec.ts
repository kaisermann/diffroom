import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

test("Home links to the round delta and an earlier round falls back to the file footprint", async ({ page, mex }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${mex.url}home`);
  await expect(page.getByRole("heading", { name: "Cancelling an order" })).toBeVisible();
  await expect(page.getByText("now returns yes/no")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole("link", { name: "OrderRow.tsx patch" }).click();
  await expect(page).toHaveURL(/\/code\?round=02&diff=round#file-/);
  await expect(page.getByRole("button", { name: "Since round 1" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".file-sidebar .tree-file")).toHaveCount(2);

  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.locator(".round-picker").selectOption("01");
  await expect(page).toHaveURL(`${mex.url}home?round=01`);
  await expect(page.getByRole("heading", { name: "Where edits landed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cancelling an order" })).toHaveCount(0);
});

test("an explicit Impact report loads live and a mismatched report cannot overwrite it", async ({ page, mex }) => {
  await page.goto(`${mex.url}impact`);
  await expect(page.getByRole("heading", { name: "Workspace search not run" })).toBeVisible();
  const patch = createHash("sha256").update(await readFile(path.join(mex.dir, "02", "diff.patch"))).digest("hex");
  const content = {
    searched: ["orders-service at the sample revision"],
    relationships: [],
    unchecked: ["Partner clients; source unavailable."],
  };
  const write = (hash: string) => spawnSync(
    process.execPath,
    [path.resolve("dist/cli.js"), "overview", "impact", "--review", mex.dir, "--round", "02"],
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
  const patch = createHash("sha256").update(await readFile(path.join(round, "diff.patch"))).digest("hex");
  const description = "The API reports whether it cancelled the order.";
  const write = (source: string) => spawnSync(
    process.execPath,
    [path.resolve("dist/cli.js"), "overview", "map", "--review", mex.dir, "--round", "02"],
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
  await expect(page.getByRole("heading", { name: "Files outside the map" })).toBeVisible();

  expect(write("flowchart TD\n%%{init: {'securityLevel':'loose'}}%%\nA --> B").status).toBe(1);
  expect(write("sequenceDiagram\nthis is not a sequence").status).toBe(0);
  await expect(page.getByText("Could not render the diagram.", { exact: false })).toBeVisible();
  await expect(image).toHaveCount(0);
  await expect(evidence).toBeVisible();
});

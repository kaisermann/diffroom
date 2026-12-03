import { appendFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

test("a click next to a file's checkbox in the tree ticks it and does not open the file", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code`);
  const row = page.locator(".tree-row.tree-file").last();
  const check = row.getByRole("checkbox");
  const box = (await check.boundingBox())!;
  await expect(row).not.toHaveClass(/\bcurrent\b/);

  // The click area is 4px around the box on every side: its top left corner, then its bottom right one.
  await page.mouse.click(box.x - 3, box.y - 3);
  await expect(check).toBeChecked();
  await page.mouse.click(box.x + box.width + 3, box.y + box.height + 3);
  await expect(check).not.toBeChecked();
  await expect(row).not.toHaveClass(/\bcurrent\b/);

  // The name still opens the file.
  await row.locator(".tree-name").click();
  await expect(row).toHaveClass(/\bcurrent\b/);
});

test("paths that look alike open distinct files and survive reload", async ({ page, diffroom }) => {
  const paths = ["src/a-b.ts", "src/a/b.ts"];
  const patch = paths.map((name) => `diff --git a/${name} b/${name}\nold mode 100644\nnew mode 100755\n`).join("");
  await appendFile(path.join(diffroom.dir, "02", "full.patch"), patch);
  await page.goto(`${diffroom.url}code`);
  const row = (name: string) => page.locator(`.tree-file[title="${name}"]`);
  await row(paths[0]).click();
  await expect(row(paths[0])).toHaveClass(/\bcurrent\b/);
  const firstUrl = page.url();
  await row(paths[1]).click();
  await expect(row(paths[1])).toHaveClass(/\bcurrent\b/);
  expect(page.url()).not.toBe(firstUrl);
  const fragment = new URL(page.url()).hash.slice(1);
  await page.reload();
  const target = page.locator(`section.diff[id="${fragment}"]`);
  await expect(target).toHaveAttribute("data-path", paths[1]);
  await expect(target).toBeInViewport({ ratio: 1 });
});

test("role and status filters scope the bulk actions to matching files", async ({ page, diffroom }) => {
  const added = "tests/orders.test.ts";
  const modified = "tests/payments.test.ts";
  const fixture = "tests/fixtures/orders.json";
  const extra = [
    `diff --git a/${added} b/${added}\nnew file mode 100644\n--- /dev/null\n+++ b/${added}\n@@ -0,0 +1 @@\n+testOrder();\n`,
    `diff --git a/${modified} b/${modified}\nold mode 100644\nnew mode 100755\n`,
    `diff --git a/${fixture} b/${fixture}\nnew file mode 100644\n--- /dev/null\n+++ b/${fixture}\n@@ -0,0 +1 @@\n+{}\n`,
  ].join("");
  await appendFile(path.join(diffroom.dir, "02", "full.patch"), extra);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${diffroom.url}code`);
  const role = page.getByLabel("File role");
  const status = page.getByLabel("Git status");
  const actions = page.getByRole("group", { name: "Actions for matching files" });
  const diffs = page.locator("section.diff");
  const treeFiles = page.locator(".tree-file");
  const file = (name: string) => page.locator(`section.diff[data-path="${name}"]`);
  const viewed = (name: string) => file(name).locator(".diff-actions").getByRole("checkbox", { name: "Viewed" });

  await role.selectOption("tests");
  await expect(diffs).toHaveCount(2);
  await expect(treeFiles).toHaveCount(2);
  await status.selectOption("added");
  await expect(diffs).toHaveCount(1);
  await expect(file(added)).toBeVisible();
  await actions.getByRole("button", { name: "Collapse diffs" }).click();
  await expect(file(added)).toHaveClass(/\bcollapsed\b/);
  await expect(viewed(added)).not.toBeChecked();
  await actions.getByRole("button", { name: "Expand diffs" }).click();
  await expect(file(added)).not.toHaveClass(/\bcollapsed\b/);

  const saved = page.waitForResponse((response) =>
    response.request().method() === "POST" && new URL(response.url()).pathname === "/api/viewed");
  await actions.getByRole("button", { name: "Mark viewed" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(file(added)).toHaveClass(/\bcollapsed\b/);
  await expect(viewed(added)).toBeChecked();
  await page.getByRole("checkbox", { name: "unviewed" }).check();
  await expect(diffs).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(role).toHaveValue("");
  await expect(status).toHaveValue("");
  await expect(diffs).toHaveCount(8);
  await expect(viewed(modified)).not.toBeChecked();
  await expect(viewed(fixture)).not.toBeChecked();
  await expect(viewed(added)).toBeChecked();

  await status.selectOption("added");
  await role.selectOption("fixtures");
  await expect(diffs).toHaveCount(1);
  await expect(file(fixture)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

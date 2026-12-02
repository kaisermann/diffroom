import { appendFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

test("a click next to a file's checkbox in the tree ticks it and does not open the file", async ({ page, mex }) => {
  await page.goto(`${mex.url}code`);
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

test("paths that look alike open distinct files and survive reload", async ({ page, mex }) => {
  const paths = ["src/a-b.ts", "src/a/b.ts"];
  const patch = paths.map((name) => `diff --git a/${name} b/${name}\nold mode 100644\nnew mode 100755\n`).join("");
  await appendFile(path.join(mex.dir, "02", "full.patch"), patch);
  await page.goto(`${mex.url}code`);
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

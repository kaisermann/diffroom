import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

// The Code page shows the hunks and the lines around them, or every line of
// each file. The fixture's live round changes lines 20-33 of the 35-line
// src/api/orders.ts; the full file comes from the round's source/ snapshot.

const FILE = "src/api/orders.ts";

const file = (page: Page) => page.locator(`section.diff[data-path="${FILE}"]`);
const lines = (page: Page) => file(page).locator("tr.line");
const hunks = (page: Page) => file(page).locator("tr.hunk");

test("Whole file shows every line of the file, Changes goes back to the hunks", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code?diff=round`);
  await expect(hunks(page).first()).toBeVisible();
  await expect(file(page).locator('tr.line[data-line-key="new:1"]')).toHaveCount(0);

  await page.getByRole("button", { name: "Whole file" }).click();
  await expect(page).toHaveURL(/[?&]context=file/);
  await expect(file(page).locator('tr.line[data-line-key="new:1"]')).toBeVisible();
  await expect(file(page).locator('tr.line[data-line-key="new:35"]')).toBeVisible();
  await expect(hunks(page)).toHaveCount(0);
  const whole = await lines(page).count();

  await page.getByRole("button", { name: "Changes" }).click();
  await expect(page).not.toHaveURL(/context=file/);
  await expect(hunks(page).first()).toBeVisible();
  expect(await lines(page).count()).toBeLessThan(whole);
});

test("f switches between the changes and whole files", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code?diff=round`);
  await expect(hunks(page).first()).toBeVisible();
  await page.keyboard.press("f");
  await expect(file(page).locator('tr.line[data-line-key="new:1"]')).toBeVisible();
  await page.keyboard.press("f");
  await expect(file(page).locator('tr.line[data-line-key="new:1"]')).toHaveCount(0);
});

test("a file without its full version says why it stays in hunks", async ({ page, diffroom }) => {
  // As the server sends a file whose version on disk does not match the diff.
  await page.route("**/api/review*", async (route) => {
    const body = await (await route.fetch()).json();
    for (const f of [...body.diff, ...(body.fullDiff ?? [])]) if (f.path === FILE) delete f.lineCount;
    await route.fulfill({ json: body });
  });
  await page.goto(`${diffroom.url}code?context=file`);
  await expect(hunks(page).first()).toBeVisible();
  await expect(file(page).locator(".diff-note")).toContainText("the full file is not available");

  await page.getByRole("button", { name: "Changes" }).click();
  await expect(file(page).locator(".diff-note")).toHaveCount(0);
});

test("a failed load of the whole file says so", async ({ page, diffroom }) => {
  await page.route("**/api/source*", (route) => route.fulfill({ status: 500, json: { error: "boom" } }));
  await page.goto(`${diffroom.url}code?context=file`);
  const error = file(page).getByText("Cannot show the whole file: boom");
  await expect(error).toHaveCount(1);
  await expect(error).toBeVisible();
  await expect(hunks(page).first()).not.toContainText("Cannot");

  await page.getByRole("button", { name: "Changes" }).click();
  await expect(error).toHaveCount(0);
});

test("a deleted file shows no note in Whole file", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code?context=file&diff=full`);
  const deleted = page.locator('section.diff[data-path="src/ui/legacy.css"]');
  await expect(deleted.locator("tr.line").first()).toBeVisible();
  await expect(deleted.locator(".diff-note")).toHaveCount(0);
});

test("clicking the far edge of a hunk row expands its context", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code?diff=round&mode=split`);
  const row = hunks(page).first();
  const firstLine = file(page).locator('tr.line td.num[data-line-key="new:1"]').first();
  await expect(row.getByRole("button", { name: "Expand all" })).toBeVisible();
  await expect(firstLine).toHaveCount(0);
  const width = await row.evaluate((el) => el.getBoundingClientRect().width);
  await row.click({ position: { x: width - 12, y: 12 } });
  await expect(firstLine).toBeVisible();
});

test("a gap between two hunks has separate controls for each direction", async ({ page, diffroom }) => {
  const round = path.join(diffroom.dir, "02");
  await writeFile(path.join(round, "source", FILE), Array.from({ length: 60 }, (_, i) => `// line ${i + 1}\n`).join(""));
  await writeFile(path.join(round, "diff.patch"), [
    `diff --git a/${FILE} b/${FILE}`, `--- a/${FILE}`, `+++ b/${FILE}`,
    "@@ -1 +1 @@", "-// before", "+// line 1",
    "@@ -60 +60 @@", "-// after", "+// line 60", "",
  ].join("\n"));
  await page.goto(`${diffroom.url}code?diff=round`);
  const row = hunks(page).nth(1);
  const down = row.getByRole("button", { name: "Expand down" });
  const up = row.getByRole("button", { name: "Expand up" });
  const line = (number: number) => file(page).locator(`tr.line[data-line-key="new:${number}"]`);
  await expect(down).toBeVisible();
  await expect(up).toBeVisible();
  await down.press("Enter");
  await expect(line(2)).toHaveCount(1);
  await expect(line(59)).toHaveCount(0);
  await up.click();
  await expect(line(59)).toHaveCount(1);
  await expect(row.getByRole("checkbox", { name: "Viewed" })).not.toBeChecked();
});

test("a failed expand says so in the row that was clicked, and only there", async ({ page, diffroom }) => {
  await page.route("**/api/source*", (route) => route.fulfill({ status: 500, json: { error: "boom" } }));
  await page.goto(`${diffroom.url}code?diff=round`);
  // The hunk's header row and the trailing row below it, which expands down to the end of the file.
  await expect(hunks(page)).toHaveCount(2);
  await hunks(page).last().getByTitle(/^Expand (down|all)$/).click();

  await expect(hunks(page).last()).toContainText("Cannot expand: boom");
  await expect(file(page).getByText("Cannot expand: boom")).toHaveCount(1);
  await expect(file(page).locator(".diff-note")).toHaveCount(0);
});

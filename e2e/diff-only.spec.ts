import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

// A diff-only round (`diffroom start --diff-only`) has no aspects: the review is
// its Code page. The fixture's live round is made one after the server has
// started, as a `diffroom start` on a running review would.

test("a diff-only round has a disabled Review tab and its main page leads to the code", async ({ page, diffroom }) => {
  const round = path.join(diffroom.dir, "02");
  const meta = JSON.parse(await readFile(path.join(round, "review.json"), "utf8"));
  await rm(path.join(round, "aspects"), { recursive: true });
  await rm(path.join(round, "aspects.md"));
  await writeFile(path.join(round, "review.json"), JSON.stringify({ ...meta, diffOnly: true }));

  await page.goto(diffroom.url);
  const tab = page.locator(".topbar-nav .nav-disabled");
  await expect(tab).toHaveText("Review");
  await expect(tab).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("link", { name: "Review", exact: true })).toHaveCount(0);
  await expect(page.locator(".aspects")).toContainText("This is a diff-only review");
  await page.getByRole("link", { name: "Read the code diff" }).click();
  await expect(page).toHaveURL(`${diffroom.url}code`);
  await expect(page.locator(".file-sidebar .tree-file")).toHaveCount(5);
  await expect(page.getByRole("button", { name: "Whole change" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Since round 1" }).click();
  await expect(page.locator(".file-sidebar .tree-file")).toHaveCount(2);

  // Round 01 has aspects: there the tab is back.
  await page.goto(`${diffroom.url}?round=01`);
  await expect(page.getByRole("link", { name: /^Review/ })).toBeVisible();
});

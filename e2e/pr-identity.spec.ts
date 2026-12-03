import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "./fixtures.ts";

test("the PR stays identifiable across Changes and Review, even in a narrow window", async ({ page, diffroom }) => {
  const file = path.join(diffroom.dir, "02", "review.json");
  const metadata = JSON.parse(await readFile(file, "utf8"));
  const title = "Load each depot by ID: keep long repository identifiers such as DispatchPrivateDepotSubscriptionRegistry readable";
  await writeFile(file, JSON.stringify({ ...metadata, subject: `example/dispatch#6400: ${title}` }));

  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${diffroom.url}code`);
  const pr = page.getByRole("link", { name: "example/dispatch #6400", exact: true });
  await expect(pr).toBeVisible();
  await expect(pr).toHaveAttribute("href", "https://github.com/example/dispatch/pull/6400");
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/example\/dispatch #6400 · Diffroom/);
  expect(await page.locator(".pull-request-identity").evaluate((row) => row.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole("link", { name: /^Review/ }).click();
  await expect(pr).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toBeVisible();

  await page.goto(`${diffroom.url}code?round=01`);
  await expect(page.locator("section.diff").first()).toBeVisible();
  await expect(pr).toHaveCount(0);
});

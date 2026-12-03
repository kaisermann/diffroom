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
  const pr = page.getByRole("link", { name: "#6400", exact: true });
  const heading = page.getByRole("heading", { name: `${title} #6400`, exact: true });
  await expect(pr).toBeVisible();
  await expect(pr).toHaveAttribute("href", "https://github.com/example/dispatch/pull/6400");
  const repository = page.getByRole("link", { name: "example/dispatch", exact: true });
  await expect(repository).toHaveAttribute("href", "https://github.com/example/dispatch");
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle(/#6400 · example\/dispatch · Diffroom/);
  expect(await page.locator(".pull-request-identity").evaluate((row) => row.scrollWidth)).toBeLessThanOrEqual(390);
  const tabs = page.getByRole("link", { name: /^Review/ });
  expect((await heading.boundingBox())!.y).toBeLessThan((await tabs.boundingBox())!.y);

  await tabs.click();
  await expect(pr).toBeVisible();
  await expect(heading).toBeVisible();

  await page.goto(`${diffroom.url}code?round=01`);
  await expect(page.locator("section.diff").first()).toBeVisible();
  await expect(pr).toHaveCount(0);
});

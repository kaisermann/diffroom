import { expect, test } from "./fixtures.ts";

test("pending line and file comments stay unsent until submitted together", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code?diff=round`);
  const file = page.locator('section.diff[data-path="src/api/orders.ts"]');
  await file.locator('tr.line[data-line-key="new:24"] td.num').first().click();
  const composer = page.locator(".line-composer");
  await composer.locator("textarea").fill("Check this branch.");
  await composer.getByRole("button", { name: "Add to review" }).click();
  await expect(page.getByRole("button", { name: "Pending review (1)" })).toBeVisible();
  await file.getByRole("button", { name: "Comment on file" }).click();
  await file.locator(".file-threads textarea").fill("Cover the empty result.");
  await file.getByRole("button", { name: "Add to review" }).click();
  await expect(page.getByRole("button", { name: "Pending review (2)" })).toBeVisible();
  expect(await diffroom.threads()).toEqual([]);
  expect(await (await page.request.get(`${diffroom.url}api/wait?timeout=10`)).json()).toEqual({ type: "timeout" });

  await page.reload();
  await page.getByRole("button", { name: "Pending review (2)" }).click();
  const dialog = page.getByRole("dialog", { name: "Pending review" });
  await dialog.getByRole("button", { name: "Edit", exact: true }).first().click();
  await dialog.getByRole("textbox", { name: "Edit pending comment" }).fill("Check the cancellation branch.");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Check the cancellation branch.")).toBeVisible();
  await dialog.locator(".finish-note").fill("Review these together.");
  await dialog.getByRole("button", { name: "Submit review" }).click();
  await expect(page.getByText(/Review finished and saved/)).toBeVisible();

  const event = await (await page.request.get(`${diffroom.url}api/wait?timeout=100`)).json();
  expect(event).toMatchObject({
    type: "finished",
    note: "Review these together.",
    review: { round: "02", comments: [
      { anchor: { kind: "line", file: "src/api/orders.ts", line: 24, side: "new" }, text: "Check the cancellation branch." },
      { anchor: { kind: "file", file: "src/api/orders.ts" }, text: "Cover the empty result." },
    ] },
  });
  expect(await (await page.request.get(`${diffroom.url}api/wait?timeout=10`)).json()).toEqual({ type: "timeout" });
});

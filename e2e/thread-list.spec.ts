import { execFileSync } from "node:child_process";
import { cp } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test, type Diffroom } from "./fixtures.ts";
import type { Anchor } from "../src/core/types.ts";

// All comment threads in one place: the "Conversations" popup in the header and
// the collapsed block of the "Finish review" dialog. Clicking a thread there
// brings it on screen, on whatever page it lives. Round 01 of the fixture has
// three threads: on src/api/orders.ts:25, on the text of the first aspect and
// on src/ui/OrderRow.tsx:14; the live round starts with none.

const ASPECT = "01-explain-on-high-level";

const menu = (page: Page) => page.getByRole("button", { name: /^Conversations/ });
const popup = (page: Page) => page.locator(".threads-popup");
const thread = (page: Page, id: number) => page.locator(`[data-thread-id="${id}"]`);

async function comment(diffroom: Diffroom, anchor: Anchor, text: string) {
  const res = await fetch(`${diffroom.url}api/threads`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ anchor, text, round: "02" }) });
  expect(res.ok).toBe(true);
}

test("the header lists the threads of the round; a line thread opens on the Code page", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}?round=01`);
  await expect(menu(page)).toContainText("3");
  await menu(page).click();
  await expect(popup(page).locator(".threads-item")).toHaveCount(3);
  // Grouped by what they are on: the aspect first, then the files of the diff, each named once.
  await expect(popup(page).locator(".threads-group-title")).toHaveText([/high level/i, "src/api/orders.ts", "src/ui/OrderRow.tsx"]);
  const group = popup(page).locator(".threads-group", { hasText: "src/ui/OrderRow.tsx" });
  await expect(group.locator(".threads-item")).toHaveCount(1);
  await expect(group.locator(".threads-item")).toContainText("Line 14");

  await group.locator(".threads-item", { hasText: "Ask for confirmation before cancelling" }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/code\?round=01/);
  await expect(thread(page, 7)).toBeInViewport({ ratio: 1 });
  await expect(thread(page, 7)).toContainText("Ask for confirmation before cancelling");
});

test("a thread on text opens on its aspect page, expanded", async ({ page, diffroom }) => {
  await page.goto(`${diffroom.url}code?round=01`);
  await menu(page).click();
  await popup(page).locator(".threads-item", { hasText: "The query is now assembled" }).click();
  await expect(page).toHaveURL(new RegExp(`/aspects/${ASPECT}\\?round=01`));
  await expect(thread(page, 4)).toBeInViewport({ ratio: 1 });

  // Collapsed in the margin: focusing it again opens it.
  await page.locator(".margin-card-head").click();
  await expect(thread(page, 4)).toHaveCount(0);
  await menu(page).click();
  await popup(page).locator(".threads-item", { hasText: "The query is now assembled" }).click();
  await expect(thread(page, 4)).toBeInViewport({ ratio: 1 });
});

test("a thread visible on the current page is focused without leaving it", async ({ page, diffroom }) => {
  await page.goto(diffroom.url);
  const card = page.locator(".aspect-card").first();
  const quote = (await card.locator(".prose p").first().innerText()).slice(0, 30).trim();
  await comment(diffroom, { kind: "text", aspect: (await card.getAttribute("data-aspect"))!, quote }, "What does this mean?");
  await expect(page.locator(".margin-card")).toBeVisible();

  await menu(page).click();
  await popup(page).locator(".threads-item", { hasText: "What does this mean?" }).click();
  await expect(page.locator(".margin-card.thread-focus")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("focusing a thread uncovers its file: collapsed, filtered out, in the whole-change view", async ({ page, diffroom }) => {
  const file = "src/ui/OrderRow.tsx";
  await comment(diffroom, { kind: "file", file }, "Is this row still used anywhere else?");
  await page.goto(`${diffroom.url}code?diff=full`);
  const section = page.locator(`section.diff[data-path="${file}"]`);
  await section.locator(".diff-header").click();
  await expect(section).toHaveClass(/collapsed/);
  await page.locator(".file-filter").fill("orders");
  await expect(section).toHaveCount(0);

  await menu(page).click();
  await popup(page).locator(".threads-item").click();
  await expect(page).toHaveURL(/diff=round/);
  await expect(section.locator(".file-threads .thread")).toBeInViewport({ ratio: 1 });
  await expect(section.locator(".file-threads")).toContainText("Is this row still used anywhere else?");
});

test("the full diff has its own file and line conversations and sends the bot the full patch", async ({ page, diffroom }) => {
  const file = "src/ui/OrderRow.tsx";
  await comment(diffroom, { kind: "line", file, side: "old", line: 12 }, "Incremental question");
  await page.goto(`${diffroom.url}code`);
  const migration = page.locator('section.diff[data-path="db/migrations/20240501_add_order_status.sql"]');
  await migration.getByRole("button", { name: "Comment on file" }).click();
  await migration.locator(".file-threads textarea").fill("Why a migration?");
  await migration.locator(".file-threads").getByRole("button", { name: "Send comment now", exact: true }).click();
  await expect(migration.locator(".message.user")).toContainText("Why a migration?");

  const row = page.locator(`section.diff[data-path="${file}"] tr[data-line-key="old:7"]`);
  await row.locator("td.num").first().click();
  await page.locator(".line-composer textarea").fill("Why remove this row value?");
  await page.locator(".line-composer").getByRole("button", { name: "Comment" }).click();
  const lineThread = row.locator("xpath=following-sibling::tr[1]");
  await expect(lineThread.locator(".message.user")).toContainText("Why remove this row value?");
  await expect(page.getByText("Incremental question")).toHaveCount(0);

  const mexCli = (...args: string[]) => execFileSync(process.execPath, ["dist/cli.js", ...args, "--review", diffroom.dir], { encoding: "utf8" });
  const poll = () => JSON.parse(mexCli("wait", "--timeout", "1"));
  expect(poll().text).toBe("Incremental question");
  const fileEvent = poll();
  expect(fileEvent.anchor).toEqual({ kind: "file", file: "db/migrations/20240501_add_order_status.sql", comparison: "full" });
  const event = poll();
  expect(event.anchor).toEqual({ kind: "line", file, side: "old", line: 7, comparison: "full" });
  expect(event.patch).toBe(path.join(diffroom.dir, "02", "full.patch"));
  mexCli("answer", event.id, "The new value is formatted to two decimal places.");
  await expect(lineThread).toContainText("The new value is formatted to two decimal places.");

  await page.getByRole("button", { name: "Since round 1" }).click();
  const incrementalRow = page.locator(`section.diff[data-path="${file}"] tr[data-line-key="old:12"]`);
  await expect(incrementalRow.locator("xpath=following-sibling::tr[1]")).toContainText("Incremental question");
  await expect(page.getByText("Why remove this row value?")).toHaveCount(0);
  await menu(page).click();
  await popup(page).getByRole("menuitem", { name: /Why remove this row value/ }).click();
  await expect(lineThread.locator(".thread")).toBeInViewport();
});

test("thread writes cannot target a round that has become historical", async ({ diffroom }) => {
  const anchor = { kind: "file", file: "src/ui/OrderRow.tsx" } as const;
  await comment(diffroom, anchor, "In round two");
  const [thread] = await diffroom.threads();
  await cp(path.join(diffroom.dir, "02"), path.join(diffroom.dir, "03"), { recursive: true });

  for (const [endpoint, body] of [
    ["threads", { anchor, text: "Stale comment" }],
    [`threads/${thread.id}/answer`, { text: "Stale answer" }],
  ] as const) {
    const response = await fetch(`${diffroom.url}api/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, round: "02" }),
    });
    expect(response.status).toBe(409);
  }
  expect((await diffroom.threads())[0].messages).toEqual(thread.messages);
});

test("Finish review holds the threads in a collapsed block and leads to them", async ({ page, diffroom }) => {
  await comment(diffroom, { kind: "line", file: "src/api/orders.ts", side: "new", line: 24 }, "Why a doc comment here?");
  await comment(diffroom, { kind: "text", aspect: (await aspectId(diffroom)), quote: "no such passage" }, "What does this mean?");
  await page.goto(diffroom.url);
  await page.getByRole("button", { name: "Finish review" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("textarea").fill("Looks good overall.");
  await expect(dialog.getByText("Why a doc comment here?")).toBeHidden();

  await dialog.getByText("Read all 2 conversations").click();
  await expect(dialog.getByText("Why a doc comment here?")).toBeVisible();
  await expect(dialog.getByText("What does this mean?")).toBeVisible();
  await expect(dialog.locator(".threads-full-item").first()).toContainText("src/api/orders.ts:24");

  await dialog.locator(".threads-full-item").first().getByRole("button", { name: "Show in the review" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/code\?diff=round$/);
  await expect(page.locator("[data-thread-id]", { hasText: "Why a doc comment here?" })).toBeInViewport({ ratio: 1 });

  // The note written so far is still there.
  await page.getByRole("button", { name: "Finish review" }).click();
  await expect(page.getByRole("dialog").locator("textarea")).toHaveValue("Looks good overall.");
});

test("Finish review drafts the note from the changes asked for in the conversations", async ({ page, diffroom }) => {
  const answer = async (id: number, text: string) => {
    const res = await fetch(`${diffroom.url}api/threads/${id}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, round: "02" }) });
    expect(res.ok).toBe(true);
  };
  await comment(diffroom, { kind: "line", file: "src/api/orders.ts", side: "new", line: 24 }, "Drop this doc comment.");
  await comment(diffroom, { kind: "file", file: "src/ui/OrderRow.tsx" }, "Is this row used anywhere else?");
  const [first, second] = await diffroom.threads();
  await answer(first.id, "It would go; noted for the final note.\n\n@change: Remove the doc comment above `listOrders` in src/api/orders.ts.");
  await answer(second.id, "Only in the orders table.");

  // The thread shows what was noted, without the line that noted it.
  await page.goto(`${diffroom.url}code?diff=round`);
  await expect(thread(page, first.id)).toContainText("Remove the doc comment above `listOrders`");
  await expect(thread(page, first.id)).not.toContainText("@change");

  await page.getByRole("button", { name: "Finish review" }).click();
  const note = page.getByRole("dialog").locator("textarea");
  const item = `- Remove the doc comment above \`listOrders\` in src/api/orders.ts. (src/api/orders.ts:24, thread 02/${first.id})`;
  await expect(note).toHaveValue(`Changes asked for in the conversations:\n\n${item}\n`);

  // What the reviewer writes stays, and a change asked for meanwhile joins the list.
  await note.fill(`Good to merge after this:\n\n${item}\n`);
  await answer(second.id, "Both noted.\n\n@change: Move `OrderRow` next to the orders table.\n@change: Rename it to `OrdersTableRow`.");
  const where = `(src/ui/OrderRow.tsx (whole file), thread 02/${second.id})`;
  await expect(note).toHaveValue(`Good to merge after this:\n\n${item}\n- Move \`OrderRow\` next to the orders table. ${where}\n- Rename it to \`OrdersTableRow\`. ${where}\n`);
  await expect(page.getByRole("dialog")).toContainText("2 conversations, 3 requested changes.");

  // A change taken back by its number leaves the note; the other one of the thread stays.
  await answer(second.id, "Taken back.\n\n@change 1: none");
  await expect(note).toHaveValue(`Good to merge after this:\n\n${item}\n- Rename it to \`OrdersTableRow\`. ${where}\n`);
});

test("a past round has Finish review too, with the conversations of the latest round", async ({ page, diffroom }) => {
  await comment(diffroom, { kind: "line", file: "src/api/orders.ts", side: "new", line: 24 }, "Why a doc comment here?");
  await page.goto(`${diffroom.url}?round=01`);
  await page.getByRole("button", { name: "Finish review" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("You are reading round 01");
  await dialog.getByText("Read the conversation").click();
  await expect(dialog.getByText("Why a doc comment here?")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Show in the review" })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Finish review" }).click();
  await expect(page.locator(".banner.finished")).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish review" })).toHaveCount(0);
});

/** The first aspect of the live round. */
async function aspectId(diffroom: Diffroom): Promise<string> {
  return (await (await fetch(`${diffroom.url}api/review`)).json()).aspects[0].id;
}

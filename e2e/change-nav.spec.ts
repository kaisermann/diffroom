import type { Page } from "@playwright/test";
import { expect, test, type Diffroom } from "./fixtures.ts";
import type { Anchor } from "../src/core/types.ts";

// j and k go through every change of the diff, ] and [ through every comment
// thread. The fixture's live round has one change in src/api/orders.ts and,
// below it, two in src/ui/OrderRow.tsx, and starts without threads.
// A collapsed file (one marked as viewed is) that holds changes or threads is
// a stop on the way: the step marks it and leaves it closed, x opens it.

const ORDERS = "src/api/orders.ts";
const ROW = "src/ui/OrderRow.tsx";

const file = (page: Page, path: string) => page.locator(`section.diff[data-path="${path}"]`);
const viewed = (page: Page, path: string) => file(page, path).locator(".diff-actions").getByRole("checkbox", { name: "Viewed", exact: true });
/** The file of the change j or k has moved to. */
const current = (page: Page) => page.locator("section.diff:has(tr.chg-focus)");

/** Opens the Code page and waits for the diff: a key pressed before it is rendered has nothing to step through. */
async function openCode(page: Page, diffroom: Diffroom, query = "?diff=round") {
  await page.goto(`${diffroom.url}code${query}`);
  await expect(page.locator("section.diff").first()).toBeVisible();
}

async function comment(diffroom: Diffroom, anchor: Anchor, text: string) {
  const res = await fetch(`${diffroom.url}api/threads`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ anchor, text, round: "02" }) });
  expect(res.ok).toBe(true);
}

/** Closes a file by its header and waits until its body has slid shut, so the next step sees the page as it ends up. */
async function collapse(page: Page, path: string) {
  await file(page, path).locator(".diff-header").click();
  await expect(file(page, path)).toHaveClass(/\bcollapsed\b/);
  await expect(file(page, path).locator(".diff-content")).toHaveCount(0);
}

/** Marks a file as viewed with the mouse; the checkbox keeps the focus, and the keys work all the same. */
async function markViewed(page: Page, path: string) {
  await viewed(page, path).check();
  await expect(file(page, path)).toHaveClass(/\bcollapsed\b/);
}

const closed = /\bcollapsed\b/;
/** The collapsed file a step has stopped at. */
const stoppedAt = (page: Page) => page.locator("section.diff.collapsed.file-focus");
const position = (page: Page) => page.locator(".change-pos");

/** Where the last step went: the file and line of a change, or a collapsed file. */
const at = (page: Page) =>
  page.evaluate(() => {
    const row = document.querySelector<HTMLElement>("tr.chg-focus");
    const key = row?.dataset.lineKey ?? row?.querySelector<HTMLElement>("[data-line-key]")?.dataset.lineKey;
    if (row) return `${row.closest<HTMLElement>("section.diff")!.dataset.path} ${key}`;
    const closed = document.querySelector<HTMLElement>("section.diff.collapsed.file-focus");
    return closed ? `${closed.dataset.path} (collapsed)` : null;
  });

async function wheel(page: Page, by: number) {
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.move(700, 300);
  await page.mouse.wheel(0, by);
  await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(before);
  await page.waitForTimeout(100); // the counter follows the scroll a frame later
}

test("k at the first change and j at the last one say so", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await page.keyboard.press("j");
  await page.keyboard.press("k");
  await expect(page.locator(".toast")).toHaveText("First change");
  for (let i = 0; i < 6; i++) await page.keyboard.press("j"); // more than the fixture has changes
  await expect(page.locator(".toast")).toHaveText("Last change. u jumps to the next unviewed file");
});

test("k stops at a collapsed file above and leaves it closed; x opens it", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await markViewed(page, ORDERS);
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ROW);
  await expect(position(page)).toHaveText("change 2 of 3");

  await page.keyboard.press("k");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await expect(file(page, ORDERS).locator(".diff-header")).toBeInViewport();
  await expect(page.locator("tr.chg-focus")).toHaveCount(0);
  await expect(position(page)).toHaveText("change 1 of 3");
  await expect(page.locator(".toast")).toHaveCount(0);

  // Opened, the reader is at its top: the change in it is the next one.
  await page.keyboard.press("x");
  await expect(file(page, ORDERS)).not.toHaveClass(closed);
  await expect(viewed(page, ORDERS)).toBeChecked();
  await expect(position(page)).toHaveText("change – of 3");
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("k");
  await expect(page.locator(".toast")).toHaveText("First change");
});

test("with a collapsed file first, k from it says there is nothing above", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await markViewed(page, ORDERS);
  await page.keyboard.press("j");
  await page.keyboard.press("k");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("k");
  await expect(page.locator(".toast")).toHaveText("First change");
  await expect(file(page, ORDERS)).toHaveClass(closed);
});

test("the reader is at a file they have just closed: j goes on below it, k above it", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await markViewed(page, ROW); // the last file: the reader stays at it
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await expect(position(page)).toHaveText("change 3 of 3");
  await page.keyboard.press("j");
  await expect(page.locator(".toast")).toHaveText("Last change. u jumps to the next unviewed file");
  await expect(file(page, ROW)).toHaveClass(closed);

  await page.keyboard.press("k");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);
  await expect(file(page, ROW)).toHaveClass(closed);
});

test("a collapsed file moved to with n is where the reader is: j goes on, x and j go into it", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await collapse(page, ROW);
  await page.keyboard.press("n");
  await page.keyboard.press("n");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await page.keyboard.press("j");
  await expect(page.locator(".toast")).toHaveText("Last change. u jumps to the next unviewed file");

  await page.keyboard.press("x");
  await page.keyboard.press("j");
  await expect(file(page, ROW).locator('tr.chg-focus[data-line-key="old:6"]')).toBeInViewport();
});

test("] and [ stop at collapsed files that hold threads", async ({ page, diffroom }) => {
  await comment(diffroom, { kind: "file", file: ORDERS }, "Who else calls this?");
  await comment(diffroom, { kind: "line", file: ROW, side: "new", line: 13 }, "Why two digits?");
  await openCode(page, diffroom);
  await collapse(page, ORDERS);
  await collapse(page, ROW);

  await page.keyboard.press("]");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("]");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await page.keyboard.press("]");
  await expect(page.locator(".toast")).toHaveText("No more comments below");

  await page.keyboard.press("x");
  await page.keyboard.press("]");
  await expect(file(page, ROW).locator("tr.comment-row")).toBeInViewport();
  await expect(file(page, ROW).locator("tr.comment-row")).toContainText("Why two digits?");
  await expect(stoppedAt(page)).toHaveCount(0);

  await page.keyboard.press("[");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await expect(file(page, ORDERS)).toHaveClass(closed);
});

test("] passes a collapsed file without threads", async ({ page, diffroom }) => {
  await comment(diffroom, { kind: "line", file: ROW, side: "new", line: 13 }, "Why two digits?");
  await openCode(page, diffroom);
  await collapse(page, ROW);
  await collapse(page, ORDERS);

  await page.keyboard.press("]");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await page.keyboard.press("[");
  await expect(page.locator(".toast")).toHaveText("No more comments above");
});

test("the toolbar counts the changes of collapsed files too", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await expect(position(page)).toHaveText("change – of 3");

  await markViewed(page, ORDERS);
  await expect(position(page)).toHaveText("change 1 of 3");
  await page.keyboard.press("j");
  await expect(position(page)).toHaveText("change 2 of 3");
  await page.keyboard.press("k");
  await expect(position(page)).toHaveText("change 1 of 3");

  // The split view pairs deleted lines with added ones: the files show as many changes.
  await page.keyboard.press("x");
  await page.getByRole("button", { name: "Split" }).click();
  await expect(position(page)).toContainText("of 3");
  await expect(page.locator("tr.chg-start")).toHaveCount(3);
});

test("clicking Viewed keeps the file header in place; v advances to the next file", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  const header = file(page, ORDERS).locator(".diff-header");
  const top = () => header.evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  await markViewed(page, ORDERS);
  expect(Math.abs((await top()) - before)).toBeLessThan(2);
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);

  await viewed(page, ORDERS).uncheck();
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("v");
  await expect(file(page, ORDERS)).toHaveClass(closed);
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ROW);
});

// The whole change of the round: five files with twelve changes, the generated
// package-lock.json (one change) collapsed and last on the page. In a low
// window the page scrolls, so where the reader is has to be told from the page.

async function openWhole(page: Page, diffroom: Diffroom, more = "") {
  await page.setViewportSize({ width: 1400, height: 500 });
  await openCode(page, diffroom, `?diff=full${more}`);
}

// In the split and the whole-file views the rows are other elements; in a window
// up to 1280 px wide the toolbar is not sticky, and files go to the top of the window.
for (const [view, query, width] of [
  ["", "", 1400],
  [" in the split view", "&mode=split", 1400],
  [" in the whole-file view", "&context=file", 1400],
  [" in a narrow window", "", 1200],
] as const) {
  test(`j and k walk a long diff there and back, stopping at the collapsed file${view}`, async ({ page, diffroom }) => {
    await page.setViewportSize({ width, height: 500 });
    await openCode(page, diffroom, `?diff=full${query}`);
    await expect(position(page)).toHaveText("change – of 12");

    const down: string[] = [];
    for (let i = 1; i <= 12; i++) {
      await page.keyboard.press("j");
      down.push((await at(page))!);
      await expect(position(page)).toHaveText(`change ${i} of 12`);
    }
    expect(new Set(down).size).toBe(12);
    expect(down.at(-1)).toBe("package-lock.json (collapsed)");
    await expect(page.locator(".toast")).toHaveCount(0);
    await page.keyboard.press("j");
    await expect(page.locator(".toast")).toHaveText("Last change. u jumps to the next unviewed file");

    const up: string[] = [down.at(-1)!];
    for (let i = 11; i >= 1; i--) {
      await page.keyboard.press("k");
      up.push((await at(page))!);
      await expect(position(page)).toHaveText(`change ${i} of 12`);
    }
    expect(up.reverse()).toEqual(down);
    await page.keyboard.press("k");
    await expect(page.locator(".toast")).toHaveText("First change");
  });
}

test("j stops at a collapsed file the reader has scrolled to", async ({ page, diffroom }) => {
  const lock = "package-lock.json";
  await openWhole(page, diffroom);
  // By hand, not by a key: the header of the collapsed file is in sight, below the reading line.
  await page.evaluate((path) => {
    const header = document.querySelector(`section.diff[data-path="${path}"] .diff-header`)!;
    // Files go to where their headers stick; the reading line is about a hundred pixels below that.
    window.scrollBy({ top: header.getBoundingClientRect().top - parseFloat(getComputedStyle(header).top) - 150 });
  }, lock);

  await page.keyboard.press("j");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", lock);
  await expect(position(page)).toHaveText("change 12 of 12");
});

test("a slight scroll after the first step leaves the reader at that change", async ({ page, diffroom }) => {
  await openWhole(page, diffroom);
  await page.keyboard.press("j");
  await expect(position(page)).toHaveText("change 1 of 12");
  const first = await at(page);

  await wheel(page, 1);
  await expect(position(page)).toHaveText("change 1 of 12");
  await page.keyboard.press("j");
  expect(await at(page)).not.toBe(first);
  await expect(position(page)).toHaveText("change 2 of 12");
});

test("the counter follows the page when it changes without a scroll", async ({ page, diffroom }) => {
  await openWhole(page, diffroom);
  await page.keyboard.press("j");
  await page.keyboard.press("j");
  await expect(position(page)).toHaveText("change 2 of 12");
  await wheel(page, -10);
  await expect(position(page)).toHaveText("change 1 of 12");
  // Whole file removes the hunk headers, so the second change moves above the reading line.
  const scroll = await page.evaluate(() => window.scrollY);
  await page.getByRole("button", { name: "Whole file" }).click();
  await expect(position(page)).toHaveText("change 2 of 12");
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
});

// Closing files.

test("closing the file the reader is in by its header leaves them at it; closing another one does not move them", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);

  // Another file, below: the reader is still at change 1, and the file is a stop on the way of j.
  await collapse(page, ROW);
  await expect(position(page)).toHaveText("change 1 of 3");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("j");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await expect(position(page)).toHaveText("change 3 of 3");

  // Opened by its header, it is read from its top.
  await file(page, ROW).locator(".diff-header").click();
  await page.keyboard.press("j");
  await expect(file(page, ROW).locator('tr.chg-focus[data-line-key="old:6"]')).toBeInViewport();
  await expect(position(page)).toHaveText("change 2 of 3");

  // The file they are in.
  await collapse(page, ROW);
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await expect(position(page)).toHaveText("change 3 of 3");
  await page.keyboard.press("k");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);
});

test("a click on the stuck header of a long file brings the closed file into sight", async ({ page, diffroom }) => {
  await openWhole(page, diffroom, "&context=file");
  for (let i = 0; i < 4; i++) await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);
  await wheel(page, 200);

  await collapse(page, ORDERS);
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await expect(file(page, ORDERS).locator(".diff-header")).toBeInViewport();
});

test("x closes the file the reader is in: j goes on below it", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await page.keyboard.press("j");
  await page.keyboard.press("x");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ROW);
  await expect(file(page, ORDERS)).toHaveClass(closed);
});

const inTree = (page: Page, path: string) => page.locator(".file-sidebar").getByTitle(path, { exact: true }).getByRole("checkbox");

test("Viewed ticked in the file tree for the file the reader is in leaves them at it", async ({ page, diffroom }) => {
  await openWhole(page, diffroom);
  await page.keyboard.press("j");
  await page.keyboard.press("j");
  await expect(current(page)).toHaveAttribute("data-path", ORDERS);

  await inTree(page, ORDERS).check();
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await expect(file(page, ORDERS).locator(".diff-header")).toBeInViewport();
  await page.keyboard.press("j");
  await expect(file(page, ORDERS)).toHaveClass(closed);
  await expect(current(page)).not.toHaveAttribute("data-path", ORDERS);
});

test("Viewed ticked in the file tree for a file above keeps the change the reader is at in place", async ({ page, diffroom }) => {
  await openWhole(page, diffroom);
  for (let i = 0; i < 7; i++) await page.keyboard.press("j");
  await expect(position(page)).toHaveText("change 7 of 12");
  const where = await at(page);
  const top = () => page.evaluate(() => document.querySelector("tr.chg-focus")!.getBoundingClientRect().top);
  const before = await top();

  await inTree(page, ORDERS).check();
  await expect(file(page, ORDERS)).toHaveClass(closed);
  expect(Math.abs((await top()) - before)).toBeLessThan(2);
  await expect(position(page)).toHaveText("change 7 of 12");
  await page.keyboard.press("j");
  await expect(position(page)).toHaveText("change 8 of 12");
  expect(await at(page)).not.toBe(where);
});

test("a file opened by its header is no longer marked when it is closed from elsewhere", async ({ page, diffroom }) => {
  await openWhole(page, diffroom);
  await collapse(page, ORDERS);
  await page.keyboard.press("j");
  await page.keyboard.press("j");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await file(page, ORDERS).locator(".diff-header").click();
  await expect(file(page, ORDERS)).not.toHaveClass(closed);

  // To the end of the page: the reader is in another file.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await inTree(page, ORDERS).check();
  await expect(file(page, ORDERS)).toHaveClass(closed);
  await expect(stoppedAt(page)).toHaveCount(0);
});

// Other keys.

test("c at a collapsed file has no change to comment on", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await collapse(page, ROW);
  await page.keyboard.press("j");
  await page.keyboard.press("j");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
  await page.keyboard.press("c");
  await expect(page.locator(".toast")).toHaveText("No change here to comment on");
  await expect(page.locator("tr.chg-focus")).toHaveCount(0);
});

test("viewing the last file updates progress without interrupting keyboard navigation", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await markViewed(page, ROW);
  await markViewed(page, ORDERS);
  await expect(page.getByText("2 / 2 viewed").first()).toBeVisible();
  await expect(page.getByText("Every file is viewed.")).toBeVisible();
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ORDERS);
  await page.keyboard.press("j");
  await expect(stoppedAt(page)).toHaveAttribute("data-path", ROW);
});

test("] takes the highlight off the change the reader left", async ({ page, diffroom }) => {
  await comment(diffroom, { kind: "line", file: ROW, side: "new", line: 13 }, "Why two digits?");
  await openCode(page, diffroom);
  await page.keyboard.press("j");
  await expect(page.locator("tr.chg-focus").first()).toBeVisible();
  await page.keyboard.press("]");
  await expect(file(page, ROW).locator("tr.comment-row")).toBeInViewport();
  await expect(page.locator("tr.chg-focus")).toHaveCount(0);
});

test("n and p go through the files, closed ones too", async ({ page, diffroom }) => {
  await openWhole(page, diffroom);
  const paths = await page.locator("section.diff").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.path!));
  const atTop = () =>
    page.evaluate(() => {
      const line = parseFloat(getComputedStyle(document.querySelector(".diff-header")!).top);
      const files = [...document.querySelectorAll<HTMLElement>("section.diff")];
      return files.find((f) => Math.abs(f.getBoundingClientRect().top - line) < 3)?.dataset.path;
    });
  await collapse(page, paths[1]);
  for (const path of paths.slice(0, 3)) {
    await page.keyboard.press("n");
    expect(await atTop()).toBe(path);
  }
  await expect(file(page, paths[1])).toHaveClass(closed);
  await page.keyboard.press("p");
  expect(await atTop()).toBe(paths[1]);
  await page.keyboard.press("p");
  await page.keyboard.press("p");
  await expect(page.locator(".toast")).toHaveText("First file");
});

test("a key typed into the file filter is text, not a shortcut", async ({ page, diffroom }) => {
  await openCode(page, diffroom);
  await page.getByPlaceholder("Filter files").focus();
  await page.keyboard.press("j");
  await expect(page.getByPlaceholder("Filter files")).toHaveValue("j");
  await expect(page.locator("tr.chg-focus")).toHaveCount(0);
});

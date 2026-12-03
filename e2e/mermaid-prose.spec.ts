import { spawnSync } from "node:child_process";
import { appendFile, readdir } from "node:fs/promises";
import path from "node:path";
import { expect, publicationArgs, test } from "./fixtures.ts";

const description = "The order row passes cancellation to the API.";
const diagram = [
  "```mermaid",
  "flowchart LR",
  `  accDescr: ${description}`,
  "  Row -->|requests cancellation| API",
  "```",
].join("\n");

test("Mermaid fences render in Review and alongside a saved answer in Changes", async ({ page, diffroom }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const run = (args: string[], input: string) => {
    const result = spawnSync(process.execPath, [path.resolve("dist/cli.js"), ...args], { input, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  };
  const args = publicationArgs(diffroom.dir);
  const [aspect] = (await readdir(path.join(diffroom.dir, "02/aspects"))).sort();
  run(["aspect", "01", ...args], [
    "# How does cancellation reach the API?", "", diagram, "", "---", "",
    "```mermaid", "sequenceDiagram", "accDescr: The API replies with the outcome.", "Row->>API: Cancel", "API-->>Row: Outcome", "```", "",
    "```mermaid", "sequenceDiagram", "this is not a sequence", "```", "",
    "```js", "const other = 1;", "```", "", "@diff src/api/orders.ts",
  ].join("\n"));

  await page.goto(diffroom.url);
  await expect(page.getByRole("img", { name: description })).toBeVisible();
  await page.getByRole("link", { name: "How does cancellation reach the API?" }).click();
  await expect(page).toHaveURL(new RegExp(`/aspects/${aspect.replace(/\.md$/, "")}$`));
  const image = page.getByRole("img", { name: description });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const diagramColors = async () => decodeURIComponent(await image.getAttribute("src") ?? "").match(/#[a-f0-9]{6}\b/gi);
  const lightColors = await diagramColors();
  expect(lightColors?.length).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Theme: System" }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect.poll(diagramColors).not.toEqual(lightColors);
  await expect(image).toBeVisible();
  await expect(page.getByRole("img", { name: "The API replies with the outcome." })).toBeVisible();
  await expect(page.locator("pre > code.language-mermaid")).toContainText("this is not a sequence");
  await expect(page.locator("pre > code.language-js")).toHaveText(/const other = 1;/);
  await expect(page.getByRole("link", { name: "Open in Changes" }).first()).toBeVisible();

  const response = await page.request.post(`${diffroom.url}api/threads`, {
    data: { round: "02", anchor: { kind: "file", file: "src/api/orders.ts" }, text: "How does the row reach the API?" },
  });
  expect(response.ok()).toBe(true);
  const { id } = await response.json();
  run(["answer", `02/${id}`, "--review", diffroom.dir], diagram);
  await page.goto(`${diffroom.url}code?diff=round#file-src:2Fapi:2Forders.ts`);
  await expect(page.locator(".message-body").getByRole("img", { name: description })).toBeVisible();
});

test("Mermaid renders in the prose of a logged decision", async ({ page, diffroom }) => {
  await appendFile(path.join(diffroom.dir, "breadcrumbs.jsonl"), JSON.stringify({
    id: "c1ac1ac1", time: "2025-10-22T11:35:00.000Z", source: "default",
    question: "Which layer requests cancellation?", answer: "The order row.", details: diagram,
  }) + "\n");
  await page.goto(`${diffroom.url}decisions`);
  await page.getByText("Which layer requests cancellation?", { exact: true }).click();
  await expect(page.getByRole("img", { name: description })).toBeVisible();
});

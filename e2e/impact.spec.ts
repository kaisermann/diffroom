import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, publicationArgs, test } from "./fixtures.ts";

test("Impact traces a chosen contract to exact evidence and illustrates what changes", async ({ page, mex }) => {
  const args = publicationArgs(mex.dir);
  const patch = args.at(-1)!.split(":")[1];
  const revision = "a".repeat(40);
  const source = { repo: "example/order-console", revision, file: "src/Order panel.ts", line: 12, endLine: 14 };
  const file = "src/api/orders.ts";
  const report = {
    searched: ["Order console at its recorded revision"],
    unchecked: ["Partner clients not searched"],
    relationships: [{
      id: "console", consumer: "Order console", effect: "existing-use",
      relationship: "Uses the cancellation endpoint", evidence: source, verification: "Source checked; build not run.",
    }],
    notebook: {
      title: "Where does cancellation reach?",
      summary: "One consumer inspected.",
      next: "Verify the generated API client.",
      sections: [{
        kind: "trace", prompt: "Choose a contract", title: "Follow the result",
        contracts: [
          { label: "Cancellation result", outcome: "The API returns false when no row changes.", files: [file],
            systems: [{ finding: "console", via: "Generated API client" }] },
          { label: "Refund", outcome: "Outside the inspected path.", files: [file], systems: [] },
        ],
      }, {
        kind: "compare", prompt: "Choose a case", title: "Compare console behavior", basis: "what-if",
        cases: [
          { label: "Stale order", before: "Refresh only", after: "Warn and refresh", takeaway: "No payment write.",
            files: [file], findings: ["console"] },
          { label: "Pending order", before: "Refresh only", after: "Refresh only", takeaway: "One order update.",
            files: [file], findings: [] },
        ],
      }],
    },
  };
  const publish = () => spawnSync(process.execPath, [path.resolve("dist/cli.js"), "overview", "impact", ...args], {
    input: JSON.stringify({ patch, content: report }), encoding: "utf8",
  });
  const saved = publish();
  expect(saved.status, saved.stderr).toBe(0);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${mex.url}impact`);
  await expect(page.getByRole("heading", { name: report.notebook.title })).toBeVisible();
  const trace = page.getByRole("region", { name: "Follow the result" });
  const evidence = trace.getByRole("link", { name: /Open Order console source/ });
  const sourceUrl = `https://github.com/example/order-console/blob/${revision}/src/Order%20panel.ts#L12-L14`;
  await expect(evidence).toHaveAttribute("href", sourceUrl);
  await expect(trace.getByText("Existing use")).toBeVisible();
  await trace.getByText("Evidence notes").click();
  await expect(trace.getByText("Source checked; build not run.")).toBeVisible();
  await trace.getByRole("radio", { name: "Cancellation result" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(trace.getByRole("radio", { name: "Refund" })).toBeChecked();
  await expect(trace.getByRole("status")).toHaveText("Outside the inspected path.");
  await expect(evidence).toHaveCount(0);

  const comparison = page.getByRole("region", { name: "Compare console behavior" });
  await expect(comparison.getByText("What-if · Not executed")).toBeVisible();
  await expect(comparison.getByText("Warn and refresh")).toBeVisible();
  await comparison.getByRole("radio", { name: "Pending order" }).check();
  await expect(comparison.getByRole("status")).toHaveText("One order update.");
  await expect(page.getByText("Partner clients not searched")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  source.repo = "https://example.test/other";
  expect(publish().status).toBe(1);
  source.repo = "example/order-console";
  report.notebook.sections[0].contracts![0].systems[0].finding = "missing";
  expect(publish().status).toBe(1);
  await comparison.getByRole("link", { name: "orders.ts patch" }).click();
  await expect(page).toHaveURL(/\/code\?round=02&diff=round#file-src:2Fapi:2Forders.ts$/);
});

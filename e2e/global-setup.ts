import { execSync } from "node:child_process";

/**
 * The tests run the built CLI (`dist/cli.js`), which serves the built UI
 * (`dist/ui`), so build both: stale bundles would test old code.
 * `DIFFROOM_E2E_SKIP_BUILD=1` skips it when iterating on the tests alone.
 */
export default function globalSetup() {
  // Test reviews run independently of the OpenCode session that launched Playwright.
  delete process.env.OPENCODE_SESSION_ID;
  if (process.env.DIFFROOM_E2E_SKIP_BUILD) return;
  execSync("pnpm run build", { stdio: "pipe" });
}

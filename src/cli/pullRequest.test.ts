import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePullRequestUrl } from "./pullRequest.ts";

test("GitHub pull request links from different tabs use the same review", () => {
  const expected = { owner: "owner", repo: "project", number: "42" };
  for (const suffix of ["", "/", "/changes", "/files", "/files#diff-example", "?w=1"]) {
    assert.deepEqual(parsePullRequestUrl(`https://github.com/Owner/Project/pull/42${suffix}`), expected);
  }
});

test("other hosts and non-PR paths are rejected before fetching", () => {
  for (const url of [
    "https://github.com.example.com/owner/project/pull/42",
    "https://github.com/owner/project/issues/42",
    "https://github.com/owner/../pull/42",
    "https://github.com/owner/project/pull/0",
  ]) {
    assert.throws(() => parsePullRequestUrl(url), /expected a GitHub pull request URL/);
  }
});

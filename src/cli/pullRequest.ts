import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { git } from "../core/git.ts";

type PullRequest = { owner: string; repo: string; number: string };

/** Identifies the GitHub pull request, including links copied from its Changes tab. */
export function parsePullRequestUrl(url: string): PullRequest {
  const match = url.match(/^https:\/\/github\.com\/([a-z0-9-]+)\/([a-z0-9._-]+)\/pull\/([1-9]\d*)(?:\/(?:changes|files))?\/?(?:[?#].*)?$/i);
  if (!match || match[2] === "." || match[2] === "..") throw new Error("expected a GitHub pull request URL");
  const [, owner, repo, number] = match;
  return { owner: owner.toLowerCase(), repo: repo.toLowerCase(), number };
}

const exec = promisify(execFile);

/** Fetches the exact PR revisions into a private Git store, without checking out files. */
export async function fetchPullRequest(url: string) {
  const { owner, repo, number } = parsePullRequestUrl(url);
  const name = `${owner}/${repo}`;
  const { stdout } = await exec("gh", ["pr", "view", number, "-R", `github.com/${name}`, "--json", "title,baseRefOid,headRefOid,headRefName"]);
  const { title, baseRefOid, headRefOid, headRefName } = JSON.parse(stdout);
  const isCommit = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{40}$/i.test(id);
  if (!isCommit(baseRefOid) || !isCommit(headRefOid) || typeof title !== "string" || typeof headRefName !== "string") {
    throw new Error("GitHub did not return the pull request title and revisions");
  }

  const data = process.env.XDG_DATA_HOME || path.join(homedir(), ".local", "share");
  // Keep the Git store in place so saved PR rounds still resolve their commits.
  const projectDir = path.resolve(data, "mex", "github", owner, repo);
  await mkdir(projectDir, { recursive: true, mode: 0o700 });
  await git(projectDir, ["init", "--quiet"]);
  const protocol = (await exec("gh", ["config", "get", "git_protocol", "--host", "github.com"])).stdout.trim();
  const remote = protocol === "ssh" ? `git@github.com:${name}.git` : `https://github.com/${name}.git`;
  const args = protocol === "ssh" ? [] : ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"];
  const revisions = [...new Set([baseRefOid, headRefOid])];
  const refs = revisions.map((id) => `${id}:refs/mex/github/${id}`);
  const missing = await Promise.all(revisions.map((id) => git(projectDir, ["cat-file", "-e", `${id}^{commit}`]).then(() => false, () => true)));
  if (missing.some(Boolean)) {
    await git(projectDir, [...args, "fetch", "--quiet", "--no-tags", "--no-write-fetch-head", remote, ...refs.filter((_, i) => missing[i])]);
  }
  return { projectDir, subject: `${name}#${number}: ${title}`, target: `pr-${number}`, base: baseRefOid, head: headRefOid, branch: headRefName };
}

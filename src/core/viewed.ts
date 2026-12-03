import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseDiff } from "./diff.ts";
import type { ViewedState } from "./types.ts";

/**
 * `viewed.json` in a round directory: the files the reviewer has marked as
 * viewed on the Code page, and the changed lines marked as viewed hunk by
 * hunk. Kept on disk rather than in the browser because every `diffroom serve`
 * gets a new port, and with it a new origin.
 */
export const VIEWED_FILE = "viewed.json";

export function readViewed(roundDir: string): ViewedState {
  const file = path.join(roundDir, VIEWED_FILE);
  if (!existsSync(file)) return { files: [], lines: {} };
  return { lines: {}, ...JSON.parse(readFileSync(file, "utf8")) };
}

function write(roundDir: string, state: ViewedState): ViewedState {
  writeFileSync(path.join(roundDir, VIEWED_FILE), JSON.stringify(state, null, 2) + "\n");
  return state;
}

/**
 * Seeds a new round with the marks for file patches that are identical in the
 * two whole-change comparisons. Line numbers and file metadata must still match.
 */
export function carryViewed(previousDir: string, roundDir: string, previousPatch: string, currentPatch: string): void {
  const previous = readViewed(previousDir);
  if (previous.files.length === 0 && Object.keys(previous.lines).length === 0) return;

  const sections = (patch: string) => patch.split(/(?=^diff --git )/m)
    .filter((section) => section.startsWith("diff --git "))
    .map((section) => section.replace(/\n+$/, ""));
  const current = new Set(sections(currentPatch));
  const keys = new Set<string>();
  for (const section of sections(previousPatch)) {
    if (!current.has(section)) continue;
    const [file] = parseDiff(section);
    // A binary summary without object IDs cannot distinguish different contents.
    if (!file || (file.binary && !/^index [0-9a-f]+\.\.[0-9a-f]+/m.test(section) && !/^GIT binary patch$/m.test(section))) continue;
    keys.add(file.key);
  }
  const files = previous.files.filter((key) => keys.has(key));
  const lines = Object.fromEntries(Object.entries(previous.lines).filter(([key]) => keys.has(key)));
  if (files.length > 0 || Object.keys(lines).length > 0) write(roundDir, { files, lines });
}

/** Marks `keys` (each a `DiffFile.key`) as viewed or not; returns the new state. */
export function setViewed(roundDir: string, keys: string[], viewed: boolean): ViewedState {
  const state = readViewed(roundDir);
  const files = new Set(state.files);
  for (const key of keys) {
    if (viewed) files.add(key);
    else files.delete(key);
  }
  return write(roundDir, { ...state, files: [...files].sort() });
}

/** Marks changed `lines` (`old:<n>` / `new:<n>`) of the file `fileKey` as viewed or not; returns the new state. */
export function setViewedLines(roundDir: string, fileKey: string, lines: string[], viewed: boolean): ViewedState {
  const state = readViewed(roundDir);
  // An own entry only: a key such as `constructor` is not a file with marks.
  const marked = new Set(Object.hasOwn(state.lines, fileKey) ? state.lines[fileKey] : []);
  for (const line of lines) {
    if (viewed) marked.add(line);
    else marked.delete(line);
  }
  const all = { ...state.lines, [fileKey]: [...marked].sort() };
  if (marked.size === 0) delete all[fileKey];
  return write(roundDir, { ...state, lines: all });
}

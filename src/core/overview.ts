import { writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { isMermaidSource } from "./mermaid.ts";
import { isImpactReport, type ImpactReport } from "./impact.ts";
import { patchHash, publicationPatch, publishArtifact, readOptional, removeTemporary } from "./publication.ts";

/** A concept in the change. Arrows connect only adjacent concepts. */
export type MapNode = {
  name: string;
  note?: string;
  changed: boolean;
  file?: string;
  fromPrevious?: string;
  backToPrevious?: string;
};

/** A Mermaid diagram and the changed files that support it. */
export type MapDiagram = { source: string; description: string; files: string[] };

/** The result, trace, and evidence for one input to an illustrated example. */
export type ExampleCase = { label: string; result: string; steps: string[]; files: string[] };

/** What a caller sees and what the code does at one point in an illustrated sequence. */
type ReplayStep = {
  event: string;
  visible: string | { screen: string; fields: { label: string; value: string }[]; message?: string };
  effect: string;
  files: string[];
};

/** One question and its map, diagram, or interactive example. */
export type NotebookSection = {
  title: string;
  note?: string;
} & (
  | { kind: "concept-map"; nodes: MapNode[] }
  | { kind: "diagram"; mermaid: MapDiagram }
  | { kind: "example"; prompt: string; cases: ExampleCase[] }
  | { kind: "replay"; prompt: string; cases: { label: string; steps: ReplayStep[] }[] }
  | { kind: "pending" }
);

/** The agent's map or notebook for the exact patch of a round. */
export type ChangeMap = {
  title: string;
  other?: { note: string; file: string }[];
} & (
  | { nodes: MapNode[] }
  | { mermaid: MapDiagram }
  | { intro?: string; sections: NotebookSection[] }
);

/** Shows that Home was requested before the agent has written the notebook. */
export function prepareHome(dir: string, sourceId: string, subject: string): void {
  const content: ChangeMap = { title: subject, sections: [{ kind: "pending", title: "What changed" }] };
  const patch = patchHash(publicationPatch(dir, sourceId));
  publishArtifact(dir, sourceId, path.join(dir, "map.json"), JSON.stringify({ patch, content }), { createOnly: true });
}

/** Whether a saved report is available for the exact patch being viewed. */
export type Overview<T> =
  | { status: "ready"; content: T }
  | { status: "not-written" | "stale" | "invalid" };

type OverviewContent = { map: ChangeMap; impact: ImpactReport };
type OverviewKind = keyof OverviewContent;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);

function isChangeMap(value: unknown, files: Set<string>): value is ChangeMap {
  const isFile = (file: unknown) => isText(file) && files.has(file);
  const isNodes = (nodes: unknown) =>
    Array.isArray(nodes) && nodes.length >= 1 && nodes.length <= 4 && nodes.every((node, index) =>
      isObject(node) &&
      isText(node.name) &&
      typeof node.changed === "boolean" &&
      (node.note === undefined || isText(node.note)) &&
      (node.file === undefined || isFile(node.file)) &&
      (!node.changed || isFile(node.file)) &&
      (node.fromPrevious === undefined || (index > 0 && isText(node.fromPrevious))) &&
      (node.backToPrevious === undefined || (index > 0 && isText(node.backToPrevious))),
    );
  const isEvidence = (list: unknown) =>
    isTextList(list) && list.length > 0 && new Set(list).size === list.length && list.every(isFile);
  const isDiagram = (diagram: unknown) =>
    isObject(diagram) && isMermaidSource(diagram.source) && isText(diagram.description) && isEvidence(diagram.files);
  const isExampleCase = (choice: unknown) =>
    isObject(choice) && isText(choice.label) && isText(choice.result) &&
    isTextList(choice.steps) && choice.steps.length >= 1 && choice.steps.length <= 6 && isEvidence(choice.files);
  const isReplayView = (visible: unknown) =>
    isText(visible) || (
      isObject(visible) && isText(visible.screen) &&
      Array.isArray(visible.fields) && visible.fields.length >= 1 && visible.fields.length <= 4 &&
      visible.fields.every((field) => isObject(field) && isText(field.label) && isText(field.value)) &&
      (visible.message === undefined || isText(visible.message))
    );
  const isReplayCase = (choice: unknown) =>
    isObject(choice) && isText(choice.label) && Array.isArray(choice.steps) &&
    choice.steps.length >= 2 && choice.steps.length <= 6 && choice.steps.every((step) =>
      isObject(step) && isText(step.event) && isReplayView(step.visible) && isText(step.effect) && isEvidence(step.files),
    ) && new Set(choice.steps.map((step) => step.event.trim())).size === choice.steps.length;
  const isSection = (section: unknown) => {
    if (!isObject(section) || !isText(section.title) || (section.note !== undefined && !isText(section.note))) return false;
    if (section.kind === "pending") return section.nodes === undefined && section.mermaid === undefined && section.cases === undefined;
    if (section.kind === "concept-map") return isNodes(section.nodes);
    if (section.kind === "diagram") return isDiagram(section.mermaid);
    if (!isText(section.prompt)) return false;
    const cases = section.cases;
    if (!Array.isArray(cases) || cases.length > 5) return false;
    const validCases = section.kind === "example" && cases.length >= 2 && cases.every(isExampleCase) ||
      section.kind === "replay" && cases.length >= 1 && cases.every(isReplayCase);
    return validCases && new Set(cases.map((choice) => choice.label.trim())).size === cases.length;
  };
  if (!isObject(value) || !isText(value.title)) return false;
  const { nodes, mermaid, intro, other, sections } = value;
  if (other !== undefined && !(
    Array.isArray(other) && other.every((item) => isObject(item) && isText(item.note) && isFile(item.file))
  )) return false;
  if (sections !== undefined) {
    return nodes === undefined && mermaid === undefined && (intro === undefined || isText(intro)) &&
      Array.isArray(sections) && sections.length >= 1 && sections.length <= 6 && sections.every(isSection);
  }
  if (mermaid !== undefined) return nodes === undefined && isDiagram(mermaid);
  return isNodes(nodes);
}

const validators: { [K in OverviewKind]: (value: unknown, files: Set<string>) => value is OverviewContent[K] } = {
  map: isChangeMap,
  impact: isImpactReport,
};

/** Checks a report against the exact patch and the file paths it can link to. */
export function checkOverview<K extends OverviewKind>(
  kind: K,
  source: string,
  hash: string,
  files: Set<string>,
): Overview<OverviewContent[K]> {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return { status: "invalid" };
  }
  if (!isObject(value) || !isText(value.patch)) return { status: "invalid" };
  if (value.patch !== hash) return { status: "stale" };
  const content = value.content;
  if (!validators[kind](content, files)) return { status: "invalid" };
  return { status: "ready", content };
}

/** Publishes a Home snapshot without silently losing a completed section. */
export function publishMap(
  dir: string, sourceId: string, source: string, next: ChangeMap, hash: string, files: Set<string>, replace: boolean,
): void {
  const target = path.join(dir, "map.json");
  // Hold the lock across both the comparison and rename, including intentional replacements.
  const lock = path.join(dir, `.map-${sourceId.split(":")[0]}.lock`);
  try {
    writeFileSync(lock, `${process.pid}\n`, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new Error(`another Home publication holds ${lock}; retry after it finishes`);
  }
  try {
    publishArtifact(dir, sourceId, target, source, {
      beforeReplace() {
        if (replace) return;
        const previous = checkOverview("map", readOptional(target) ?? "", hash, files);
        if (previous.status === "ready" && !keepsPublishedMap(previous.content, next)) {
          throw new Error("Home publication would replace completed content; reload and keep it, or use --replace to replace it");
        }
      },
    });
  } finally {
    removeTemporary(lock);
  }
}

/** Keeps standalone explanations, completed notebook sections, and Other findings in order. */
function keepsPublishedMap(previous: ChangeMap, next: ChangeMap): boolean {
  const { other: previousOther = [], ...previousMain } = previous;
  const { other: nextOther = [], ...nextMain } = next;
  if (!keepsInOrder(previousOther, nextOther)) return false;
  if (!("sections" in previousMain)) return isDeepStrictEqual(previousMain, nextMain);
  const completed = previousMain.sections.filter((section) => section.kind !== "pending");
  if (completed.length === 0) return true;
  return "sections" in nextMain && previousMain.title === nextMain.title &&
    previousMain.intro === nextMain.intro && keepsInOrder(completed, nextMain.sections);
}

function keepsInOrder(previous: unknown[], next: unknown[]): boolean {
  let retained = 0;
  for (const item of next) {
    if (isDeepStrictEqual(item, previous[retained])) retained++;
  }
  return retained === previous.length;
}

/** Reads round-local reports without making a missing or malformed report hide the diff. */
export async function readOverview(dir: string, hash: string, paths: string[]) {
  const files = new Set(paths);
  const read = async <K extends OverviewKind>(kind: K): Promise<Overview<OverviewContent[K]>> => {
    try {
      const source = await readFile(path.join(dir, `${kind}.json`), "utf8");
      return checkOverview(kind, source, hash, files);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: "not-written" };
      return { status: "invalid" };
    }
  };
  const [map, impact] = await Promise.all([read("map"), read("impact")]);
  return { map, impact };
}

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** A concept in the change. Arrows connect only adjacent concepts. */
export type MapNode = {
  name: string;
  note?: string;
  changed: boolean;
  file?: string;
  fromPrevious?: string;
  backToPrevious?: string;
};

/** The agent's short map of the round, without the longer review explanation. */
export type ChangeMap = {
  title: string;
  other?: { note: string; file: string }[];
} & (
  | { nodes: MapNode[] }
  | { mermaid: { source: string; description: string; files: string[] } }
);

/** An opt-in report of what the agent inspected beyond the patch. */
export type ImpactReport = {
  searched: string[];
  relationships: {
    consumer: string;
    relationship: string;
    evidence: string;
    verification: string;
  }[];
  unchecked: string[];
};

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

/** Mermaid source for one supported diagram, without layout or security directives. */
function isMermaidSource(source: unknown): source is string {
  return isText(source) &&
    source.length <= 8_000 &&
    /^(?:flowchart|graph|sequenceDiagram|stateDiagram(?:-v2)?|erDiagram|classDiagram|timeline)\b/.test(source.trimStart()) &&
    !/%%\s*\{|@\s*\{|^\s*---\s*$/m.test(source);
}

function isChangeMap(value: unknown, files: Set<string>): value is ChangeMap {
  const isFile = (file: unknown) => isText(file) && files.has(file);
  if (!isObject(value) || !isText(value.title)) return false;
  const { nodes, mermaid, other } = value;
  if (other !== undefined && !(
    Array.isArray(other) && other.every((item) => isObject(item) && isText(item.note) && isFile(item.file))
  )) return false;
  if (mermaid !== undefined) {
    return nodes === undefined &&
      isObject(mermaid) &&
      isMermaidSource(mermaid.source) &&
      isText(mermaid.description) &&
      isTextList(mermaid.files) &&
      mermaid.files.length > 0 &&
      new Set(mermaid.files).size === mermaid.files.length &&
      mermaid.files.every(isFile);
  }
  if (!Array.isArray(nodes) || nodes.length === 0 || nodes.length > 4) return false;
  return nodes.every((node, index) =>
    isObject(node) &&
    isText(node.name) &&
    typeof node.changed === "boolean" &&
    (node.note === undefined || isText(node.note)) &&
    (node.file === undefined || isFile(node.file)) &&
    (!node.changed || isFile(node.file)) &&
    (node.fromPrevious === undefined || (index > 0 && isText(node.fromPrevious))) &&
    (node.backToPrevious === undefined || (index > 0 && isText(node.backToPrevious))),
  );
}

function isImpactReport(value: unknown): value is ImpactReport {
  return isObject(value) &&
    isTextList(value.searched) && value.searched.length > 0 &&
    isTextList(value.unchecked) &&
    Array.isArray(value.relationships) &&
    value.relationships.every((item) => isObject(item) &&
      isText(item.consumer) && isText(item.relationship) && isText(item.evidence) && isText(item.verification),
    );
}

const validators: { [K in OverviewKind]: (value: unknown, files: Set<string>) => value is OverviewContent[K] } = {
  map: isChangeMap,
  impact: isImpactReport,
};

/** The identity of the round's saved diff.patch, including its context lines. */
export function patchHash(patch: Buffer): string {
  return createHash("sha256").update(patch).digest("hex");
}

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

/** Reads round-local reports without making a missing or malformed report hide the diff. */
export async function readOverview(dir: string, patch: Buffer, paths: string[]) {
  const hash = patchHash(patch);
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

/** A source location pinned to the revision that was inspected. */
export type ImpactSource = {
  repo: string;
  revision: string;
  file: string;
  line: number;
  endLine?: number;
};

/** What the inspected source establishes about a consumer. */
export type ImpactEffect = "change-required" | "existing-use" | "unverified";

/** One consumer relationship and the check that supports it. */
export type ImpactFinding = {
  id?: string;
  consumer: string;
  relationship: string;
  evidence: string | ImpactSource;
  verification: string;
  effect?: ImpactEffect;
};

/** One changed contract and the consumer edges that were inspected. */
export type ImpactContract = {
  label: string;
  outcome: string;
  files: string[];
  systems: { finding: string; via: string }[];
};

/** One before/after comparison with the same starting conditions. */
export type ImpactCase = {
  label: string;
  before: string;
  after: string;
  takeaway: string;
  files: string[];
  findings: string[];
};

/** A notebook section authors can place where it answers the next review question. */
export type ImpactSection = { title: string; prompt: string } & (
  | { kind: "trace"; contracts: ImpactContract[] }
  | { kind: "compare"; cases: ImpactCase[]; basis: "illustrated" | "what-if" }
);

/** An opt-in report of what the agent inspected beyond the patch. */
export type ImpactReport = {
  searched: string[];
  relationships: ImpactFinding[];
  unchecked: string[];
  notebook?: { title: string; summary: string; next?: string; sections: ImpactSection[] };
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const isLine = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isEffect = (value: unknown): value is ImpactEffect =>
  value === "change-required" || value === "existing-use" || value === "unverified";

function isSource(value: unknown): value is ImpactSource {
  if (!isObject(value) || !isText(value.repo) || !isText(value.revision) || !isText(value.file)) return false;
  const { repo, revision, file, line, endLine } = value;
  const safePart = (part: string) => part !== "." && part !== ".." && part.length > 0;
  return /^[a-z\d-]+\/[a-z\d_.-]+$/i.test(repo) && repo.split("/").every(safePart) &&
    /^[a-f\d]{40}$/i.test(revision) && file.split("/").every(safePart) && !/[\u0000-\u001f\\]/u.test(file) &&
    isLine(line) && (endLine === undefined || (isLine(endLine) && endLine >= line));
}

function isFinding(value: unknown): value is ImpactFinding {
  return isObject(value) && isText(value.consumer) && isText(value.relationship) &&
    isText(value.verification) && (isText(value.evidence) || isSource(value.evidence)) &&
    (value.id === undefined || isText(value.id)) && (value.effect === undefined || isEffect(value.effect));
}

/** Checks a report and resolves its notebook references against the patch and findings. */
export function isImpactReport(value: unknown, paths: Set<string>): value is ImpactReport {
  if (!isObject(value) || !isTextList(value.searched) || !value.searched.length || !isTextList(value.unchecked) ||
      !Array.isArray(value.relationships) || !value.relationships.every(isFinding)) return false;
  if (value.notebook === undefined) return true;
  const ids = value.relationships.flatMap((finding) => finding.id ? [finding.id] : []);
  if (new Set(ids).size !== ids.length) return false;
  const linked = new Set(value.relationships.flatMap((finding) =>
    finding.id && finding.effect && typeof finding.evidence !== "string" ? [finding.id] : [],
  ));
  const { notebook } = value;
  return isObject(notebook) && isText(notebook.title) && isText(notebook.summary) &&
    (notebook.next === undefined || isText(notebook.next)) &&
    Array.isArray(notebook.sections) && notebook.sections.length >= 1 && notebook.sections.length <= 6 &&
    notebook.sections.every((section) => isSection(section, paths, linked));
}

function isSection(value: unknown, paths: Set<string>, findings: Set<string>): boolean {
  if (!isObject(value) || !isText(value.title) || !isText(value.prompt)) return false;
  const hasPatch = (files: unknown) =>
    isTextList(files) && files.length > 0 && new Set(files).size === files.length && files.every((file) => paths.has(file));
  const hasFindings = (ids: string[]) => new Set(ids).size === ids.length && ids.every((id) => findings.has(id));
  if (value.kind === "trace") {
    return validChoices(value.contracts, (contract) => {
      if (!isText(contract.outcome) || !hasPatch(contract.files) || !Array.isArray(contract.systems)) return false;
      const ids = [];
      for (const edge of contract.systems) {
        if (!isObject(edge) || !isText(edge.finding) || !isText(edge.via)) return false;
        ids.push(edge.finding);
      }
      return hasFindings(ids);
    });
  }
  return value.kind === "compare" && (value.basis === "illustrated" || value.basis === "what-if") &&
    validChoices(value.cases, (example) =>
      isText(example.before) && isText(example.after) && isText(example.takeaway) && hasPatch(example.files) &&
      isTextList(example.findings) && hasFindings(example.findings),
    );
}

function validChoices(value: unknown, validate: (choice: Record<string, unknown>) => boolean): boolean {
  if (!Array.isArray(value) || !value.length || value.length > 6) return false;
  const labels = new Set<string>();
  for (const choice of value) {
    if (!isObject(choice) || !isText(choice.label) || labels.has(choice.label.trim()) || !validate(choice)) return false;
    labels.add(choice.label.trim());
  }
  return true;
}

/** Links to the exact inspected source on GitHub without accepting arbitrary URLs. */
export function impactSourceUrl(source: ImpactSource): string {
  const file = source.file.split("/").map(encodeURIComponent).join("/");
  const lines = `L${source.line}${source.endLine ? `-L${source.endLine}` : ""}`;
  return `https://github.com/${source.repo}/blob/${source.revision}/${file}#${lines}`;
}

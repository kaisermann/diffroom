/** A supported Mermaid diagram without author-supplied renderer configuration. */
export function isMermaidSource(source: unknown): source is string {
  return typeof source === "string" &&
    source.length <= 8_000 &&
    /^(?:flowchart|graph|sequenceDiagram|stateDiagram(?:-v2)?|erDiagram|classDiagram|timeline)\b/.test(source.trimStart()) &&
    !/%%\s*\{|@\s*\{|^\s*---\s*$/m.test(source);
}

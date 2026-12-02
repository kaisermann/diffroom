import { isMermaidSource } from "../core/mermaid.ts";

let renderer: Promise<typeof import("mermaid").default> | undefined;
let nextDiagram = 0;

function loadRenderer() {
  return renderer ??= import("mermaid").then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      htmlLabels: false,
      theme: "neutral",
      fontFamily: "system-ui, sans-serif",
      maxEdges: 80,
      sequence: { mirrorActors: false },
    });
    return mermaid;
  });
}

/** Renders Mermaid locally as an inert image and reads its accessible description. */
export async function renderMermaid(source: string) {
  if (!isMermaidSource(source)) return null;
  try {
    const mermaid = await loadRenderer();
    const { svg } = await mermaid.render(`review-diagram-${++nextDiagram}`, source);
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const description = doc.querySelector("svg > desc")?.textContent?.trim() || doc.querySelector("svg > title")?.textContent?.trim();
    return { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, description };
  } catch {
    return null;
  }
}

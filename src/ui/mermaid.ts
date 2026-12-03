import { isMermaidSource } from "../core/mermaid.ts";
import { isDarkTheme } from "./theme.ts";

type Mermaid = typeof import("mermaid").default;

let renderer: Promise<Mermaid> | undefined;
let nextDiagram = 0;
let queue: Promise<unknown> = Promise.resolve();

/**
 * Configures the renderer with the page's palette. Canvas converts CSS colors
 * such as oklch() to the hex colors Mermaid uses to derive its palette.
 */
function configure(mermaid: Mermaid, dark: boolean) {
  const css = getComputedStyle(document.documentElement);
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const hex = (name: string) => {
    canvas.fillStyle = css.getPropertyValue(name).trim();
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
    return "#" + [r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("");
  };
  const background = hex("--bg");
  const fill = hex("--bg-subtle");
  const text = hex("--fg");
  const line = hex("--fg-muted");
  const border = hex("--border-strong");
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    htmlLabels: false,
    theme: "base",
    fontFamily: css.getPropertyValue("--sans").trim(),
    maxEdges: 80,
    sequence: { mirrorActors: false },
    themeVariables: {
      darkMode: dark,
      fontSize: "14px",
      background,
      primaryColor: fill,
      primaryTextColor: text,
      primaryBorderColor: border,
      secondaryColor: fill,
      secondaryTextColor: text,
      secondaryBorderColor: border,
      tertiaryColor: background,
      tertiaryTextColor: text,
      tertiaryBorderColor: border,
      lineColor: line,
      textColor: text,
      mainBkg: fill,
      nodeBorder: border,
      clusterBkg: background,
      clusterBorder: border,
      edgeLabelBackground: background,
      noteBkgColor: fill,
      noteTextColor: text,
      noteBorderColor: border,
      actorBkg: fill,
      actorBorder: border,
      actorTextColor: text,
      actorLineColor: border,
      signalColor: line,
      signalTextColor: text,
      labelBoxBkgColor: fill,
      labelBoxBorderColor: border,
      labelTextColor: text,
      loopTextColor: text,
      activationBkgColor: fill,
      activationBorderColor: border,
    },
  });
}

/** Renders Mermaid locally as an inert image using the active page theme. */
export async function renderMermaid(source: string, dark: boolean) {
  if (!isMermaidSource(source)) return null;
  // Mermaid's configuration is global, so keep each configure/render pair together.
  const diagram = queue.then(async () => {
    const id = `diffroom-diagram-${++nextDiagram}`;
    try {
      const mermaid = await (renderer ??= import("mermaid").then((module) => module.default));
      if (dark !== isDarkTheme()) return null;
      configure(mermaid, dark);
      const { svg } = await mermaid.render(id, source);
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const root = doc.documentElement;
      if (root.localName !== "svg") return null;
      const description = doc.querySelector("svg > desc")?.textContent?.trim() || doc.querySelector("svg > title")?.textContent?.trim();
      const [, , width, height] = root.getAttribute("viewBox")?.trim().split(/\s+/).map(Number) ?? [];
      if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
        // Give the image intrinsic dimensions so small diagrams stay at their drawn size.
        root.setAttribute("width", String(width));
        root.setAttribute("height", String(height));
      }
      return { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(root.outerHTML)}`, description };
    } catch {
      document.getElementById(`d${id}`)?.remove();
      return null;
    }
  });
  queue = diagram;
  return diagram;
}

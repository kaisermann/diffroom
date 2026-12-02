import { Show, createResource, createUniqueId } from "solid-js";

let renderer: Promise<typeof import("mermaid").default> | undefined;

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

/** Renders the diagram as an image. Evidence links belong to the review UI. */
export function MermaidDiagram(props: { source: string; description: string }) {
  const id = `review-diagram-${createUniqueId()}`;
  const [image] = createResource(() => props.source, async (source) => {
    try {
      const mermaid = await loadRenderer();
      const { svg } = await mermaid.render(id, source);
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    } catch {
      return null;
    }
  });
  return (
    <Show
      when={image.state === "ready" && image()}
      fallback={
        <Show when={image.loading} fallback={
          <>
            <p class="muted" role="status">Could not render the diagram. {props.description}</p>
            <details class="overview-diagram-source">
              <summary>Mermaid source</summary>
              <pre>{props.source}</pre>
            </details>
          </>
        }>
          <p class="muted" role="status">Loading diagram…</p>
        </Show>
      }
    >
      {(url) => <img class="overview-diagram" src={url()} alt={props.description} />}
    </Show>
  );
}

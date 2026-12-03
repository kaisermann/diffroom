import { Show, createResource } from "solid-js";
import { renderMermaid } from "../mermaid.ts";
import { isDarkTheme } from "../theme.ts";

/** Renders the diagram as an image. Evidence links belong to the review UI. */
export function MermaidDiagram(props: { source: string; description: string }) {
  const [image] = createResource(
    () => ({ source: props.source, dark: isDarkTheme() }),
    ({ source, dark }) => renderMermaid(source, dark),
  );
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
      {(image) => <img class="mermaid-image" src={image().src} alt={props.description} />}
    </Show>
  );
}

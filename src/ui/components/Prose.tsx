import { createEffect, on, onCleanup } from "solid-js";
import { renderMermaid } from "../mermaid.ts";
import { isDarkTheme } from "../theme.ts";

/** Shows rendered Markdown, replacing valid Mermaid fences with diagrams. */
export function Prose(props: { html: string; class?: string }) {
  let root!: HTMLDivElement;
  createEffect(on(() => props.html, () => {
    const diagrams = Array.from(root.querySelectorAll("pre > code.language-mermaid"), (code) => ({
      source: code.textContent ?? "",
      node: code.parentElement!,
      image: document.createElement("img"),
    }));
    if (diagrams.length === 0) return;

    createEffect(on(isDarkTheme, (dark) => {
      let active = true;
      onCleanup(() => { active = false; });
      for (const entry of diagrams) {
        void renderMermaid(entry.source, dark).then((diagram) => {
          if (!diagram || !active || !root.contains(entry.node)) return;
          const { image } = entry;
          image.className = "mermaid-image";
          image.alt = diagram.description ?? "Mermaid diagram";
          image.src = diagram.src;
          if (entry.node === image) return;
          entry.node.replaceWith(image);
          entry.node = image;
        });
      }
    }));
  }));
  return <div ref={root} class={props.class ? `prose ${props.class}` : "prose"} innerHTML={props.html} />;
}

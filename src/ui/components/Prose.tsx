import { createEffect, on, onCleanup } from "solid-js";
import { renderMermaid } from "../mermaid.ts";

/** Shows rendered Markdown, replacing valid Mermaid fences with diagrams. */
export function Prose(props: { html: string; class?: string }) {
  let root!: HTMLDivElement;
  createEffect(on(() => props.html, () => {
    let active = true;
    onCleanup(() => { active = false; });
    for (const code of root.querySelectorAll("pre > code.language-mermaid")) {
      const pre = code.parentElement!;
      void renderMermaid(code.textContent ?? "").then((diagram) => {
        if (!diagram || !active || !root.contains(pre)) return;
        const image = document.createElement("img");
        image.className = "mermaid-image";
        image.alt = diagram.description ?? "Mermaid diagram";
        image.src = diagram.src;
        pre.replaceWith(image);
      });
    }
  }));
  return <div ref={root} class={props.class ? `prose ${props.class}` : "prose"} innerHTML={props.html} />;
}

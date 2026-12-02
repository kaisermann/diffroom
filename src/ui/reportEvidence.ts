import type { RoundInfo } from "../core/types.ts";
import { fileAnchor } from "./components/Diff.tsx";

/** Evidence links stay with the round and comparison that the report describes. */
export function changesLink(round: RoundInfo, file?: string) {
  const query = new URLSearchParams({ round: round.id });
  if (round.kind === "incremental") query.set("diff", "round");
  return `/code?${query}${file ? `#${fileAnchor(file)}` : ""}`;
}

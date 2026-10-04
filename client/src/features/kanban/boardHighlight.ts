// Which cards a board search matched (phases.md B13b). null = no search is
// running, so every card looks as usual. Matching cards get a thin accent
// ring and the rest dim — a card never moves or disappears, so drag-and-drop
// and the stage counts stay true.

import { createContext, useContext } from "react";

export const BoardHighlight = createContext<ReadonlySet<string> | null>(null);

/** How one card should look under the current search. */
export function useCardHighlight(applicationId: string): "match" | "dim" | null {
  const matched = useContext(BoardHighlight);
  if (!matched) return null;
  return matched.has(applicationId) ? "match" : "dim";
}

import type { SharingReactionKind } from "@/contracts/sharing-reactions";
import {
  addSharingReaction,
  SHARING_REACTION_LAYOUTS,
  type SharingReactionItem,
} from "../logic/sharing-reaction-crowd";

/** 1通ずつ届いたときの並びを作る。count は1通にまとめた連打の回数、recent は同じ人が直前に押した回数。 */
export function buildSharingReactionDisplayFixture(
  messages = 1,
  {
    kinds = ["like"],
    count,
    recent,
    layout = "wide",
  }: {
    kinds?: readonly SharingReactionKind[];
    count?: number;
    recent?: number;
    layout?: keyof typeof SHARING_REACTION_LAYOUTS;
  } = {},
): SharingReactionItem[] {
  return Array.from({ length: messages }).reduce<SharingReactionItem[]>(
    (items, _, index) =>
      addSharingReaction(
        items,
        {
          type: "reaction:received",
          id: `preview-reaction-${index}`,
          kind: kinds[index % kinds.length] ?? "like",
          count,
          recent,
          phaseRevision: 1,
        },
        0,
        SHARING_REACTION_LAYOUTS[layout],
      ),
    [],
  );
}

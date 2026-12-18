import type { ContinuationCardPhase } from "@/contracts/canvas-continuation";
import type { NoteColor } from "@/contracts/room-protocol";

// 成果では、付箋の色で書き手ではなく項目を見分ける（DESIGN.md「作者色（付箋）」の例外）。
// 課題は薄い赤、問いは薄い水色、いちばん大切な採用したアイデアだけを濃い黄色にする。
// 色の ID の名前と見た目の色は一致しない（features/room-members/logic/note-color.ts）。
export const OUTCOME_NOTE_COLORS = {
  issue: "pink",
  hmw: "orange",
  idea: "yellow",
} as const satisfies Record<string, NoteColor>;

const PHASE_ITEMS = { 1: "issue", 2: "hmw", 3: "idea" } as const;

/** 決めたフェーズ（1 課題・2 問い・3 アイデア）の付箋の色。 */
export function outcomeNoteColor(phase: ContinuationCardPhase): NoteColor {
  return OUTCOME_NOTE_COLORS[PHASE_ITEMS[phase]];
}

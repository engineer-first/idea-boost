import type { RoomPhase } from "@/contracts/phase";
import type { StartPhase } from "@/contracts/start-phase";
import type { Note } from "@/features/notes";
import type { RoomOutcome } from "./outcome-text";
import type { Decision } from "./room-reducer";

/**
 * ルームで決めたことから成果を組み立てる。アイデアが決まっていないか、
 * 決めてきたはずの課題・問いがまだ届いていなければ null。
 */
export function decidedOutcomeOf({
  phase,
  decision,
  notes,
  issue,
  hmw,
  freeBoardRoom,
  startPhase,
  memberCount,
}: {
  phase: RoomPhase;
  decision: Decision | null;
  notes: readonly Note[];
  issue: string | null;
  hmw: string | null;
  freeBoardRoom: boolean;
  startPhase: StartPhase;
  /** 参加者の数。AI の席は数えない。 */
  memberCount: number;
}): RoomOutcome | null {
  const idea =
    decision?.phase === 3
      ? notes.find((note) => note.id === decision.noteId)?.content
      : undefined;
  if (idea === undefined) return null;
  // 1 人なら、成果の見出しで「チーム」と言わない（ADR 0037）。
  const solo = memberCount === 1 ? ({ solo: true } as const) : {};
  // フリーボードから進んだ部屋とアイデアから始めた部屋は課題・問いを決めていないので、
  // 決めたアイデアだけで成果を組み立てる。
  if (freeBoardRoom || phase.kind === "free" || startPhase === 3)
    return { issue: null, hmw: null, idea, ...solo };
  // 自由に並べたルームは、決めていない課題・問いを空けたまま、決めたものだけで組み立てる。
  const isArranged = phase.kind === "step" && phase.stepKind !== undefined;
  if (!isArranged && (issue === null || hmw === null)) return null;
  return { issue, hmw, idea, ...solo };
}

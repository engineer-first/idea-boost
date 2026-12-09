import type { RoomPhase } from "@/contracts/phase";
import { stepKindAt } from "@/contracts/room-flow";
import { countBand } from "@/lib/analytics/count-band";

// ルームがどこまで進んだかを数える値。ステップの種類と番号、人数の帯だけで、
// テーマ・付箋・名前・ルーム ID は入れない。開始待ちは数えない（作成は room_create_submitted で数える）。
export function roomStepProperties(
  phase: RoomPhase,
  memberCount: number,
): Record<"phase" | "step" | "kind" | "members", string> | null {
  const members = countBand(memberCount);
  if (phase.kind === "lobby") return null;
  if (phase.kind === "free")
    return { phase: "free", step: "0", kind: "free", members };
  return {
    phase: String(phase.phase),
    step: String(phase.step),
    kind: roomStepKindOf(phase),
    members,
  };
}

/** 今いるステップの種類（write・vote など）。開始待ちは lobby、フリーボードは free。 */
export function roomStepKindOf(phase: RoomPhase): string {
  if (phase.kind !== "step") return phase.kind;
  return stepKindAt(phase.phase, phase.step) ?? "unknown";
}

/** 同じステップの知らせ（追加の書き込みや再接続）を2度数えないための鍵。 */
export function roomStepKey(phase: RoomPhase): string {
  return phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind;
}

// 今の工程（開始待ち・フリーボード・フェーズ×ステップ）と、その版の読み書き。
// 工程を変える書き込みは必ず savePhase を通す。進めてよいかの判定と進行操作は phase.ts。
import {
  isLobby,
  type RoomPhase,
  RoomPhaseSchema,
} from "../../contracts/phase";
import { clearAdvanceNotice } from "./advance-notice";
import { resolveFlowPhase } from "./flow-steps";
import { bumpProgressRevision } from "./progress";

export function getPhase(sql: SqlStorage): RoomPhase {
  const rows = sql.exec("SELECT phase FROM room_state WHERE id = 1").toArray();
  const row = rows[0] as { phase: string } | undefined;
  return resolveFlowPhase(sql, decodePhase(row?.phase ?? "lobby"));
}

export function savePhase(sql: SqlStorage, phase: RoomPhase): void {
  sql.exec(
    "UPDATE room_state SET phase = ?1, phase_revision = phase_revision + 1 WHERE id = 1",
    encodePhase(phase),
  );
  // 工程が変わったら、前の工程の予告は理由を問わず無効にする。
  clearAdvanceNotice(sql);
  bumpProgressRevision(sql);
}

export function getPhaseRevision(sql: SqlStorage): number {
  return Number(
    sql.exec("SELECT phase_revision FROM room_state WHERE id = 1").one()
      .phase_revision,
  );
}

// 旧デプロイで保存待ちを予約したルームにも待機や二重進行を復活させない。
// snapshot の互換フィールドは維持するが、新規予約は作らない。
export function getPendingPhaseTransition(_sql: SqlStorage): null {
  return null;
}

// 画面が見ていた工程のままか。古い画面からの進行操作を受けない。
export function matchesExpectedPhase(
  ctx: { sql: SqlStorage },
  message: { expectedPhase: RoomPhase; expectedRevision: number },
): boolean {
  return (
    encodePhase(getPhase(ctx.sql)) === encodePhase(message.expectedPhase) &&
    getPhaseRevision(ctx.sql) === message.expectedRevision
  );
}

// 同じ位置（開始待ち・フリーボード・フェーズ×ステップ番号）か。添えたステップの種類は比べない。
export function isSamePhasePosition(a: RoomPhase, b: RoomPhase): boolean {
  return encodePhase(a) === encodePhase(b);
}

export function encodePhase(phase: RoomPhase): string {
  if (isLobby(phase)) return "lobby";
  if (phase.kind === "free") return "free";
  return `phase${phase.phase}-step${phase.step}`;
}

// 保存形式は encodePhase が書く「lobby / free / phaseN-stepM」だけ。旧フラット形式
// （writing / phase1..4）は migration normalize-legacy-phase-values が保存時に
// 正規化済み。未知の値は lobby へ fail-safe する（進行を勝手に進めない側に倒す）。
function decodePhase(value: string): RoomPhase {
  if (value === "lobby") return { kind: "lobby" };
  if (value === "free") return { kind: "free" };
  const match = /^phase(\d+)-step(\d+)$/.exec(value);
  if (!match) return { kind: "lobby" };
  const parsed = RoomPhaseSchema.safeParse({
    kind: "step",
    phase: Number(match[1]),
    step: Number(match[2]),
  });
  return parsed.success ? parsed.data : { kind: "lobby" };
}

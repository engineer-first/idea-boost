// 付箋の中身をもう直せないか。票と決定が指す本文をこっそり変えないための決まり。
// フリーボード：票が入った付箋と、決めた付箋。
// 本流：その付箋のフェーズで評価（投票・2 軸・決定）のステップに入ったとき、もう板にあった付箋。
// 書き換えの受け付け（note-handlers.ts）と、画面へ配る印（notes.ts の contentLocked）が同じ判定を使う。
import {
  type RoomPhase,
  RoomPhaseSchema,
  stepKindOf,
} from "../../contracts/phase";
import { getDecision } from "./decisions";
import { getPhase } from "./phase-store";

export type ContentLockContext = {
  phase: RoomPhase;
  /** フェーズごとの、評価のステップにいちばん最近入った時刻（ミリ秒）。 */
  evaluationEnteredAt: Map<number, number>;
  /** フリーボードで決めた付箋。 */
  decidedFreeNoteId: string | null;
};

const EVALUATION_KINDS = new Set(["vote", "map", "decide"]);

export function loadContentLockContext(sql: SqlStorage): ContentLockContext {
  const phase = getPhase(sql);
  const evaluationEnteredAt = new Map<number, number>();
  if (phase.kind === "step") {
    // 記録を入った順にたどり、「戻す」で抜けた行は、その行と戻った先の 1 つ前の行を打ち消す
    // （戻った先へは新しい行で入り直す）。残った行が、今いる所までに本当に通った道。
    const path: { phase: RoomPhase; at: number }[] = [];
    for (const row of sql
      .exec<{
        phase_json: string;
        entered_at: number | null;
        action: string | null;
      }>(
        "SELECT phase_json, entered_at, action FROM progress_history ORDER BY sequence",
      )
      .toArray()) {
      if (row.action === "rollback") {
        path.pop();
        continue;
      }
      const parsed = RoomPhaseSchema.safeParse(
        JSON.parse(String(row.phase_json)),
      );
      if (!parsed.success) continue;
      // 入った時刻が無い古い記録は、それより前の付箋をすべて止める（止める側に倒す）。
      const at =
        row.entered_at === null
          ? Number.MAX_SAFE_INTEGER
          : Number(row.entered_at);
      path.push({ phase: parsed.data, at });
    }
    for (const { phase: passed, at } of path) {
      if (passed.kind !== "step") continue;
      const kind = stepKindOf(passed);
      if (kind === null || !EVALUATION_KINDS.has(kind)) continue;
      evaluationEnteredAt.set(
        passed.phase,
        Math.max(evaluationEnteredAt.get(passed.phase) ?? 0, at),
      );
    }
    // 記録より先に今の評価のステップへ入っていれば、今のフェーズの付箋をすべて止める。
    const kind = stepKindOf(phase);
    if (kind !== null && EVALUATION_KINDS.has(kind))
      evaluationEnteredAt.set(phase.phase, Number.MAX_SAFE_INTEGER);
  }
  return {
    phase,
    evaluationEnteredAt,
    decidedFreeNoteId:
      phase.kind === "free" ? (getDecision(sql, 3)?.noteId ?? null) : null,
  };
}

export function isNoteContentLocked(
  note: {
    id: string;
    phase: number;
    created_at: string;
    visibility: string;
  },
  voteCount: number,
  context: ContentLockContext,
): boolean {
  if (context.phase.kind === "free")
    return voteCount > 0 || context.decidedFreeNoteId === note.id;
  // 共有していない付箋は、票も決定も指さないので止めない。
  if (context.phase.kind !== "step" || note.visibility !== "shared")
    return false;
  const enteredAt = context.evaluationEnteredAt.get(note.phase);
  if (enteredAt === undefined) return false;
  const createdAt = Date.parse(note.created_at);
  return !Number.isFinite(createdAt) || createdAt < enteredAt;
}

/** 書き換えの受け付けで使う、1 枚分の判定。票は画面へ配る印と同じく、フリーボードの投票シールで数える。 */
export function isNoteContentLockedNow(
  sql: SqlStorage,
  note: {
    id: string;
    phase: number;
    created_at: string;
    visibility: string;
  },
): boolean {
  const votes = Number(
    sql
      .exec<{ n: number }>(
        "SELECT COUNT(*) AS n FROM note_vote_stickers WHERE note_id = ?1",
        note.id,
      )
      .one().n,
  );
  return isNoteContentLocked(note, votes, loadContentLockContext(sql));
}

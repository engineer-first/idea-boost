import { readCompletion } from "./completed-rooms";
import { readOutcomeState } from "./shared-outcomes";

// 一時の処理（本番で 1 回流したら、呼び出し口ごと外す）。
// #2590 より前に閉じた・期限が切れたルームに残った AI の記録を消す。
// 表は、#2590 で閉じるとき・期限切れのときの消す一覧に足したものと同じ。
export const AI_LEFTOVER_TABLES = [
  "recipe_consultations",
  "writing_interviews",
  "perspective_questions",
  "auto_groupings",
  "ai_requests",
  "ai_listeners",
  "note_move_operations",
] as const;

/**
 * closed・expired だけを消す。completed は完了して見返せる期間のルーム、open は使っているルーム。
 * unsure は閉じたかを決められないルームで、消さずに件数だけ返す。
 */
type RoomState = "closed" | "expired" | "completed" | "open" | "unsure";

export type AiLeftovers = {
  state: RoomState;
  before: Record<string, number>;
  after: Record<string, number>;
  /** 消さなかったルームの中身が変わっていないことを、中身を出さずに比べるための値。 */
  digest: string;
};

// isRoomClosed は見返せる期間の完了ルームも true にするので、そこを分けて見る。
function roomState(sql: SqlStorage): RoomState {
  const now = Date.now();
  const completion = readCompletion(sql);
  if (completion)
    return completion.deleted || completion.expires_at <= now
      ? "expired"
      : "completed";
  const marker = sql
    .exec("SELECT closed FROM room_creation_marker WHERE id=1")
    .toArray()[0];
  const outcome = readOutcomeState(sql);
  if (outcome && outcome.expires_at <= now) return "closed";
  // 成果を公開したのに完了の記録が無い。見られる人がいるかを決められない。
  const published = sql
    .exec("SELECT outcome_published FROM room_state WHERE id=1")
    .toArray()[0]?.outcome_published;
  if (published === 1) return "unsure";
  if (marker?.closed === 1 || outcome?.disbanded === 1) return "closed";
  return marker ? "open" : "unsure";
}

/**
 * 状態の確認と削除を同じ transaction で行う。remove が false ならこの処理は読むだけ。冪等。
 * ただし RoomDO は起きるだけで、使われていないルームに 24 時間の期限を入れる（syncIdleDeadline）。
 * 放置終了（#912）より前から一度も起きていないルームの ID は、数えるときも渡さない。
 */
export async function sweepAiLeftovers(
  storage: DurableObjectStorage,
  remove: boolean,
): Promise<AiLeftovers> {
  const { rows, ...result } = storage.transactionSync(() => {
    const sql = storage.sql;
    const count = () =>
      Object.fromEntries(
        AI_LEFTOVER_TABLES.map((table) => [
          table,
          Number(sql.exec(`SELECT COUNT(*) AS n FROM ${table}`).one().n),
        ]),
      );
    const state = roomState(sql);
    const before = count();
    if (remove && (state === "closed" || state === "expired"))
      for (const table of AI_LEFTOVER_TABLES) sql.exec(`DELETE FROM ${table}`);
    const rows = AI_LEFTOVER_TABLES.map((table) =>
      sql.exec(`SELECT * FROM ${table} ORDER BY rowid`).toArray(),
    );
    return { state, before, after: count(), rows };
  });
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(rows)),
  );
  return { ...result, digest: new Uint8Array(hash).toHex() };
}

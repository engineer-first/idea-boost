// 付箋の座標の、盤面（px）と2軸（0〜100）の間の移し替え。
// 2軸の座標（0〜100）と盤面の座標の対応。2軸の基準の広さ（1600×900）を盤面の px に当てる。
const MAP_TO_BOARD = { width: 1600, height: 900 } as const;
// 2軸へ移すときに使う範囲。端に貼り付かないよう、内側 10〜90 に収める。
const MAP_MARGIN = 10;

// 課題・問いのフェーズに置いた2軸評価へ入る・出るときに、そのフェーズの共有した付箋の座標を移し替える。
// 入るときは盤面の並びをそのまま縮めて2軸の内側へ（上ほど価値が高い）、出るときは2軸の並びのまま
// 盤面の広さへ戻す。どちらも並びの左右・上下は変えない。
export function moveNotesBetweenBoardAndMap(
  sql: SqlStorage,
  notePhase: number,
  to: "map" | "board",
): void {
  const rows = sql
    .exec(
      "SELECT id, x, y FROM notes WHERE phase = ?1 AND visibility = 'shared'",
      notePhase,
    )
    .toArray()
    .map((row) => ({ id: String(row.id), x: Number(row.x), y: Number(row.y) }));
  if (rows.length === 0) return;
  const now = new Date().toISOString();
  const place = (id: string, x: number, y: number) =>
    sql.exec(
      "UPDATE notes SET x = ?2, y = ?3, updated_at = ?4 WHERE id = ?1",
      id,
      x,
      y,
      now,
    );
  if (to === "board") {
    for (const row of rows)
      place(
        row.id,
        Math.round((row.x / 100) * MAP_TO_BOARD.width),
        Math.round(((100 - row.y) / 100) * MAP_TO_BOARD.height),
      );
    return;
  }
  const xs = rows.map((row) => row.x);
  const ys = rows.map((row) => row.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const spanX = Math.max(...xs) - left;
  const spanY = Math.max(...ys) - top;
  const inner = 100 - 2 * MAP_MARGIN;
  for (const row of rows) {
    const across = spanX > 0 ? (row.x - left) / spanX : 0.5;
    const down = spanY > 0 ? (row.y - top) / spanY : 0.5;
    place(
      row.id,
      Math.round((MAP_MARGIN + across * inner) * 10) / 10,
      Math.round((100 - MAP_MARGIN - down * inner) * 10) / 10,
    );
  }
}

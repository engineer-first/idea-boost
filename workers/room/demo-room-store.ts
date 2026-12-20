import { getNoteHeight, NOTE_WIDTH } from "../../contracts/board";
import {
  DEMO_IDEA_POSITIONS,
  DEMO_THEMES,
  type DemoRoom,
  type DemoThemeId,
  DemoThemeIdSchema,
} from "../../contracts/demo-room";
import { listSharedNotes } from "./notes";

// 展示のデモのルームか。行が無いルームはふつうのルーム。
export function getDemoTheme(sql: SqlStorage): DemoThemeId | null {
  const row = sql.exec("SELECT theme FROM demo_room WHERE id = 1").toArray()[0];
  const parsed = DemoThemeIdSchema.safeParse(row?.theme);
  return parsed.success ? parsed.data : null;
}

export function isDemoRoom(sql: SqlStorage): boolean {
  return getDemoTheme(sql) !== null;
}

// 見本を入れられるのは、ルームを作った人だけ。
export function isRoomCreator(sql: SqlStorage, userId: string): boolean {
  return (
    sql
      .exec(
        "SELECT 1 FROM room_creation_marker WHERE id = 1 AND host_id = ?1",
        userId,
      )
      .toArray().length > 0
  );
}

export function readDemoRoom(sql: SqlStorage, userId: string): DemoRoom | null {
  const theme = getDemoTheme(sql);
  return theme ? { theme, isFacilitator: isRoomCreator(sql, userId) } : null;
}

// 共有のステップに入って盤面へ出た見本のアイデアを、重ならないよう 2 軸マップに散らして置く。
export function placeDemoIdeas(sql: SqlStorage): void {
  const theme = getDemoTheme(sql);
  if (!theme) return;
  DEMO_THEMES[theme].notes[3].forEach((content, index) => {
    const position = DEMO_IDEA_POSITIONS[index];
    if (position)
      sql.exec(
        "UPDATE notes SET x = ?1, y = ?2 WHERE phase = 3 AND visibility = 'shared' AND content = ?3",
        position.x,
        position.y,
        content,
      );
  });
}

const SOLO_COLUMNS = 2;
const SOLO_GAP = 24;

// 1 人で見ているデモの共有：ふつうは横 1 列に並び、スマホでは縮んで読めない。2 列に並べ直す。
// 来た人がいるときは、ほかの人の付箋と重ねないよう今までの並びのままにする。
export function placeSoloDemoNotes(sql: SqlStorage, phase: 1 | 2): void {
  const notes = listSharedNotes(sql, phase).sort(
    (a, b) => a.y - b.y || a.x - b.x,
  );
  if (notes.length === 0) return;
  const left = Math.min(...notes.map(({ x }) => x));
  let top = Math.min(...notes.map(({ y }) => y));
  for (let start = 0; start < notes.length; start += SOLO_COLUMNS) {
    const row = notes.slice(start, start + SOLO_COLUMNS);
    row.forEach((note, column) => {
      sql.exec(
        "UPDATE notes SET x = ?1, y = ?2 WHERE id = ?3",
        left + column * (NOTE_WIDTH + SOLO_GAP),
        top,
        note.id,
      );
    });
    top +=
      Math.max(
        ...row.map(({ content, fontSize }) => getNoteHeight(content, fontSize)),
      ) + SOLO_GAP;
  }
}

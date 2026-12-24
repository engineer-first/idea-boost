import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_SPAWN_JITTER,
  NOTE_SPAWN_X_MIN,
  NOTE_SPAWN_Y_MIN,
  NOTE_WIDTH,
} from "../../contracts/board";
import {
  DEMO_IDEA_POSITIONS,
  DEMO_THEMES,
  type DemoRoom,
  DemoThemeIdSchema,
} from "../../contracts/demo-room";
import type { DemoThemeId } from "../../contracts/demo-theme-id";
import type { PhaseNumber } from "../../contracts/room-flow";
import { getMemberColor, listMembers } from "./members";
import {
  insertNote,
  listSharedNotes,
  type NoteRow,
  nextStackOrder,
} from "./notes";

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

// まだ無い見本の付箋を、書いた人の手元の付箋として入れ、入れた物を返す。配信は呼び出し元が行う。
export function insertSampleNotes(
  sql: SqlStorage,
  theme: DemoThemeId,
  phase: PhaseNumber,
  authorId: string,
): NoteRow[] {
  const present = new Set(
    sql
      .exec<{ content: string }>(
        "SELECT content FROM notes WHERE phase = ?1 AND author_id = ?2",
        phase,
        authorId,
      )
      .toArray()
      .map(({ content }) => content),
  );
  const color = getMemberColor(sql, authorId) ?? "yellow";
  const start = Date.now();
  return DEMO_THEMES[theme].notes[phase].flatMap((content, index) => {
    if (present.has(content)) return [];
    // 並び順を保つため、作った時刻を 1 ミリ秒ずつずらす。
    const now = new Date(start + index).toISOString();
    const note: NoteRow = {
      id: crypto.randomUUID(),
      author_id: authorId,
      content,
      visibility: "private",
      color,
      font_size: NOTE_DEFAULT_FONT_SIZE,
      x: NOTE_SPAWN_X_MIN + Math.random() * NOTE_SPAWN_JITTER,
      y: NOTE_SPAWN_Y_MIN + Math.random() * NOTE_SPAWN_JITTER,
      stack_order: nextStackOrder(sql),
      created_at: now,
      updated_at: now,
      phase,
      excluded: false,
    };
    insertNote(sql, note);
    return [note];
  });
}

// 見本が入る前に「次へ」を押しても、空のまま進んで行き止まりにしない（候補の無い投票・決定へは進めないため）。
// 共有に出る付箋（いる人が書いた物・共有済みの物）が 1 枚でもあれば、進めるので足さない。
// 抜けた人の手元の付箋は共有に出ないので数えない。
export function fillEmptyDemoPhase(sql: SqlStorage, phase: PhaseNumber): void {
  const theme = getDemoTheme(sql);
  if (!theme) return;
  const members = listMembers(sql);
  const written = sql
    .exec<{ content: string }>(
      `SELECT content FROM notes WHERE phase = ?1 AND excluded = 0
         AND (visibility = 'shared' OR author_id IN (SELECT user_id FROM members))`,
      phase,
    )
    .toArray()
    .some(({ content }) => content.trim() !== "");
  if (written) return;
  const author =
    members.find(({ userId }) => isRoomCreator(sql, userId)) ?? members[0];
  if (author) insertSampleNotes(sql, theme, phase, author.userId);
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

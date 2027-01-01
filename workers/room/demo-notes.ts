// 発表・レビューで「付箋がたくさん出た状態から AI がまとめる」所を見せるための、作り物の付箋。
// 本文は contracts/demo-notes.ts。整理のステップ（1-3）でだけ入れられる（受ける工程は message-rules.ts）。
import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "../../contracts/board";
import { DEMO_NOTE_SETS } from "../../contracts/demo-notes";
import { AUTO_GROUPING_NOTE_LIMIT } from "./auto-grouping";
import { isRoomClosed } from "./completed-rooms";
import type { MessageHandlers } from "./handler-context";
import { getMemberColor, isMember } from "./members";
import {
  broadcastNoteInserted,
  insertNote,
  listSharedNotes,
  type NoteRow,
  nextStackOrder,
} from "./notes";

const PHASE = 1;
const COLUMNS = 8;
// 整理のステップは近い付箋（60px 以内）を自動で 1 つの枠にまとめる。散らした付箋が
// まとまらないよう、ずらした後も付箋の間が 60px より広く空くようにする。
const GAP = 100;
const JITTER = 15;
const ORIGIN = { x: 200, y: 200 };

// 同じ話題の付箋が隣り合わないよう混ぜ（shuffle）、少しずつずらして並べる（人が出したままの盤面に見せる）。
// 行の高さは、その行でいちばん背の高い付箋に合わせる。
export function scatterDemoNotes(
  contents: readonly string[],
  top: number,
  random: () => number = Math.random,
): { x: number; y: number }[] {
  const jitter = () => Math.round((random() * 2 - 1) * JITTER);
  const positions: { x: number; y: number }[] = [];
  let rowTop = top;
  for (let start = 0; start < contents.length; start += COLUMNS) {
    const row = contents.slice(start, start + COLUMNS);
    row.forEach((_, column) => {
      positions.push({
        x: ORIGIN.x + column * (NOTE_WIDTH + GAP) + jitter(),
        y: rowTop + jitter(),
      });
    });
    rowTop +=
      Math.max(
        ...row.map((content) => getNoteHeight(content, NOTE_DEFAULT_FONT_SIZE)),
      ) + GAP;
  }
  return positions;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

export const demoNoteHandlers: MessageHandlers<"demo:notes:add"> = {
  "demo:notes:add": (ctx, message) => {
    // 押した本人が知らないと直せない断り（1 人のルームでない・上限）は、失敗の印を付けて画面に出す。
    const refuse = (text: string, failure = false) =>
      ctx.reply({
        type: "error",
        code: "forbidden",
        message: text,
        ...(failure ? { kind: "failure" as const } : {}),
      });
    if (!isMember(ctx.sql, ctx.userId) || isRoomClosed(ctx.sql)) {
      refuse("デモの付箋を入れられません。");
      return;
    }
    // 本番の実際の会を作り物の付箋で汚さないよう、発表者が 1 人で作ったルームだけに入れる。
    const memberCount = ctx.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM members")
      .one().count;
    if (memberCount !== 1) {
      refuse("デモの付箋は、自分 1 人のルームにだけ入れられます。", true);
      return;
    }
    const texts = DEMO_NOTE_SETS[message.set];
    // 同じセットを二度入れて同じ付箋が並ばないようにする（盤面に残る本文で判定する）。
    const present = new Set(
      listSharedNotes(ctx.sql, PHASE).map((note) => note.content),
    );
    if (texts.some((text) => present.has(text))) {
      refuse("このデモの付箋は、もう入っています。");
      return;
    }
    const existing = ctx.sql
      .exec<{ count: number }>(
        "SELECT COUNT(*) AS count FROM notes WHERE phase = ?1",
        PHASE,
      )
      .one();
    if (existing.count + texts.length > AUTO_GROUPING_NOTE_LIMIT) {
      refuse(
        `付箋が多すぎるため、デモの付箋を入れられません（${AUTO_GROUPING_NOTE_LIMIT} 枚まで）。`,
        true,
      );
      return;
    }
    // 前からある共有付箋とまとまらないよう、そのいちばん下より下に置く。
    const top = Math.max(
      ORIGIN.y,
      ...listSharedNotes(ctx.sql, PHASE).map(
        (note) => note.y + getNoteHeight(note.content, note.fontSize) + GAP,
      ),
    );
    const shuffled = shuffle(texts, Math.random);
    const positions = scatterDemoNotes(shuffled, top);
    const color = getMemberColor(ctx.sql, ctx.userId) ?? "yellow";
    const now = new Date().toISOString();
    for (const [index, content] of shuffled.entries()) {
      const position = positions[index] ?? ORIGIN;
      const note: NoteRow = {
        id: crypto.randomUUID(),
        author_id: ctx.userId,
        content,
        visibility: "shared",
        color,
        font_size: NOTE_DEFAULT_FONT_SIZE,
        x: position.x,
        y: position.y,
        stack_order: nextStackOrder(ctx.sql),
        created_at: now,
        updated_at: now,
        phase: PHASE,
        excluded: false,
      };
      insertNote(ctx.sql, note);
      broadcastNoteInserted(ctx.sql, ctx.broadcaster, note);
    }
  },
};

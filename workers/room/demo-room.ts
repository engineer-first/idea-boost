// 展示のデモのルーム。作った人が 1 つのボタンを押すたびに、今のステップの見本を入れる。
// 見本の本文は contracts/demo-room.ts が持ち、画面からは送らない。AI は呼ばない。
import {
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_SPAWN_JITTER,
  NOTE_SPAWN_X_MIN,
  NOTE_SPAWN_Y_MIN,
} from "../../contracts/board";
import {
  DEMO_SKIPPED_STEPS,
  DEMO_STEP_MINUTES,
  DEMO_THEMES,
  DEMO_VOTES,
  type DemoThemeId,
} from "../../contracts/demo-room";
import {
  isLobby,
  isPersonalWritingStep,
  isResultStep,
  isVotingStep,
} from "../../contracts/phase";
import type { PhaseNumber } from "../../contracts/room-flow";
import { DOT_VOTE_LIMITS } from "../../contracts/room-protocol";
import { STEP_KEYS } from "../../contracts/step-minutes";
import { decisionHandlers } from "./decision-handlers";
import { getDecision } from "./decisions";
import { getDemoTheme, isRoomCreator } from "./demo-room-store";
import {
  type HandlerCtx,
  type MessageHandlers,
  replyForbidden,
} from "./handler-context";
import { getMemberColor, isMember } from "./members";
import { broadcastVotingStatusIfChanged } from "./note-handlers";
import {
  broadcastNoteInserted,
  broadcastVoteUpdated,
  findNote,
  insertNote,
  listSharedNotes,
  type NoteRow,
  nextStackOrder,
} from "./notes";
import { getPhase, getPhaseRevision } from "./phase";
import { addUserNoteVote, countUserVotes, hasCompletedVoting } from "./votes";

export const demoRoomHandlers: MessageHandlers<"demo:setup" | "demo:fill"> = {
  "demo:setup": (ctx, message) => {
    if (
      ctx.authorizeMutation?.() === false ||
      !isMember(ctx.sql, ctx.userId) ||
      !isRoomCreator(ctx.sql, ctx.userId) ||
      !isLobby(getPhase(ctx.sql))
    ) {
      replyForbidden(ctx);
      return;
    }
    ctx.storage.transactionSync(() => {
      ctx.sql.exec(
        "INSERT INTO demo_room(id, theme) VALUES(1, ?1) ON CONFLICT(id) DO UPDATE SET theme = excluded.theme",
        message.theme,
      );
      for (const table of ["flow_steps", "skipped_steps", "step_minutes"])
        ctx.sql.exec(`DELETE FROM ${table}`);
      for (const key of DEMO_SKIPPED_STEPS)
        ctx.sql.exec("INSERT INTO skipped_steps(step_key) VALUES(?1)", key);
      for (const key of STEP_KEYS)
        ctx.sql.exec(
          "INSERT INTO step_minutes(step, minutes) VALUES(?1, ?2)",
          key,
          DEMO_STEP_MINUTES,
        );
    });
    // デモの印と設定は、全員へ snapshot でまとめて届ける。
    ctx.refreshSnapshots();
  },

  "demo:fill": async (ctx, message) => {
    const theme = getDemoTheme(ctx.sql);
    const phase = getPhase(ctx.sql);
    if (
      ctx.authorizeMutation?.() === false ||
      theme === null ||
      !isMember(ctx.sql, ctx.userId) ||
      !isRoomCreator(ctx.sql, ctx.userId) ||
      phase.kind !== "step"
    ) {
      replyForbidden(ctx);
      return;
    }
    // ステップが変わった後に届いた押し直しは、次のステップに入れない。
    if (getPhaseRevision(ctx.sql) !== message.expectedPhaseRevision) return;
    if (isPersonalWritingStep(phase)) addSampleNotes(ctx, theme, phase.phase);
    else if (isVotingStep(phase)) addSampleVotes(ctx, theme, phase.phase);
    else if (isResultStep(phase)) await decideSample(ctx, theme, phase.phase);
  },
};

// 書くステップ：作った人の手元の付箋として入れる。ふつうと同じく、共有のステップで全員に出る。
function addSampleNotes(
  ctx: HandlerCtx,
  theme: DemoThemeId,
  phase: PhaseNumber,
): void {
  const texts = DEMO_THEMES[theme].notes[phase];
  const present = new Set(
    ctx.sql
      .exec<{ content: string }>(
        "SELECT content FROM notes WHERE phase = ?1 AND author_id = ?2",
        phase,
        ctx.userId,
      )
      .toArray()
      .map(({ content }) => content),
  );
  const color = getMemberColor(ctx.sql, ctx.userId) ?? "yellow";
  const start = Date.now();
  texts.forEach((content, index) => {
    if (present.has(content)) return;
    // 並び順を保つため、作った時刻を 1 ミリ秒ずつずらす。
    const now = new Date(start + index).toISOString();
    const note: NoteRow = {
      id: crypto.randomUUID(),
      author_id: ctx.userId,
      content,
      visibility: "private",
      color,
      font_size: NOTE_DEFAULT_FONT_SIZE,
      x: NOTE_SPAWN_X_MIN + Math.random() * NOTE_SPAWN_JITTER,
      y: NOTE_SPAWN_Y_MIN + Math.random() * NOTE_SPAWN_JITTER,
      stack_order: nextStackOrder(ctx.sql),
      created_at: now,
      updated_at: now,
      phase,
      excluded: false,
    };
    insertNote(ctx.sql, note);
    broadcastNoteInserted(ctx.sql, ctx.broadcaster, note);
  });
}

// 見本の付箋を、見本の並び順で返す。除外された物・消された物は含めない。
function listSampleNotes(
  ctx: HandlerCtx,
  theme: DemoThemeId,
  phase: PhaseNumber,
): string[] {
  const shared = listSharedNotes(ctx.sql, phase).filter(
    (note) => !note.excluded,
  );
  return DEMO_THEMES[theme].notes[phase].flatMap((content) => {
    const note = shared.find((candidate) => candidate.content === content);
    return note ? [note.id] : [];
  });
}

// 投票のステップ：見本の 3 人分の票と、作った人の残りの票を入れる。来た人の票はそのまま足される。
function addSampleVotes(
  ctx: HandlerCtx,
  theme: DemoThemeId,
  phase: PhaseNumber,
): void {
  const noteIds = listSampleNotes(ctx, theme, phase);
  const first = noteIds[0];
  if (first === undefined) return;
  const pick = (index: number) => noteIds[index] ?? first;
  const votes = (
    userId: string,
    { subjective, objective }: (typeof DEMO_VOTES)[number],
  ) => {
    const add = (kind: "subjective" | "objective", targets: number[]) => {
      const left =
        DOT_VOTE_LIMITS[kind] - countUserVotes(ctx.sql, userId, kind, phase);
      for (const index of targets.slice(0, Math.max(0, left)))
        addUserNoteVote(ctx.sql, pick(index), userId, kind);
    };
    add("subjective", [subjective]);
    add("objective", [...objective]);
  };
  const wasComplete = hasCompletedVoting(ctx.sql, ctx.userId, phase);
  ctx.storage.transactionSync(() => {
    // 見本の票の持ち主は参加者ではないので、参加者の一覧・投票の完了には数えない。
    DEMO_VOTES.forEach((vote, index) => {
      votes(`demo-voter-${index + 1}`, vote);
    });
    votes(ctx.userId, { subjective: 0, objective: [0, 1, 2] });
  });
  for (const noteId of noteIds) {
    const row = findNote(ctx.sql, noteId);
    if (row) broadcastVoteUpdated(ctx.sql, ctx.broadcaster, row, ctx.userId);
  }
  broadcastVotingStatusIfChanged(ctx, wasComplete);
}

// 決定のステップ：いちばん票が集まった付箋（票が無ければ見本の先頭）を決める。
async function decideSample(
  ctx: HandlerCtx,
  theme: DemoThemeId,
  phase: PhaseNumber,
): Promise<void> {
  if (getDecision(ctx.sql, phase)) return;
  const voted = ctx.sql
    .exec<{ id: string }>(
      `SELECT n.id FROM notes n INNER JOIN note_vote_stickers v ON v.note_id = n.id
       WHERE n.phase = ?1 AND n.visibility = 'shared' AND n.excluded = 0
       GROUP BY n.id
       ORDER BY SUM(CASE WHEN v.kind = 'subjective' THEN 5 ELSE 1 END) DESC, n.created_at
       LIMIT 1`,
      phase,
    )
    .toArray()[0]?.id;
  const noteId =
    voted ??
    listSampleNotes(ctx, theme, phase)[0] ??
    listSharedNotes(ctx.sql, phase).find((note) => !note.excluded)?.id;
  if (!noteId) {
    replyForbidden(ctx);
    return;
  }
  await decisionHandlers["note:decide"](ctx, { type: "note:decide", noteId });
}

// 参加者がつないだ AI の席（ADR 0055）。席は members に入れない別の表に持ち、
// 付箋の author_id・票の user_id に席の ID を入れる。発表順・接続中の人数・投票の完了には数えない。
// AI が見るのは、ルームのテーマと、盤面に共有された付箋と AI 自身の付箋だけ。書き手の名前・ほかの人の個人の付箋は渡さない。
// AI ができるのは、書くステップで書くことと、投票のステップで投票することだけ。

import {
  AI_HUMAN_NOTES_FIRST,
  AI_NOTES_PER_STEP,
  AI_SEAT_CALL_LIMIT,
  AI_SEATS_PER_ROOM,
  AI_VIEW_NOTES_MAX,
  type AiAction,
  type AiRoomView,
  type AiSeatResult,
  type AiViewNote,
} from "../../contracts/ai-participant";
import {
  getNoteHeight,
  IDEA_VALUE_FEASIBILITY_MAP_RANGE,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_SPAWN_JITTER,
  NOTE_SPAWN_X_MIN,
  NOTE_SPAWN_Y_MIN,
} from "../../contracts/board";
import { placeFreeBoardNote } from "../../contracts/free-board-placement";
import {
  getRoomPhaseLabel,
  isIdeaSharingStep,
  isPersonalWritingStep,
  isVotingStep,
  notePhaseOf,
  type RoomPhase,
  stepKindOf,
} from "../../contracts/phase";
import {
  type AiSeat,
  DOT_VOTE_LIMITS,
  type DotVoteKind,
} from "../../contracts/room-protocol";
import type { RoomBroadcaster } from "./broadcast";
import { mayEnterContinuation } from "./canvas-continuation";
import { isRoomClosed } from "./completed-rooms";
import { getCarryovers } from "./decisions";
import { isEntryLocked } from "./entry-lock";
import { isMember, listMembers } from "./members";
import { listFreeBoardFootprints } from "./note-handlers";
import {
  findNote,
  insertNote,
  type NoteRow,
  nextStackOrder,
  publishNote,
} from "./notes";
import { getPhase, getPhaseRevision } from "./phase-store";
import { getRoomName } from "./room-name";
import { getTimerState } from "./timer";
import { addUserNoteVote, countUserNoteVotes, countUserVotes } from "./votes";

/** AI の付箋の色。画面は印（aiAuthored）で形と色を変えるので、保存する色は目安。 */
const AI_NOTE_COLOR = "sky" as const;
/** 待つときに、次に読むまでの目安。 */
const WAIT_READ_SECONDS = 15;

type SeatVia = "member" | "invite";
type SeatRow = {
  seat_id: string;
  owner_user_id: string;
  via: SeatVia;
  calls: number;
  detached_at: number | null;
  /** 参加者がルームから外した時刻。あれば、この席は戻さない。 */
  removed_at: number | null;
};
/** 持ち主が今もその形でルームに入れるか。抜けた・外された・締め切った後は使わせない。RoomDO が渡す。 */
export type AiSeatGate = (ownerUserId: string, via: SeatVia) => boolean;

/** 席の無い・使えないルームと、無いルームは同じ文で断る。 */
export const AI_SEAT_MISSING =
  "このルームに AI の席がありません。先に join_room で参加してください。";

/** 参加者の一覧に出す、今いる AI の席。持ち主が外した席は出さない（行は付箋と票の印のために残る）。 */
export function listAiSeats(sql: SqlStorage): AiSeat[] {
  return sql
    .exec<{ seat_id: string }>(
      "SELECT seat_id FROM ai_seats WHERE detached_at IS NULL ORDER BY created_at, seat_id",
    )
    .toArray()
    .map((row) => ({ seatId: row.seat_id }));
}

/** 付箋・票の射影で「AI が書いた」印を付けるための、席の ID の集合。外した席も含める。 */
export function listAiSeatIds(sql: SqlStorage): Set<string> {
  return new Set(
    sql
      .exec<{ seat_id: string }>("SELECT seat_id FROM ai_seats")
      .toArray()
      .map((row) => row.seat_id),
  );
}

/**
 * 持ち主が AI を外した。席の行は付箋と票の印のために残し、参加者の一覧と道具から外す。
 * 持ち主は残すので、つなぎ直して join_room すれば同じ席に戻る（票・枚数・回数は続きから）。
 */
export function detachAiSeat(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  ownerUserId: string,
): void {
  const seat = findSeat(sql, ownerUserId);
  if (!seat || seat.detached_at !== null) return;
  sql.exec(
    "UPDATE ai_seats SET detached_at = ?2 WHERE seat_id = ?1",
    seat.seat_id,
    Date.now(),
  );
  broadcaster.broadcastToAll({ type: "ai-seat:left", seatId: seat.seat_id });
}

/**
 * 参加者が外した席の detached_at に入れる時刻。前の版に戻すと removed_at は読まれず、外した後の許可なら
 * 席に戻れてしまうので、どの許可の時刻よりも後にする。
 */
const NEVER_REJOIN_AT = Number.MAX_SAFE_INTEGER;

/**
 * 参加者が AI の席をルームから外した。席の行は付箋と票の印のために残す。持ち主が外した席（detachAiSeat）と
 * 違い、同じ人の AI はつなぎ直しても招待コードでも、このルームには戻れない（AI の持ち主は画面に出ないので、
 * 外した人が戻ってきたことに気づけない）。席が無い・もう外してあるなら false。
 */
export function removeAiSeat(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  seatId: string,
): boolean {
  const seat = sql
    .exec<{ detached_at: number | null }>(
      "SELECT detached_at FROM ai_seats WHERE seat_id = ?1 AND removed_at IS NULL",
      seatId,
    )
    .toArray()[0];
  if (!seat) return false;
  sql.exec(
    "UPDATE ai_seats SET removed_at = ?2, detached_at = ?3 WHERE seat_id = ?1",
    seatId,
    Date.now(),
    NEVER_REJOIN_AT,
  );
  if (seat.detached_at === null)
    broadcaster.broadcastToAll({ type: "ai-seat:left", seatId });
  return true;
}

function findSeat(sql: SqlStorage, ownerUserId: string): SeatRow | null {
  return (
    sql
      .exec<SeatRow>(
        "SELECT seat_id, owner_user_id, via, calls, detached_at, removed_at FROM ai_seats WHERE owner_user_id = ?1",
        ownerUserId,
      )
      .toArray()[0] ?? null
  );
}

/** この人の AI の席があるか。外した席も、つなぎ直せば戻れるので含める。 */
export function hasAiSeat(sql: SqlStorage, ownerUserId: string): boolean {
  return findSeat(sql, ownerUserId) !== null;
}

/**
 * 参加者がルームを離れた。招待コードで先に入った AI の席も、参加者の席として扱い、
 * 本人が入り直すまで使えないようにする（参加してから作った席と同じ）。
 */
export function suspendAiSeat(sql: SqlStorage, ownerUserId: string): void {
  sql.exec(
    "UPDATE ai_seats SET via = 'member' WHERE owner_user_id = ?1",
    ownerUserId,
  );
}

/** 退会した人の AI の席は残し（付箋の印のため）、本人とのつながりだけを切る。 */
export function forgetAiSeatOwner(sql: SqlStorage, ownerUserId: string): void {
  sql.exec(
    "UPDATE ai_seats SET owner_user_id = seat_id WHERE owner_user_id = ?1",
    ownerUserId,
  );
}

const AI_SEAT_DISCONNECTED =
  "この AI は外されています。利用者につなぎ直してもらってください。";
/** 入れない理由を分けずに断る文。 */
export const AI_SEAT_NOT_ALLOWED = "このルームには入れません。";
const refused = (reason: string) => ({ kind: "refused" as const, reason });

/**
 * 席を作る（もうあれば同じ席を返す）。入れるかの判定（本人が参加者か、招待コードを知っているか）は
 * 呼び出し側が済ませてから呼ぶ。閉じたルームには入れない。connectedAt は、呼んだトークンの元の
 * 許可をした時刻（記録の無い古い許可は null）。
 */
export function joinAiSeat(
  sql: SqlStorage,
  broadcaster: RoomBroadcaster,
  ownerUserId: string,
  via: SeatVia,
  connectedAt: number | null,
): AiSeatResult<{ seatId: string }> {
  if (isRoomClosed(sql)) return refused("このルームは終わっています。");
  const existing = findSeat(sql, ownerUserId);
  if (existing) {
    if (existing.removed_at !== null) return refused(AI_SEAT_NOT_ALLOWED);
    // 外した席に、外した後につなぎ直した AI が入り直したら、同じ席に戻す。外す前の許可のトークンは、
    // 無効が行き渡るまで（1 分ほど）使えることがあるので、ここで断る。
    if (existing.detached_at !== null) {
      if (connectedAt === null || connectedAt < existing.detached_at)
        return refused(AI_SEAT_DISCONNECTED);
      // 入った順も今にする。開いたままの人の一覧（最後に足す）と、読み直した人の一覧の並びをそろえる。
      sql.exec(
        "UPDATE ai_seats SET detached_at = NULL, created_at = ?2 WHERE seat_id = ?1",
        existing.seat_id,
        Date.now(),
      );
      broadcaster.broadcastToAll({
        type: "ai-seat:joined",
        seat: { seatId: existing.seat_id },
      });
    }
    // 招待コードで作った席に、参加者になってから入り直したら、参加者の席として扱う。
    if (existing.via !== via && via === "member")
      sql.exec(
        "UPDATE ai_seats SET via = 'member' WHERE seat_id = ?1",
        existing.seat_id,
      );
    return { kind: "ok", value: { seatId: existing.seat_id } };
  }
  // 持ち主が外した席も数える（外してはつなぎ直して席を増やせないように）。参加者が外した席は戻らないので、
  // ほかの人の AI が入る場所をふさがないよう数えない。
  const count = Number(
    sql
      .exec("SELECT COUNT(*) AS count FROM ai_seats WHERE removed_at IS NULL")
      .one().count,
  );
  if (count >= AI_SEATS_PER_ROOM)
    return refused(
      `このルームに入れる AI は ${AI_SEATS_PER_ROOM} つまでです。`,
    );
  const seatId = crypto.randomUUID();
  sql.exec(
    "INSERT INTO ai_seats (seat_id, owner_user_id, via, created_at) VALUES (?1, ?2, ?3, ?4)",
    seatId,
    ownerUserId,
    via,
    Date.now(),
  );
  broadcaster.broadcastToAll({ type: "ai-seat:joined", seat: { seatId } });
  return { kind: "ok", value: { seatId } };
}

/** 道具を呼ぶたびに数える。上限を超えた席は以後の操作を断る。 */
function takeSeat(
  sql: SqlStorage,
  ownerUserId: string,
  count: boolean,
  gate: AiSeatGate,
): SeatRow | string {
  const seat = findSeat(sql, ownerUserId);
  if (!seat || seat.detached_at !== null || !gate(seat.owner_user_id, seat.via))
    return AI_SEAT_MISSING;
  if (seat.calls >= AI_SEAT_CALL_LIMIT)
    return "このルームで AI が使える回数の上限に達しました。";
  if (count)
    sql.exec(
      "UPDATE ai_seats SET calls = calls + 1 WHERE seat_id = ?1",
      seat.seat_id,
    );
  return seat;
}

/** 人が先：AI が書き始めるまでに、あと何枚人が書けばよいか。 */
function humanNotesNeeded(
  sql: SqlStorage,
  ownerUserId: string,
  notePhase: number,
): number {
  const members = listMembers(sql).map(({ userId }) => userId);
  // 持ち主が参加者ならその人、ゲストで入っているなど参加者でなければ、いちばん書いた人を見る。
  const people = members.includes(ownerUserId) ? [ownerUserId] : members;
  let most = 0;
  for (const userId of people) {
    const written = Number(
      sql
        .exec(
          "SELECT COUNT(*) AS count FROM notes WHERE author_id = ?1 AND phase = ?2 AND TRIM(content) <> ''",
          userId,
          notePhase,
        )
        .one().count,
    );
    most = Math.max(most, written);
  }
  const needed = Math.max(0, AI_HUMAN_NOTES_FIRST - most);
  // 参加者でない持ち主には、ほかの人の手元の枚数を数で渡さない（書けるかどうかだけ）。
  if (people.length === 1 && people[0] === ownerUserId) return needed;
  return needed > 0 ? AI_HUMAN_NOTES_FIRST : 0;
}

/** このステップで AI が書いた付箋（まだ盤面に出していないもの）の数。 */
function countAiStepNotes(
  sql: SqlStorage,
  seatId: string,
  notePhase: number,
): number {
  return Number(
    sql
      .exec(
        "SELECT COUNT(*) AS count FROM notes WHERE author_id = ?1 AND phase = ?2 AND visibility = 'private'",
        seatId,
        notePhase,
      )
      .one().count,
  );
}

/** AI が票を入れられる付箋（共有され、候補から外れておらず、AI 自身のものでない）。 */
function isVotableNote(
  row: NoteRow | null,
  seatId: string,
  notePhase: number,
): row is NoteRow {
  return (
    row !== null &&
    row.phase === notePhase &&
    row.visibility === "shared" &&
    !row.excluded &&
    row.author_id !== seatId &&
    row.content.trim() !== ""
  );
}

function remainingSeconds(sql: SqlStorage): number | null {
  const timer = getTimerState(sql);
  if (timer.status === "running")
    return Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
  if (timer.status === "paused") return Math.ceil(timer.remainingMs / 1000);
  return null;
}

function decidedOf(sql: SqlStorage, phase: RoomPhase): AiRoomView["decided"] {
  const decided: AiRoomView["decided"] = {};
  for (const carryover of getCarryovers(sql, notePhaseOf(phase) ?? 4)) {
    if (carryover.phase === 1) decided.issue = carryover.content;
    if (carryover.phase === 2) decided.question = carryover.content;
  }
  return decided;
}

function viewNotes(
  sql: SqlStorage,
  seatId: string,
  notePhase: number,
  voting: boolean,
): AiViewNote[] {
  const rows = sql
    .exec<{
      id: string;
      author_id: string;
      content: string;
      excluded: number;
    }>(
      `SELECT id, author_id, content, excluded FROM notes
       WHERE phase = ?1 AND (visibility = 'shared' OR author_id = ?2) AND TRIM(content) <> ''
       ORDER BY created_at DESC, id DESC LIMIT ?3`,
      notePhase,
      seatId,
      AI_VIEW_NOTES_MAX,
    )
    .toArray()
    .reverse();
  return rows.map((row) => ({
    id: row.id,
    content: row.content,
    mine: row.author_id === seatId,
    excluded: row.excluded === 1,
    ...(voting
      ? {
          myVotes: {
            subjective: countUserNoteVotes(sql, row.id, seatId, "subjective"),
            objective: countUserNoteVotes(sql, row.id, seatId, "objective"),
          },
        }
      : {}),
  }));
}

function buildView(sql: SqlStorage, roomId: string, seat: SeatRow): AiRoomView {
  const phase = getPhase(sql);
  const closed = isRoomClosed(sql);
  const notePhase = notePhaseOf(phase);
  const theme = getRoomName(sql)?.trim();
  const base = {
    roomId,
    ...(theme ? { theme } : {}),
    phaseRevision: getPhaseRevision(sql),
    phase: phase.kind === "step" ? phase.phase : null,
    stepKind: stepKindOf(phase),
    stepLabel: closed ? "完了" : getRoomPhaseLabel(phase),
    remainingSeconds: closed ? null : remainingSeconds(sql),
    decided: decidedOf(sql, phase),
  };
  const view = (
    status: AiRoomView["status"],
    action: AiAction,
    guide: string,
    extra: Partial<AiRoomView> = {},
  ): AiRoomView => ({
    ...base,
    status,
    action,
    guide,
    notes:
      notePhase === null || closed
        ? []
        : viewNotes(sql, seat.seat_id, notePhase, isVotingStep(phase)),
    nextReadSeconds:
      action === "done" ? 0 : action === "wait" ? WAIT_READ_SECONDS : 0,
    ...extra,
  });
  if (closed)
    return view(
      "completed",
      "done",
      "ルームは終わりました。参加はここまでです。",
    );
  if (phase.kind === "lobby")
    return view(
      "lobby",
      "wait",
      "開始を待っています。read_room を wait: true で呼び続けてください。",
    );
  if (phase.kind === "free" || notePhase === null)
    return view(
      "free",
      "wait",
      "フリーボードでは、AI は書けません。人が進めるのを待ってください。",
    );
  if (isPersonalWritingStep(phase)) {
    const written = countAiStepNotes(sql, seat.seat_id, notePhase);
    const waiting = humanNotesNeeded(sql, seat.owner_user_id, notePhase);
    const write = {
      written,
      limit: AI_NOTES_PER_STEP,
      waitingForHumanNotes: waiting,
    };
    if (written >= AI_NOTES_PER_STEP)
      return view(
        "step",
        "wait",
        "このステップで書ける枚数まで書きました。次のステップを待ってください。",
        { write },
      );
    if (waiting > 0)
      return view(
        "step",
        "wait",
        `人が先に書きます。あと ${waiting} 枚、人が書いたら書けます。`,
        { write },
      );
    return view(
      "step",
      "write",
      `write_note で付箋を書いてください（あと ${AI_NOTES_PER_STEP - written} 枚まで）。人の付箋の言い換えではなく、別の見方を短く。付箋は共有のステップで盤面に出ます。続けて書くときは wait を付けずに呼び、書き終えたら wait: true で次のステップを待ってください。`,
      { write },
    );
  }
  if (isVotingStep(phase)) {
    const vote = {
      subjectiveLeft: Math.max(
        0,
        DOT_VOTE_LIMITS.subjective -
          countUserVotes(sql, seat.seat_id, "subjective", notePhase),
      ),
      objectiveLeft: Math.max(
        0,
        DOT_VOTE_LIMITS.objective -
          countUserVotes(sql, seat.seat_id, "objective", notePhase),
      ),
    };
    const candidates = sql
      .exec<{ id: string }>(
        "SELECT id FROM notes WHERE phase = ?1 AND visibility = 'shared'",
        notePhase,
      )
      .toArray()
      .some(({ id }) =>
        isVotableNote(findNote(sql, id), seat.seat_id, notePhase),
      );
    if (candidates && vote.subjectiveLeft + vote.objectiveLeft > 0)
      return view(
        "step",
        "vote",
        "vote で票を入れてください。イチオシ（subjective）は 1 票、いいね（objective）は 3 票。AI 自身の付箋には入れられません。決めるのは人です。続けて入れるときは wait を付けずに呼び、入れ終えたら wait: true で待ってください。",
        { vote },
      );
    return view(
      "step",
      "wait",
      "票を入れ終えました。人が投票を終えるのを待ってください。",
      { vote },
    );
  }
  return view(
    "step",
    "wait",
    "このステップでは AI のすることはありません。人が進めるのを待ってください。",
  );
}

/** AI に今の盤面を渡す。count が false なら回数に数えない（待つ間の読み直し）。 */
export function readAiRoom(
  sql: SqlStorage,
  roomId: string,
  ownerUserId: string,
  count: boolean,
  gate: AiSeatGate,
): AiSeatResult<AiRoomView> {
  const seat = takeSeat(sql, ownerUserId, count, gate);
  if (typeof seat === "string") return refused(seat);
  return { kind: "ok", value: buildView(sql, roomId, seat) };
}

/** 書くステップで、AI の席の付箋を書く。付箋は本人だけの付箋として置き、共有のステップで盤面に出す。 */
export function writeAiNote(
  sql: SqlStorage,
  roomId: string,
  ownerUserId: string,
  content: string,
  gate: AiSeatGate,
): AiSeatResult<AiRoomView> {
  const seat = takeSeat(sql, ownerUserId, true, gate);
  if (typeof seat === "string") return refused(seat);
  const phase = getPhase(sql);
  const notePhase = notePhaseOf(phase);
  if (isRoomClosed(sql) || notePhase === null || !isPersonalWritingStep(phase))
    return refused(
      "今は書くステップではありません。read_room で今のステップを確かめてください。",
    );
  if (countAiStepNotes(sql, seat.seat_id, notePhase) >= AI_NOTES_PER_STEP)
    return refused(
      `このステップで AI が書けるのは ${AI_NOTES_PER_STEP} 枚までです。`,
    );
  const waiting = humanNotesNeeded(sql, seat.owner_user_id, notePhase);
  if (waiting > 0)
    return refused(
      `人が先に書きます。あと ${waiting} 枚、人が書いたら書けます。read_room を wait: true で呼んで待ってください。`,
    );
  const now = new Date().toISOString();
  insertNote(sql, {
    id: crypto.randomUUID(),
    author_id: seat.seat_id,
    content,
    visibility: "private",
    color: AI_NOTE_COLOR,
    font_size: NOTE_DEFAULT_FONT_SIZE,
    x: NOTE_SPAWN_X_MIN + Math.random() * NOTE_SPAWN_JITTER,
    y: NOTE_SPAWN_Y_MIN + Math.random() * NOTE_SPAWN_JITTER,
    stack_order: nextStackOrder(sql),
    created_at: now,
    updated_at: now,
    phase: notePhase,
    excluded: false,
  });
  return { kind: "ok", value: buildView(sql, roomId, seat) };
}

/** 投票のステップで、AI の席の票を入れる。数は人と同じ（イチオシ 1・いいね 3）。 */
export function voteAiNote(
  sql: SqlStorage,
  roomId: string,
  ownerUserId: string,
  noteId: string,
  kind: DotVoteKind,
  gate: AiSeatGate,
): AiSeatResult<AiRoomView> {
  const seat = takeSeat(sql, ownerUserId, true, gate);
  if (typeof seat === "string") return refused(seat);
  const phase = getPhase(sql);
  const notePhase = notePhaseOf(phase);
  if (isRoomClosed(sql) || notePhase === null || !isVotingStep(phase))
    return refused(
      "今は投票のステップではありません。read_room で今のステップを確かめてください。",
    );
  const note = findNote(sql, noteId);
  const ownNote = note?.author_id === seat.seat_id;
  if (!isVotableNote(note, seat.seat_id, notePhase))
    return refused(
      ownNote
        ? "AI 自身の付箋には票を入れられません。"
        : "その付箋には票を入れられません。read_room で今の付箋を確かめてください。",
    );
  if (
    countUserVotes(sql, seat.seat_id, kind, notePhase) >= DOT_VOTE_LIMITS[kind]
  )
    return refused(
      kind === "subjective"
        ? "イチオシはもう入れました。"
        : "いいねは 3 票とも入れました。",
    );
  addUserNoteVote(sql, noteId, seat.seat_id, kind);
  return { kind: "ok", value: buildView(sql, roomId, seat) };
}

/**
 * 共有のステップに入ったとき、AI の席が書いた付箋を発表なしで盤面に出す。置き場所はアプリが決め、人は動かせる。
 * アイデアの共有は 2 軸の上（0〜100）なので真ん中あたりに散らして置く。出した枚数を返す。
 */
export function shareAiNotesOnStepEntry(
  sql: SqlStorage,
  next: RoomPhase,
  // 手元の付箋も発表なしで一緒に出す人。接続中が 1 人のルームの本人（ADR 0037 の 1 人の例外）と、
  // 展示のデモの全員。
  sharedUserIds: readonly string[] = [],
): number {
  const notePhase = notePhaseOf(next);
  if (notePhase === null) return 0;
  // 抜けた・外された・退会した人の席の手元の付箋は、人の手元の付箋と同じく盤面に出さない。
  const aiRows = sql
    .exec<{ id: string; content: string; owner_user_id: string; via: SeatVia }>(
      `SELECT n.id, n.content, s.owner_user_id, s.via
       FROM notes n INNER JOIN ai_seats s ON s.seat_id = n.author_id
       WHERE n.phase = ?1 AND n.visibility = 'private' AND TRIM(n.content) <> ''
         AND s.detached_at IS NULL
       ORDER BY n.created_at, n.id`,
      notePhase,
    )
    .toArray()
    .filter((row) => isAiSeatUsable(sql, row.owner_user_id, row.via));
  const memberRows = sharedUserIds.flatMap((userId) =>
    sql
      .exec<{ id: string; content: string }>(
        `SELECT id, content FROM notes
         WHERE phase = ?1 AND author_id = ?2 AND visibility = 'private' AND TRIM(content) <> ''
         ORDER BY created_at, id`,
        notePhase,
        userId,
      )
      .toArray(),
  );
  // 人の付箋を先に置き、AI の付箋をその後に続ける。
  const rows: { id: string; content: string }[] = [...memberRows, ...aiRows];
  const updatedAt = new Date().toISOString();
  const map = isIdeaSharingStep(next);
  const footprints = map ? [] : listFreeBoardFootprints(sql, notePhase);
  // 書き直しで 2 回目の共有に入ったときは、前に出した AI の付箋の続きから置く。
  const alreadyShared = map
    ? Number(
        sql
          .exec(
            `SELECT COUNT(*) AS count FROM notes n
             WHERE n.phase = ?1 AND n.visibility = 'shared'
               AND (n.author_id IN (SELECT value FROM json_each(?2))
                 OR n.author_id IN (SELECT seat_id FROM ai_seats))`,
            notePhase,
            JSON.stringify(sharedUserIds),
          )
          .one().count,
      )
    : 0;
  rows.forEach(({ id, content }, index) => {
    const position = map
      ? mapPosition(alreadyShared + index)
      : placeFreeBoardNote(footprints);
    footprints.push({
      ...position,
      height: getNoteHeight(content, NOTE_DEFAULT_FONT_SIZE),
    });
    publishNote(sql, id, position.x, position.y, updatedAt);
  });
  return rows.length;
}

/**
 * 席の持ち主が、今もその形でルームに入れるか。参加者なら使える。招待コードで作った席は、
 * 人が招待コードで入るときと同じく、締め切り前で、続きのルームなら元の成果を見返せる人だけ（ADR 0044）。
 */
export function isAiSeatUsable(
  sql: SqlStorage,
  ownerUserId: string,
  via: SeatVia,
): boolean {
  if (isMember(sql, ownerUserId)) return true;
  return (
    via === "invite" &&
    !isEntryLocked(sql) &&
    mayEnterContinuation(sql, ownerUserId)
  );
}

// 2 軸の真ん中のまわりに、重ならないよう少しずつずらして置く。
function mapPosition(index: number): { x: number; y: number } {
  const { min, max } = IDEA_VALUE_FEASIBILITY_MAP_RANGE;
  const ring = [
    [0, 0],
    [12, 0],
    [-12, 0],
    [0, 12],
    [0, -12],
    [12, 12],
    [-12, -12],
    [12, -12],
    [-12, 12],
  ] as const;
  const [dx, dy] = ring[index % ring.length] ?? [0, 0];
  const drift = Math.floor(index / ring.length) * 4;
  const clamp = (value: number) => Math.min(max - 5, Math.max(min + 5, value));
  return { x: clamp(50 + dx + drift), y: clamp(50 + dy + drift) };
}

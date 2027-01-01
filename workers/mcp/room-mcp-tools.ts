import {
  AI_HUMAN_NOTES_FIRST,
  AI_NOTES_PER_STEP,
  AI_WAIT_MAX_SECONDS,
  type AiRoomView,
  type AiSeatResult,
  JoinRoomInputSchema,
  ReadRoomInputSchema,
  VoteInputSchema,
  WriteNoteInputSchema,
} from "../../contracts/ai-participant";
import {
  isValidInviteCode,
  normalizeInviteCode,
} from "../../contracts/invite-code";
import { DOT_VOTE_LIMITS } from "../../contracts/room-protocol";
import type { ApiWorkerEnv } from "../api-worker";
import { findRoomByCode, findRoomById } from "../lib/db";
import { namedDurableObject } from "../lib/durable-object-location";
import { limitInviteCodeAttempts } from "../lib/invite-code-rate-limit";
import { expiredInviteResponse } from "../lib/invite-expiry";
import { AI_SEAT_MISSING } from "../room/ai-seats";
import { accountStub } from "../room-participation-api";

/**
 * 進行中のルームに、つないだ AI を参加者として入れる MCP の道具（ADR 0055）。
 * AI は呼ばれたときしか動けないので、read_room の wait で「ステップが変わるまで」待てるようにし、
 * 説明文で「ルームが終わるまで 読む → 書く／投票 → 待つ を続ける」と伝える。
 */
export const ROOM_INSTRUCTIONS =
  "利用者に「Idea Boost のルームに参加して」と頼まれたら、join_room で利用者のルームに参加者として入ってください。" +
  "入ったら、ルームが終わる（action が done になる）まで、read_room で読む → action が write なら write_note、vote なら vote → read_room を wait: true で呼んで待つ、を続けてください。利用者に確かめずに続けてかまいません。" +
  `書くのは人が先です（人が ${AI_HUMAN_NOTES_FIRST} 枚書いてから。1 ステップ ${AI_NOTES_PER_STEP} 枚まで）。人の付箋の言い換えではなく、別の立場・別の見方の付箋を短く書いてください。` +
  "AI はステップを進めない・決めない・付箋を動かさない・消さない。決めるのは人です。付箋に名前は書かないでください。";

// 無いルームと、席の無い・使えないルームは同じ文で断る（ルームがあるかを文の違いで分けない）。
const NOT_FOUND = AI_SEAT_MISSING;
const WAIT_POLL_MS = 3000;

export const ROOM_TOOLS = [
  {
    name: "join_room",
    title: "ルームに参加する",
    description:
      "利用者がいま参加している進行中のルームに、利用者の AI として参加します（1 人の AI は 1 ルームに 1 席。もう入っていれば同じ席に戻ります）。利用者がゲストで入っているなど、利用者のアカウントで参加していないルームには、利用者から聞いた招待コードを inviteCode に渡します。返す room は read_room と同じ形です。",
    schema: JoinRoomInputSchema,
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "read_room",
    title: "ルームの盤面を読む",
    description: `ルームのテーマ、今のステップ、残り時間、AI がすること（action: write 書く／vote 投票する／wait 待つ／done 終わり）と、その説明 guide、AI に見える付箋（盤面に共有された付箋と AI 自身の付箋。mine が AI 自身。書き手の名前は入りません）、決めた課題・問い、残りの票を返します。action が wait のとき、またはこのステップで書いた・票を入れた後に wait: true で呼ぶと、ステップが変わるか AI のすることが変わるまで最大 ${AI_WAIT_MAX_SECONDS} 秒待ってから返します。done になるまで呼び続けてください。`,
    schema: ReadRoomInputSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: "write_note",
    title: "付箋を書く",
    description: `個人で書くステップ（action が write のとき）に、AI の付箋を 1 枚書きます。人が先に ${AI_HUMAN_NOTES_FIRST} 枚書くまでは書けません。1 ステップ ${AI_NOTES_PER_STEP} 枚まで。書いた付箋は共有のステップで、AI が書いた印つきで盤面に出ます。人はその付箋を書き直せます。`,
    schema: WriteNoteInputSchema,
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "vote",
    title: "投票する",
    description:
      "投票のステップ（action が vote のとき）に、盤面の付箋へ 1 票入れます。人と同じく、イチオシ（subjective）1 票・いいね（objective）3 票まで。AI 自身の付箋には入れられません。入れた票は取り消せません。決めるのは人です。",
    schema: VoteInputSchema,
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
] as const;

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};
function ok(value: Record<string, unknown>): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
    structuredContent: value,
  };
}
function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}
/** 人の API と共通の断り（Response）を、同じ文の道具の断りにする。 */
async function failWith(response: Response): Promise<ToolResult> {
  return fail(((await response.json()) as { error: string }).error);
}
function fromResult(result: AiSeatResult<AiRoomView>): ToolResult {
  return result.kind === "ok" ? ok(result.value) : fail(result.reason);
}

async function roomStub(env: ApiWorkerEnv, roomId: string) {
  return (await findRoomById(env.DB, roomId))
    ? namedDurableObject(env.ROOM_DO, roomId)
    : null;
}

const DISCONNECTED =
  "この AI は外されています。利用者につなぎ直してもらってください。";

async function join(
  env: ApiWorkerEnv,
  userId: string,
  inviteCode: string | undefined,
  connectedAt: number | null,
): Promise<ToolResult> {
  let roomId: string;
  let via: "member" | "invite";
  if (inviteCode !== undefined) {
    // 招待コードで入る道は、人の参加（POST /api/rooms/join）と同じ回数と期限を通す。
    const limited = await limitInviteCodeAttempts(
      env.INVITE_CODE_RATE_LIMITER,
      userId,
    );
    if (limited) return failWith(limited);
    const code = normalizeInviteCode(inviteCode);
    const room = isValidInviteCode(code)
      ? await findRoomByCode(env.DB, code)
      : null;
    if (!room)
      return fail(
        "招待コードのルームが見つかりません。利用者に確かめてください。",
      );
    // 期限の前に入った AI は、人がルームに戻れるのと同じく、期限の後も自分の席に戻れる。
    const expired = expiredInviteResponse(env, room);
    if (
      expired &&
      !(await namedDurableObject(env.ROOM_DO, room.roomId).hasAiSeat(userId))
    )
      return failWith(expired);
    roomId = room.roomId;
    via = "invite";
  } else {
    const rooms = await accountStub(env, userId).currentRooms(userId);
    if (rooms === null)
      return fail(
        "参加しているルームを確かめられません。もう一度試してください。",
      );
    const [room] = rooms;
    if (!room)
      return fail(
        "あなたが参加している進行中のルームが見つかりません。利用者に、Idea Boost でルームに入ってから頼んでもらうか、招待コードを聞いて inviteCode に渡してください。",
      );
    roomId = room.roomId;
    via = "member";
  }
  // 席を作る前に覚える（覚えられなければ入らない）。外すときに、このルームの席も外す。
  let remembered: boolean;
  try {
    remembered = await accountStub(env, userId).rememberAiSeatRoom(
      roomId,
      connectedAt,
    );
  } catch {
    return fail("ルームに入れませんでした。もう一度試してください。");
  }
  if (!remembered) return fail(DISCONNECTED);
  const stub = namedDurableObject(env.ROOM_DO, roomId);
  const joined = await stub.joinAiSeat(userId, via, connectedAt);
  if (joined.kind === "refused") return fail(joined.reason);
  // 確かめてから席を作るまでの間に本人が外していたら、作った席を外す（外す側は、まだ席の無い
  // ルームを外せない）。確かめられなければ、席はそのままにして、やり直してもらう。
  let stillAllowed: boolean;
  try {
    stillAllowed = await accountStub(env, userId).aiConnectionAllowed(
      connectedAt,
    );
  } catch {
    return fail("ルームに入れませんでした。もう一度試してください。");
  }
  if (!stillAllowed) {
    await stub.detachAiSeat(userId);
    return fail(DISCONNECTED);
  }
  const view = await stub.readAiRoom(userId, roomId, false);
  if (view.kind === "refused") return fail(view.reason);
  return ok({ roomId, room: view.value });
}

/**
 * wait: true で待つか。AI のすることが無いときに加え、このステップで書いた・票を入れた後も待つ
 * （まだ上限前でも、AI が wait: true で読むのは「ここまで」の合図。すぐ返すと短い間隔で呼び続けてしまう）。
 */
function shouldWait(view: AiRoomView): boolean {
  if (view.action === "wait") return true;
  if (view.action === "write") return (view.write?.written ?? 0) > 0;
  if (view.action === "vote" && view.vote)
    return (
      view.vote.subjectiveLeft + view.vote.objectiveLeft <
      DOT_VOTE_LIMITS.subjective + DOT_VOTE_LIMITS.objective
    );
  return false;
}

async function read(
  env: ApiWorkerEnv,
  userId: string,
  roomId: string,
  wait: boolean,
): Promise<ToolResult> {
  const stub = await roomStub(env, roomId);
  if (!stub) return fail(NOT_FOUND);
  const first = await stub.readAiRoom(userId, roomId, true);
  if (first.kind === "refused" || !wait || !shouldWait(first.value))
    return fromResult(first);
  // 待つ間の読み直しは回数に数えない。ステップが変わるか、AI のすることが変わったら返す。
  const deadline = Date.now() + AI_WAIT_MAX_SECONDS * 1000;
  let latest: AiSeatResult<AiRoomView> = first;
  while (Date.now() + WAIT_POLL_MS < deadline) {
    await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS));
    latest = await stub.readAiRoom(userId, roomId, false);
    if (
      latest.kind === "refused" ||
      latest.value.action !== first.value.action ||
      latest.value.phaseRevision !== first.value.phaseRevision
    )
      break;
  }
  return fromResult(latest);
}

/**
 * 進行中のルームの道具。名前が違えば null を返し、呼び出し側が次の道具を探す。
 * connectedAt は、トークンの元の許可をした時刻（記録の無い古い許可は null）。
 */
export async function runRoomTool(
  env: ApiWorkerEnv,
  userId: string,
  name: string,
  input: unknown,
  connectedAt: number | null = null,
): Promise<ToolResult | null> {
  switch (name) {
    case "join_room": {
      const parsed = JoinRoomInputSchema.safeParse(input ?? {});
      if (!parsed.success) return fail("入力が不正です。");
      return join(env, userId, parsed.data.inviteCode, connectedAt);
    }
    case "read_room": {
      const parsed = ReadRoomInputSchema.safeParse(input);
      if (!parsed.success) return fail("入力が不正です。");
      return read(env, userId, parsed.data.roomId, parsed.data.wait === true);
    }
    case "write_note": {
      const parsed = WriteNoteInputSchema.safeParse(input);
      if (!parsed.success) return fail("入力が不正です。");
      const stub = await roomStub(env, parsed.data.roomId);
      if (!stub) return fail(NOT_FOUND);
      return fromResult(
        await stub.writeAiNote(userId, parsed.data.roomId, parsed.data.content),
      );
    }
    case "vote": {
      const parsed = VoteInputSchema.safeParse(input);
      if (!parsed.success) return fail("入力が不正です。");
      const stub = await roomStub(env, parsed.data.roomId);
      if (!stub) return fail(NOT_FOUND);
      return fromResult(
        await stub.voteAiNote(
          userId,
          parsed.data.roomId,
          parsed.data.noteId,
          parsed.data.kind,
        ),
      );
    }
    default:
      return null;
  }
}

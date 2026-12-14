// POST /api/completed-rooms/:id/continue — 成果の画面の「キャンバスで続ける」（ADR 0044）。
// 元の成果を見返せる人だけが押せる。最初に押した人が続きのルームを作り、後から押した人は
// 同じルームへ入る。結果は参加の流れと同じ形（ParticipationResult）で返し、
// 別のルームにいる人の確認・再ログインもいつもの参加の画面で扱う。
import {
  CONTINUATION_ELSEWHERE_REASON,
  CONTINUATION_PREPARING_REASON,
  ContinueOnCanvasRequestSchema,
} from "../contracts/canvas-continuation";
import type { ParticipationResult } from "../contracts/room-participation";
import type { VerifiedSession } from "../contracts/session";
import type { ApiWorkerEnv } from "./api-worker";
import { ensureUser } from "./lib/db";
import { namedDurableObject } from "./lib/durable-object-location";
import {
  CreationConflict,
  CreationExpired,
  CreationGone,
  CreationUpdateRequired,
  getCreationStatus,
  isCreationPublished,
} from "./lib/room-creation";
import type { ContinuationSeed } from "./room/canvas-continuation";
import { accountStub, participationResponse } from "./room-participation-api";

const NO_STORE = { "Cache-Control": "private, no-store" };

function failure(status: number, error: string, reason?: string): Response {
  return Response.json(
    { error, ...(reason ? { reason } : {}) },
    { status, headers: NO_STORE },
  );
}

// 参加の結果から招待コードを落とす。続きのルームは招待を出さない（ADR 0044）。
function withoutInviteCode(result: ParticipationResult): ParticipationResult {
  if (result.kind === "ready") {
    const { inviteCode: _inviteCode, ...rest } = result;
    return rest;
  }
  if (result.kind === "pending" && result.target?.kind === "join") {
    const { target: _target, ...rest } = result;
    return rest;
  }
  return result;
}

const PREPARING: ParticipationResult = {
  kind: "rejected",
  reason: CONTINUATION_PREPARING_REASON,
  error:
    "ほかの人がキャンバスを用意しています。少し待ってもう一度押してください。",
};

export async function handleContinueOnCanvas(
  request: Request,
  env: ApiWorkerEnv,
  session: VerifiedSession,
  originRoomId: string,
): Promise<Response> {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    // 下の検証で不正として返す。
  }
  const parsed = ContinueOnCanvasRequestSchema.safeParse(body);
  if (!parsed.success) return failure(400, "リクエスト形式が不正です。");
  if (parsed.data.expectedPrincipal !== session.sub)
    return failure(
      403,
      "アカウントが変わりました。ログイン状態を確認してください。",
      "actor_mismatch",
    );
  // 見返せない・存在しない成果は同じ 404 にして、存在を推測させない。
  const notFound = () => failure(404, "成果が見つかりませんでした。");
  if (!(await isCreationPublished(env.DB, originRoomId))) return notFound();
  const origin = namedDurableObject(env.ROOM_DO, originRoomId);
  await ensureUser(env.DB, {
    id: session.sub,
    email: session.email,
    name: session.name,
  });

  // 招待コードは画面に出さない。参加の結果から落として返す。
  const respond = (result: ParticipationResult) =>
    participationResponse(withoutInviteCode(result));
  const join = async (inviteCode: string) =>
    respond(
      await accountStub(env, session.sub).prepare(
        session.sub,
        { kind: "join", code: inviteCode },
        true,
        // 別のルームにいる人も、いつもの移動の手順で抜けて入れるよう操作の ID を付ける。
        crypto.randomUUID(),
        // 成果を開いたときは、確かめてから入るまでの間に別のルームへ入っていても移さない。
        { onlyWhenFree: parsed.data.whenFree === true },
      ),
    );
  // 作れたルームを先に元の成果へ結び、結べたルームにだけ札と入れる人を書く。
  // 結べなかったルームには決定を写さないので、どの成果にも結ばれない写しが残らない。
  // 結んだルームが閉じていたら外し、次に押した人が作り直せるようにする。
  const finish = async (
    requestId: string,
    roomId: string,
    inviteCode: string,
    seed: ContinuationSeed,
  ): Promise<{ roomId: string; inviteCode: string } | null> => {
    const attached = await origin.attachContinuation(
      requestId,
      roomId,
      inviteCode,
    );
    if (!attached) return null;
    if (
      !(await namedDurableObject(
        env.ROOM_DO,
        attached.roomId,
      ).setupContinuation(seed))
    ) {
      await origin.detachContinuation(attached.roomId);
      return null;
    }
    return attached;
  };

  // 成果を開いたときは、別のルームにいる人を移さない。続きのルームもまだ作らない。
  if (parsed.data.whenFree) {
    const own = await origin.continuationOfViewer(session.sub);
    if (!own) return notFound();
    const rooms = await accountStub(env, session.sub).currentRooms(session.sub);
    if (!rooms)
      return failure(503, "参加状況を確認できません。もう一度お試しください。");
    if (rooms.some((room) => room.roomId !== own.roomId))
      return respond({
        kind: "rejected",
        reason: CONTINUATION_ELSEWHERE_REASON,
        error: "別のルームに参加しています。",
      });
  }

  try {
    let claim = await origin.claimContinuation(session.sub);
    if (claim.kind === "forbidden") return notFound();
    if (claim.kind === "existing") {
      const ready = await finish(
        "",
        claim.roomId,
        claim.inviteCode,
        claim.seed,
      );
      if (ready) return join(ready.inviteCode);
      // 閉じていたルームを外したので、もう一度受け付ける。
      claim = await origin.claimContinuation(session.sub);
      if (claim.kind === "forbidden") return notFound();
      if (claim.kind === "existing") return respond(PREPARING);
    }
    // 受付の後で作れていたら（作った人の画面が途中で閉じた等）、誰が押しても仕上げる。
    const status = await getCreationStatus(
      env.DB,
      claim.creatorId,
      claim.requestId,
    );
    if (status.kind === "ready") {
      const attached = await finish(
        claim.requestId,
        status.roomId,
        status.inviteCode,
        claim.seed,
      );
      return attached ? join(attached.inviteCode) : respond(PREPARING);
    }
    // 受付の作成要求が閉じた・期限切れなら、同じ要求では作れないので取り直す。
    const renew = status.kind === "closed" || status.acceptance === "expired";
    if (claim.kind === "stale" || renew) {
      const requestId = await origin.takeOverContinuation(
        session.sub,
        claim.requestId,
      );
      if (!requestId) return respond(PREPARING);
      claim = { ...claim, kind: "mine", requestId, creatorId: session.sub };
    }
    if (claim.kind === "pending") return respond(PREPARING);

    const result = await accountStub(env, session.sub).prepare(
      session.sub,
      {
        kind: "create",
        input: {
          requestId: claim.requestId,
          expectedPrincipal: session.sub,
          name: claim.seed.name,
        },
      },
      true,
      undefined,
      { onlyWhenFree: parsed.data.whenFree === true },
    );
    if (result.kind !== "ready") return respond(result);
    const created = await getCreationStatus(
      env.DB,
      session.sub,
      claim.requestId,
    );
    if (created.kind !== "ready") return respond(PREPARING);
    const attached = await finish(
      claim.requestId,
      created.roomId,
      created.inviteCode,
      claim.seed,
    );
    if (!attached) return respond(PREPARING);
    return attached.roomId === result.roomId
      ? respond(result)
      : join(attached.inviteCode);
  } catch (cause) {
    if (
      cause instanceof CreationConflict ||
      cause instanceof CreationExpired ||
      cause instanceof CreationGone ||
      cause instanceof CreationUpdateRequired
    )
      return respond(PREPARING);
    return failure(
      503,
      "キャンバスを用意できませんでした。もう一度お試しください。",
    );
  }
}

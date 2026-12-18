// workers テスト共通のヘルパー。
import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { expect } from "vitest";
import type { RoomPhase } from "../contracts/phase";
import {
  parseServerMessage,
  type ServerMessage,
  TIMER_MAX_DURATION_MS,
} from "../contracts/room-protocol";
import { TOKEN_AUDIENCE } from "../contracts/session";
import { signToken } from "../lib/session/token";
import { syncRoomAlarm } from "./room/alarms";
import type { RoomDO } from "./room/room-do";
import {
  getSharingState,
  resetSharingForPhase,
  saveSharingState,
} from "./room/sharing-state";
import { getTimerState, saveTimerState } from "./room/timer";

// 共有以外の契約を検証するシナリオ用に、既存の発表順で指定者の発表中を用意する。
// 発表の開始・交代そのものは sharing.spec.ts の実WS操作で検証する。
export async function arrangeSharingPresenter(
  roomId: string,
  userId: string,
): Promise<void> {
  await runInRoomDO(roomId, (room, state) => {
    resetSharingForPhase(state.storage.sql, room.getPhase());
    const sharing = getSharingState(state.storage.sql);
    const currentIndex =
      sharing?.order.findIndex((member) => member.userId === userId) ?? -1;
    if (!sharing || currentIndex < 0)
      throw new Error("発表順にテスト対象の参加者がいません。");
    saveSharingState(state.storage.sql, {
      ...sharing,
      status: "active",
      currentIndex,
      startsAt: null,
    });
  });
}

export type TestUser = {
  sub: string;
  name: string;
} & ({ kind?: "account"; email: string } | { kind: "guest"; email: null });

// RoomDO のインスタンスメソッド（と、必要なら DurableObjectState）を
// 直接呼び出して内部状態を検査する。
export function runInRoomDO<T>(
  roomId: string,
  fn: (instance: RoomDO, state: DurableObjectState) => T | Promise<T>,
): Promise<T> {
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  return runInDurableObject(stub, fn);
}

export async function startTimerForTest(roomId: string): Promise<void> {
  await runInRoomDO(roomId, async (_instance, state) => {
    const sql = state.storage.sql;
    if (getTimerState(sql).status !== "running") {
      const durationMs = TIMER_MAX_DURATION_MS;
      saveTimerState(sql, {
        status: "running",
        endsAt: Date.now() + durationMs,
        durationMs,
      });
    }

    await syncRoomAlarm(state.storage, sql);
  });
}

// 工程進行の前提となる時間切れを用意する。操作中のfixtureとは分ける。
export async function endTimerForTest(roomId: string): Promise<void> {
  await runInRoomDO(roomId, async (_room, state) => {
    const timer = getTimerState(state.storage.sql);
    saveTimerState(state.storage.sql, {
      status: "ended",
      durationMs: timer.status === "idle" ? 60000 : timer.durationMs,
      ...(timer.status !== "idle" && timer.extensionUsed
        ? { extensionUsed: true }
        : {}),
    });
    await syncRoomAlarm(state.storage, state.storage.sql);
  });
}

// members テーブルを参加順（joined_at 昇順）で直接読む。
// 「メンバーIDの一覧を返す」は本番の RPC としては使われておらず、この検査
// のためだけに RoomDO の公開面を広げるのは避けたいので、DurableObjectState
// 経由でストレージを直接読むテストヘルパーとして実装する。
export function listMemberIds(roomId: string): Promise<string[]> {
  return runInRoomDO(roomId, (_instance, state) => {
    const cursor = state.storage.sql.exec(
      "SELECT user_id FROM members ORDER BY joined_at",
    );
    return cursor.toArray().map((row) => String(row.user_id));
  });
}

export async function sessionCookieFor(user: TestUser): Promise<string> {
  const token = await signToken(user, {
    secret: env.SESSION_SECRET,
    audience: TOKEN_AUDIENCE.session,
    expiresInSeconds: 600,
  });
  return `idea_boost_session=${token}`;
}

export async function createRoomAs(
  user: TestUser,
  name?: string,
): Promise<{ roomId: string; inviteCode: string }> {
  const res = await exports.default.fetch("https://api.test/api/rooms", {
    method: "POST",
    headers: {
      Cookie: await sessionCookieFor(user),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      requestId: issueCreationId().requestId,
      expectedPrincipal: user.sub,
      ...(name === undefined ? {} : { name }),
    }),
  });
  expect(res.status).toBe(200);
  return res.json();
}

export async function joinRoomAs(user: TestUser, code: string): Promise<void> {
  const res = await exports.default.fetch("https://api.test/api/rooms/join", {
    method: "POST",
    headers: {
      Cookie: await sessionCookieFor(user),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ code }),
  });
  expect(res.status).toBe(200);
}

// サーバーメッセージを受信順に取り出せるようにラップした WebSocket。
export type RoomSocket = {
  ws: WebSocket;
  // 次のメッセージを待つ（届いていれば即時解決）。
  next(): Promise<ServerMessage>;
  close(): void;
};

// 予告（phase:notice）は advance-notice.spec.ts で検証する。ほかのシナリオでは
// 既定で予告を受信列に入れず、誰かが押した・投票がそろった予告は残り時間を待たずに
// 時間が過ぎたことにする。時間切れと全員の発表が終わった予告は勝手に進めない
// （時間切れ後・一巡後の操作を検証するシナリオを進めてしまわないため）。予告を
// 検証するときは notices: "deliver" を渡す。
export function settleAdvanceNoticeForTest(
  roomId: string,
  message: { type: string; notice?: { trigger?: string } | null },
): boolean {
  if (message.type !== "phase:notice") return false;
  if (
    message.notice &&
    message.notice.trigger !== "timer" &&
    message.notice.trigger !== "sharing"
  )
    void elapseAdvanceNoticeForTest(roomId).catch(() => {});
  return true;
}

export async function connectRoomAs(
  user: TestUser,
  roomId: string,
  options: { notices?: "settle" | "deliver" } = {},
): Promise<RoomSocket> {
  const res = await exports.default.fetch(
    `https://api.test/api/rooms/${roomId}/ws`,
    {
      headers: {
        Upgrade: "websocket",
        Cookie: await sessionCookieFor(user),
      },
    },
  );
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  if (!ws) throw new Error("webSocket missing on 101 response");

  const queue: ServerMessage[] = [];
  const waiters: Array<(message: ServerMessage) => void> = [];

  ws.accept();
  ws.addEventListener("message", (event) => {
    const message = parseServerMessage(event.data);
    if (!message) {
      throw new Error(`サーバーメッセージを解釈できません: ${event.data}`);
    }
    if (
      options.notices !== "deliver" &&
      settleAdvanceNoticeForTest(roomId, message)
    )
      return;
    const waiter = waiters.shift();
    if (waiter) {
      waiter(message);
    } else {
      queue.push(message);
    }
  });

  return {
    ws,
    async next() {
      for (;;) {
        const queued = queue.shift();
        if (queued) {
          if (queued.type === "phase:progress") continue;
          return queued;
        }
        const message = await new Promise<ServerMessage>((resolve) =>
          waiters.push(resolve),
        );
        if (message.type !== "phase:progress") return message;
      }
    },
    close() {
      ws.close();
    },
  };
}

// runInDurableObject 内で acceptWebSocket した WS の外側 ([0]) を受け取り、
// 受信メッセージを JSON 文字列のまま蓄積するヘルパ。broadcast 経路の単体テスト用。
// WebSocketPair は [client, server] の 2-tuple を返す。
//  - [0] (client): Durable Object の外側で、メッセージを受信する側
//  - [1] (server): Durable Object 側で、ctx.acceptWebSocket(server) に登録する側
export type CollectingWs = {
  raw(): string[];
  close(): void;
};

export function openCollectingWs(
  pair: readonly [WebSocket, WebSocket],
): CollectingWs {
  const client = pair[0];
  const server = pair[1];
  const raw: string[] = [];
  client.addEventListener("message", (event) => {
    raw.push(String(event.data));
  });
  return {
    raw: () => [...raw],
    close() {
      try {
        client.close();
      } catch {
        // already closed
      }
      try {
        server.close();
      } catch {
        // already closed
      }
    },
  };
}

// 既存シナリオで、最新の共有状態を見て通常の前進を要求する。
// 古い要求・競合のテストはこのヘルパーを使わず期待値を明示する。
export function currentPhaseExpectation(
  roomId: string,
): Promise<{ expectedPhase: RoomPhase; expectedRevision: number }> {
  return runInRoomDO(roomId, (room, state) => ({
    expectedPhase: room.getPhase(),
    expectedRevision: Number(
      state.storage.sql
        .exec("SELECT phase_revision FROM room_state WHERE id = 1")
        .one().phase_revision,
    ),
  }));
}

// 新protocolのfixture。旧RPCの否定系はこのhelperを通さない。
export async function initializeTestRoom(
  room: Pick<RoomDO, "initializeCreation">,
  hostId: string,
  hostName?: string,
  identity?: { roomId: string; name?: string },
): Promise<void> {
  const issued = TEST_CREATION_ISSUED;
  const decision = await room.initializeCreation(
    {
      creator: hostId,
      roomId: identity?.roomId ?? "00000000-0000-4000-8000-000000000001",
      requestId: issued.requestId,
      expiresAt: issued.expiresAt,
    },
    hostName,
    identity?.name,
  );
  if (decision !== "ready") throw new Error("終了したルームです。");
}

import { issueCreationId } from "../contracts/room-creation";

const TEST_CREATION_ISSUED = issueCreationId();

// 発表の交代は sharing.spec.ts で検証し、他の契約では一巡済みから始める。
export async function arrangeSharingComplete(roomId: string): Promise<void> {
  await runInRoomDO(roomId, (_room, state) => {
    const sharing = getSharingState(state.storage.sql);
    if (!sharing) throw new Error("共有状態がありません。");
    saveTimerState(state.storage.sql, {
      status: "ended",
      durationMs: sharing.durationMs,
    });
    saveSharingState(state.storage.sql, {
      ...sharing,
      status: "complete",
      currentIndex: null,
      startsAt: null,
      results: sharing.order.map(() => "done"),
    });
  });
}

// 予告の残り時間を待たずに、時間が過ぎた後の alarm を実行する。
// 予告が無ければ何も進まない（止められた・出なかったことの検証にも使う）。
export async function elapseAdvanceNoticeForTest(
  roomId: string,
): Promise<void> {
  await runInRoomDO(roomId, async (room, state) => {
    state.storage.sql.exec("UPDATE advance_notice SET ends_at = ?1", 0);
    await room.alarm();
  });
}

// 指定した種類のメッセージが届くまで読み進める。待っている種類のほかに error が届いたら、
// その場で失敗させる。limit 件読んでも届かなければ失敗させる。
export async function nextOfType<T extends ServerMessage["type"]>(
  socket: RoomSocket,
  type: T,
  limit = 50,
): Promise<Extract<ServerMessage, { type: T }>> {
  for (let i = 0; i < limit; i++) {
    const message = await socket.next();
    if (message.type === type)
      return message as Extract<ServerMessage, { type: T }>;
    if (message.type === "error")
      throw new Error(
        `${type} を待つ間に error が届きました: ${message.message}`,
      );
  }
  throw new Error(`${type} が ${limit} 件のうちに届きませんでした。`);
}

// 工程が進むところまで読み進める。予告は connectRoomAs の既定で時間が過ぎたことになる。
export function nextPhaseUpdated(
  socket: RoomSocket,
): Promise<Extract<ServerMessage, { type: "phase:updated" }>> {
  return nextOfType(socket, "phase:updated", Number.POSITIVE_INFINITY);
}

// 時間切れの予告は既定では勝手に進めない。時間切れから進むところまでを検証する
// シナリオでは、予告が出るのを待ってから、残り時間を待たずに時間が過ぎたことにする。
export async function elapseAdvanceNoticeOnceStartedForTest(
  roomId: string,
): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const started = await runInRoomDO(
      roomId,
      (_room, state) =>
        state.storage.sql.exec("SELECT 1 FROM advance_notice").toArray()
          .length > 0,
    );
    if (started) return elapseAdvanceNoticeForTest(roomId);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("予告が始まりませんでした。");
}

/**
 * 参加の索引（#652）が本番に入る前の状態を再現するため、利用者とルームの作成日時を戻す。
 * 索引より前の旧在籍は、この時期に作られた利用者とルームの間にしか存在しない。
 */
export async function backdateBeforeParticipationIndex(ids: {
  users?: string[];
  rooms?: string[];
}): Promise<void> {
  const at = "2026-10-01 00:00:00";
  const statements = [
    ...(ids.users ?? []).map((id) =>
      env.DB.prepare("UPDATE users SET created_at=? WHERE id=?").bind(at, id),
    ),
    ...(ids.rooms ?? []).map((id) =>
      env.DB.prepare("UPDATE rooms SET created_at=? WHERE id=?").bind(at, id),
    ),
  ];
  if (statements.length) await env.DB.batch(statements);
}

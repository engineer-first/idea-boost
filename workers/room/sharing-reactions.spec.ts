import { env, SELF } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import type { RoomPhase } from "../../contracts/phase";
import { parseServerMessage } from "../../contracts/room-protocol";
import {
  arrangeSharingPresenter,
  connectRoomAs,
  createRoomAs,
  currentPhaseExpectation,
  joinRoomAs,
  nextOfType,
  type RoomSocket,
  runInRoomDO,
  sessionCookieFor,
  startTimerForTest,
} from "../test-helpers";
import type { RoomBroadcaster } from "./broadcast";
import { broadcastSharing } from "./sharing";

const host = {
  sub: "11111111-1111-4111-8111-111111111111",
  name: "発表者",
  email: "host@example.test",
};
const listener = {
  sub: "22222222-2222-4222-8222-222222222222",
  name: "聞き手",
  email: "listener@example.test",
};

async function setup(phase: RoomPhase = { kind: "step", phase: 1, step: 2 }) {
  const { roomId, inviteCode } = await createRoomAs(host);
  await joinRoomAs(listener, inviteCode);
  const stub = env.ROOM_DO.get(env.ROOM_DO.idFromName(roomId));
  await stub.setPhase(phase, host.sub);
  const owner = await connectRoomAs(host, roomId);
  await owner.next();
  const member = await connectRoomAs(listener, roomId);
  await member.next();
  const { expectedRevision } = await currentPhaseExpectation(roomId);
  return { roomId, owner, member, revision: expectedRevision };
}

describe("共有中のリアクション", () => {
  it.each([
    { kind: "step", phase: 1, step: 1 },
    { kind: "step", phase: 1, step: 4 },
    { kind: "step", phase: 2, step: 3 },
    { kind: "step", phase: 3, step: 1 },
    { kind: "step", phase: 3, step: 3 },
    { kind: "step", phase: 3, step: 4 },
    { kind: "step", phase: 3, step: 5 },
  ] as const)("対象外の工程 $phase-$step からは送れない", async (phase) => {
    const { owner, member, revision } = await setup(phase);
    try {
      member.ws.send(
        JSON.stringify({
          type: "reaction:send",
          kind: "question",
          phaseRevision: revision,
        }),
      );
      expect(await member.next()).toMatchObject({
        type: "error",
        code: "forbidden",
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it.each([1, 3] as const)(
    "%i-2で古い工程からのどうして？の送信を拒否する",
    async (phase) => {
      const { owner, member, revision } = await setup({
        kind: "step",
        phase,
        step: 2,
      });
      try {
        member.ws.send(
          JSON.stringify({
            type: "reaction:send",
            kind: "question",
            phaseRevision: revision + 1,
          }),
        );
        expect(await member.next()).toMatchObject({
          type: "error",
          code: "forbidden",
        });
      } finally {
        owner.close();
        member.close();
      }
    },
  );

  it.each([1, 3] as const)(
    "%i-2で退出した接続はどうして？を送信も受信もできない",
    async (phase) => {
      const { roomId, owner, member, revision } = await setup({
        kind: "step",
        phase,
        step: 2,
      });
      try {
        await runInRoomDO(roomId, (_, state) => {
          state.storage.sql.exec(
            "DELETE FROM members WHERE user_id=?",
            listener.sub,
          );
        });
        member.ws.send(
          JSON.stringify({
            type: "reaction:send",
            kind: "question",
            phaseRevision: revision,
          }),
        );
        expect(await member.next()).toMatchObject({
          type: "error",
          code: "forbidden",
        });
        owner.ws.send(
          JSON.stringify({
            type: "reaction:send",
            kind: "like",
            phaseRevision: revision,
          }),
        );
        await nextOfType(owner, "reaction:received");
        // 有効な送信の処理後に返信を要求し、退出した接続に配信されていないことを確かめる。
        member.ws.send(
          JSON.stringify({
            type: "reaction:send",
            kind: "invalid",
            phaseRevision: revision,
          }),
        );
        expect(await member.next()).toMatchObject({
          type: "error",
          code: "invalid-message",
        });
      } finally {
        owner.close();
        member.close();
      }
    },
  );

  it("未認証・非メンバーはリアクション用の接続を持てない", async () => {
    const { roomId } = await createRoomAs(host);
    const requestHeaders: HeadersInit[] = [
      { Upgrade: "websocket" },
      { Upgrade: "websocket", Cookie: await sessionCookieFor(listener) },
    ];
    for (const headers of requestHeaders) {
      const response = await SELF.fetch(
        `https://api.test/api/rooms/${roomId}/ws`,
        { headers },
      );
      expect([401, 404]).toContain(response.status);
    }
  });

  it("どうして？を別のルームへ配信しない", async () => {
    const { owner, member, revision } = await setup();
    const otherUser = {
      sub: "33333333-3333-4333-8333-333333333333",
      name: "別ルームの参加者",
      email: "other-room@example.test",
    };
    const { roomId } = await createRoomAs(otherUser);
    const other = await connectRoomAs(otherUser, roomId);
    await other.next();
    try {
      member.ws.send(
        JSON.stringify({
          type: "reaction:send",
          kind: "question",
          phaseRevision: revision,
        }),
      );
      expect(await nextOfType(owner, "reaction:received")).toMatchObject({
        kind: "question",
      });
      await nextOfType(member, "reaction:received");
      other.ws.send(JSON.stringify({ type: "reaction:send", kind: "invalid" }));
      expect(await other.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
    } finally {
      owner.close();
      member.close();
      other.close();
    }
  });

  it("詰まって一度に届いた10通は捨てず、超えた分は種類や接続を変えても断り、200msごとに1通ずつ戻る", async () => {
    const { roomId, owner, member, revision } = await setup();
    const second = await connectRoomAs(listener, roomId);
    await second.next();
    try {
      await runInRoomDO(roomId, async (instance, state) => {
        const sockets = state.getWebSockets();
        const senders = sockets.filter(
          (ws) => ws.deserializeAttachment().userId === listener.sub,
        );
        const recipient = sockets.find(
          (ws) => ws.deserializeAttachment().userId === host.sub,
        );
        if (senders.length !== 2 || !recipient)
          throw new Error("テスト用ソケットがありません");
        const wire = vi.spyOn(recipient, "send");
        const count = () =>
          wire.mock.calls.filter(
            ([raw]) => parseServerMessage(raw)?.type === "reaction:received",
          ).length;
        const start = Date.now();
        vi.useFakeTimers({ toFake: ["Date"] });
        const send = (ws: WebSocket, kind = "like") =>
          instance.webSocketMessage(
            ws,
            JSON.stringify({
              type: "reaction:send",
              kind,
              phaseRevision: revision,
            }),
          );
        try {
          const kinds = ["like", "question", "clap", "insight"];
          // 通信が詰まると、約3秒ぶんが同じ時刻に届く。
          vi.setSystemTime(start);
          for (let index = 0; index < 10; index++)
            await send(senders[index % 2], kinds[index % kinds.length]);
          expect(count()).toBe(10);
          await send(senders[0], "surprised");
          await send(senders[1], "surprised");
          expect(count()).toBe(10);
          await send(recipient);
          expect(count()).toBe(11);
          vi.setSystemTime(start + 199);
          await send(senders[1], "surprised");
          expect(count()).toBe(11);
          vi.setSystemTime(start + 200);
          await send(senders[0], "surprised");
          expect(count()).toBe(12);
        } finally {
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
    } finally {
      owner.close();
      member.close();
      second.close();
    }
  });

  it.each([
    {
      limit: "一度に10通",
      sentAt: Array<number>(10).fill(0),
      reconnectAt: 199,
      availableAt: 200,
    },
    {
      limit: "使い切った後の200ms間隔",
      sentAt: [...Array<number>(10).fill(0), 200, 400],
      reconnectAt: 599,
      availableAt: 600,
    },
  ])("切断して再接続しても「$limit」の制限を維持する", async (scenario) => {
    const { roomId, owner, member, revision } = await setup();
    let reconnected: RoomSocket | undefined;
    try {
      const start = await runInRoomDO(roomId, async (instance, state) => {
        const sender = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === listener.sub);
        const recipient = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === host.sub);
        if (!sender || !recipient)
          throw new Error("テスト用ソケットがありません");
        const wire = vi.spyOn(recipient, "send");
        const start = Date.now();
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          for (const [index, sentAt] of scenario.sentAt.entries()) {
            vi.setSystemTime(start + sentAt);
            await instance.webSocketMessage(
              sender,
              JSON.stringify({
                type: "reaction:send",
                kind: ["like", "clap", "question"][index % 3],
                phaseRevision: revision,
              }),
            );
          }
          expect(
            wire.mock.calls.filter(
              ([raw]) => parseServerMessage(raw)?.type === "reaction:received",
            ),
          ).toHaveLength(scenario.sentAt.length);
          sender.close();
          return start;
        } finally {
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
      member.close();
      await expect
        .poll(() =>
          runInRoomDO(
            roomId,
            (_, state) =>
              state
                .getWebSockets()
                .filter(
                  (ws) => ws.deserializeAttachment().userId === listener.sub,
                ).length,
          ),
        )
        .toBe(0);
      reconnected = await connectRoomAs(listener, roomId);
      await reconnected.next();
      await runInRoomDO(roomId, async (instance, state) => {
        const sender = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === listener.sub);
        const recipient = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === host.sub);
        if (!sender || !recipient)
          throw new Error("テスト用ソケットがありません");
        const wire = vi.spyOn(recipient, "send");
        const count = () =>
          wire.mock.calls.filter(
            ([raw]) => parseServerMessage(raw)?.type === "reaction:received",
          ).length;
        const send = () =>
          instance.webSocketMessage(
            sender,
            JSON.stringify({
              type: "reaction:send",
              kind: "insight",
              phaseRevision: revision,
            }),
          );
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          vi.setSystemTime(start + scenario.reconnectAt);
          await send();
          expect(count()).toBe(0);
          vi.setSystemTime(start + scenario.availableAt);
          await send();
          expect(count()).toBe(1);
        } finally {
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
    } finally {
      owner.close();
      member.close();
      reconnected?.close();
    }
  });

  it("まとめた回数を全員へそのまま届け、上限を超える回数は断る", async () => {
    const { owner, member, revision } = await setup();
    try {
      const send = (count: number) =>
        member.ws.send(
          JSON.stringify({
            type: "reaction:send",
            kind: "clap",
            count,
            phaseRevision: revision,
          }),
        );
      send(7);
      expect(await member.next()).toMatchObject({
        type: "error",
        code: "invalid-message",
      });
      send(6);
      expect(await nextOfType(owner, "reaction:received")).toMatchObject({
        kind: "clap",
        count: 6,
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it("送った人が分かる値を、誰への配信にも載せない", async () => {
    const { roomId, owner, member, revision } = await setup();
    try {
      await runInRoomDO(roomId, async (instance, state) => {
        const sockets = state.getWebSockets();
        const sender = sockets.find(
          (ws) => ws.deserializeAttachment().userId === listener.sub,
        );
        if (!sender) throw new Error("テスト用ソケットがありません");
        const wires = sockets.map((ws) => vi.spyOn(ws, "send"));
        try {
          await instance.webSocketMessage(
            sender,
            JSON.stringify({
              type: "reaction:send",
              kind: "clap",
              count: 3,
              phaseRevision: revision,
            }),
          );
          expect(wires).toHaveLength(2);
          for (const wire of wires) {
            const [raw] = wire.mock.calls[0];
            expect(Object.keys(JSON.parse(String(raw))).sort()).toEqual([
              "count",
              "id",
              "kind",
              "phaseRevision",
              "type",
            ]);
          }
        } finally {
          for (const wire of wires) wire.mockRestore();
        }
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it("工程を変えても、使い切った送信の制限は維持する", async () => {
    const { roomId, owner, member, revision } = await setup();
    try {
      await runInRoomDO(roomId, async (instance, state) => {
        const sender = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === listener.sub);
        const recipient = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === host.sub);
        if (!sender || !recipient)
          throw new Error("テスト用ソケットがありません");
        const wire = vi.spyOn(recipient, "send");
        const count = () =>
          wire.mock.calls.filter(
            ([raw]) => parseServerMessage(raw)?.type === "reaction:received",
          ).length;
        const send = (phaseRevision: number) =>
          instance.webSocketMessage(
            sender,
            JSON.stringify({
              type: "reaction:send",
              kind: "like",
              phaseRevision,
            }),
          );
        const start = Date.now();
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          vi.setSystemTime(start);
          for (let index = 0; index < 10; index++) await send(revision);
          expect(count()).toBe(10);
          await instance.setPhase(
            { kind: "step", phase: 2, step: 2 },
            host.sub,
          );
          const nextRevision = Number(
            state.storage.sql
              .exec("SELECT phase_revision FROM room_state WHERE id=1")
              .one().phase_revision,
          );
          vi.setSystemTime(start + 199);
          await send(nextRevision);
          expect(count()).toBe(10);
          vi.setSystemTime(start + 200);
          await send(nextRevision);
          expect(count()).toBe(11);
        } finally {
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it("画面と同じ300msごとの連打は、届く間隔が揺れても1通も捨てない", async () => {
    const { roomId, owner, member, revision } = await setup();
    try {
      await runInRoomDO(roomId, async (instance, state) => {
        const socketOf = (userId: string) => {
          const socket = state
            .getWebSockets()
            .find((ws) => ws.deserializeAttachment().userId === userId);
          if (!socket) throw new Error("テスト用ソケットがありません");
          return socket;
        };
        const wire = vi.spyOn(socketOf(host.sub), "send");
        const start = Date.now();
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
          const delays = [0, 250, 40, 900, 600, 300, 0, 2_000, 1_700, 1_400];
          let arrivedAt = start;
          for (let index = 0; index < 60; index++) {
            // WebSocket は順番どおりに届くので、前の1通より早くは届かない。
            arrivedAt = Math.max(
              arrivedAt,
              start + index * 300 + delays[index % delays.length],
            );
            vi.setSystemTime(arrivedAt);
            await instance.webSocketMessage(
              socketOf(listener.sub),
              JSON.stringify({
                type: "reaction:send",
                kind: "clap",
                count: 2,
                phaseRevision: revision,
              }),
            );
          }
          expect(
            wire.mock.calls.filter(
              ([raw]) => parseServerMessage(raw)?.type === "reaction:received",
            ),
          ).toHaveLength(60);
        } finally {
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it("同じ人が直近3秒に押した回数を3で止めて載せ、ほかの人の分は数えない", async () => {
    const { roomId, owner, member, revision } = await setup();
    try {
      await runInRoomDO(roomId, async (instance, state) => {
        const sockets = state.getWebSockets();
        const socketOf = (userId: string) => {
          const socket = sockets.find(
            (ws) => ws.deserializeAttachment().userId === userId,
          );
          if (!socket) throw new Error("テスト用ソケットがありません");
          return socket;
        };
        const wire = vi.spyOn(socketOf(host.sub), "send");
        const start = Date.now();
        vi.useFakeTimers({ toFake: ["Date"] });
        const send = async (userId: string, at: number, count?: number) => {
          vi.setSystemTime(start + at);
          await instance.webSocketMessage(
            socketOf(userId),
            JSON.stringify({
              type: "reaction:send",
              kind: "clap",
              count,
              phaseRevision: revision,
            }),
          );
          const message = parseServerMessage(wire.mock.lastCall?.[0]);
          if (message?.type !== "reaction:received")
            throw new Error("配信されていません");
          return message.recent;
        };
        try {
          expect(await send(listener.sub, 0)).toBeUndefined();
          expect(await send(listener.sub, 300)).toBe(1);
          expect(await send(listener.sub, 600, 6)).toBe(2);
          expect(await send(listener.sub, 900)).toBe(3);
          expect(await send(host.sub, 900)).toBeUndefined();
          expect(await send(listener.sub, 3_900)).toBeUndefined();
        } finally {
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it("参加先確認の非同期待機中にセッション期限を越えたどうして？を配信しない", async () => {
    const { roomId, owner, member, revision } = await setup();
    try {
      await runInRoomDO(roomId, async (instance, state) => {
        const sender = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === listener.sub);
        const recipient = state
          .getWebSockets()
          .find((ws) => ws.deserializeAttachment().userId === host.sub);
        if (!sender || !recipient)
          throw new Error("テスト用ソケットがありません");
        const expiry = Math.floor(Date.now() / 1000) + 60;
        sender.serializeAttachment({
          ...sender.deserializeAttachment(),
          sessionExpiresAt: expiry,
        });
        const wire = vi.spyOn(recipient, "send");
        const runtime = instance as unknown as { env: Env };
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime((expiry - 1) * 1000);
        const lookup = vi.spyOn(runtime.env.ACCOUNT_DO, "get").mockReturnValue({
          mayOperate: async () => {
            vi.setSystemTime(expiry * 1000);
            return true;
          },
        } as never);
        try {
          await instance.webSocketMessage(
            sender,
            JSON.stringify({
              type: "reaction:send",
              kind: "question",
              phaseRevision: revision,
            }),
          );
          expect(lookup).toHaveBeenCalledOnce();
          expect(
            wire.mock.calls.some(
              ([raw]) => parseServerMessage(raw)?.type === "reaction:received",
            ),
          ).toBe(false);
          expect(sender.readyState).not.toBe(WebSocket.OPEN);
        } finally {
          lookup.mockRestore();
          wire.mockRestore();
          vi.useRealTimers();
        }
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it.each(
    ([1, 2, 3] as const).flatMap((phase) =>
      ["like", "clap", "surprised", "insight", "question"].map((kind) => ({
        phase,
        kind,
      })),
    ),
  )(
    "$phase-2 : 聞き手の $kind が発表者と本人に届き、再接続には残らない",
    async ({ phase, kind }) => {
      const { roomId, owner, member, revision } = await setup({
        kind: "step",
        phase,
        step: 2,
      });
      try {
        member.ws.send(
          JSON.stringify({
            type: "reaction:send",
            kind,
            phaseRevision: revision,
          }),
        );
        const event = await nextOfType(member, "reaction:received");
        expect(event).toEqual({
          type: "reaction:received",
          id: expect.any(String),
          kind,
          phaseRevision: revision,
        });
        expect(await nextOfType(owner, "reaction:received")).toEqual(event);
        const reconnect = await connectRoomAs(listener, roomId);
        try {
          expect(await reconnect.next()).not.toHaveProperty("reactions");
        } finally {
          reconnect.close();
        }
      } finally {
        owner.close();
        member.close();
      }
    },
  );
});

// 聞く人のカーソルがボタンへ向かう・消える動きは、誰が押したかの手がかりになる。
describe("共有中のカーソル", () => {
  const move = (socket: RoomSocket, x: number, draggingNoteId?: string) =>
    socket.ws.send(
      JSON.stringify({ type: "cursor:update", x, y: 10, draggingNoteId }),
    );
  const leave = (socket: RoomSocket) =>
    socket.ws.send(JSON.stringify({ type: "cursor:leave" }));
  /** 直前までの操作で何も届いていないことを、後から送った印が最初に届くことで確かめる。 */
  async function expectNothingBefore(
    observer: RoomSocket,
    sender: RoomSocket,
    revision: number,
  ) {
    sender.ws.send(
      JSON.stringify({
        type: "reaction:send",
        kind: "like",
        phaseRevision: revision,
      }),
    );
    expect(await observer.next()).toMatchObject({ type: "reaction:received" });
  }

  it.each([1, 2, 3] as const)(
    "%i-2では、聞く人のカーソルは動いても離れても届かない",
    async (phase) => {
      const { roomId, owner, member, revision } = await setup({
        kind: "step",
        phase,
        step: 2,
      });
      try {
        await arrangeSharingPresenter(roomId, host.sub);
        move(member, 30);
        leave(member);
        move(member, 40);
        await expectNothingBefore(owner, member, revision);
      } finally {
        owner.close();
        member.close();
      }
    },
  );

  it("発表者のカーソルは届く", async () => {
    const { roomId, owner, member } = await setup();
    try {
      await arrangeSharingPresenter(roomId, host.sub);
      move(owner, 30);
      expect(await member.next()).toMatchObject({
        type: "cursor:updated",
        cursor: { userId: host.sub, x: 30 },
      });
    } finally {
      owner.close();
      member.close();
    }
  });

  it("番が移ったら、前の発表者のカーソルを次に動くのを待たずに消す", async () => {
    const { roomId, owner, member, revision } = await setup();
    try {
      await arrangeSharingPresenter(roomId, host.sub);
      move(owner, 30);
      await nextOfType(member, "cursor:updated");
      await arrangeSharingPresenter(roomId, listener.sub);
      await runInRoomDO(roomId, (instance, state) => {
        broadcastSharing({
          sql: state.storage.sql,
          broadcaster: (instance as unknown as { broadcaster: RoomBroadcaster })
            .broadcaster,
        });
      });
      expect(await member.next()).toEqual({
        type: "cursor:left",
        userId: host.sub,
      });
      await nextOfType(member, "sharing:updated");
      move(owner, 50);
      await expectNothingBefore(member, owner, revision);
    } finally {
      owner.close();
      member.close();
    }
  });

  it("聞く人が共有の付箋を動かす間だけカーソルを見せ、終わったら消す", async () => {
    const { roomId, owner, member, revision } = await setup({
      kind: "step",
      phase: 3,
      step: 2,
    });
    const noteId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const dragId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    try {
      await startTimerForTest(roomId);
      await arrangeSharingPresenter(roomId, host.sub);
      await runInRoomDO(roomId, (_, state) => {
        const now = new Date().toISOString();
        state.storage.sql.exec(
          `INSERT INTO notes
             (id, author_id, content, visibility, color, x, y, created_at, updated_at, phase)
           VALUES (?1, ?2, '共有付箋', 'shared', 'yellow', 50, 50, ?3, ?3, 3)`,
          noteId,
          listener.sub,
          now,
        );
      });
      member.ws.send(
        JSON.stringify({ type: "note:drag:start", noteId, dragId }),
      );
      expect(await nextOfType(member, "note:drag:result")).toMatchObject({
        accepted: true,
      });
      move(member, 60, noteId);
      expect(await nextOfType(owner, "cursor:updated")).toMatchObject({
        cursor: { userId: listener.sub, draggingNoteId: noteId },
      });
      member.ws.send(
        JSON.stringify({
          type: "note:drag:end",
          noteId,
          dragId,
          position: { x: 60, y: 50 },
        }),
      );
      move(member, 70);
      expect(await nextOfType(owner, "cursor:left")).toEqual({
        type: "cursor:left",
        userId: listener.sub,
      });
      move(member, 80);
      await expectNothingBefore(owner, member, revision);
    } finally {
      owner.close();
      member.close();
    }
  });
});

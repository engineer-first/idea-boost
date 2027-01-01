import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../contracts/room-protocol";
import {
  connectRoomAs,
  createRoomAs,
  joinRoomAs,
  runInRoomDO,
} from "../test-helpers";
import type { HandlerCtx } from "./handler-context";
import {
  generateNearNotes,
  NEAR_NOTE_SEARCH_TIMEOUT_MS,
  NEAR_NOTE_SEARCHES_PER_DAY,
  type NearNoteGenerator,
  type NearNoteRequest,
  NearNoteSearchService,
} from "./near-note-search";
import { insertNote } from "./notes";
import { savePhase } from "./phase-store";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const REQUEST = "55555555-5555-4555-8555-555555555555";
const note = (n: number) =>
  `${String(n).repeat(8)}-0000-4000-8000-000000000000`;

function addNote(
  sql: SqlStorage,
  n: number,
  content: string,
  extra: { visibility?: "shared" | "private"; phase?: 1 | 2 | 3 } = {},
) {
  insertNote(sql, {
    id: note(n),
    author_id: B,
    content,
    visibility: extra.visibility ?? "shared",
    color: "yellow",
    font_size: 16,
    x: 100,
    y: 100,
    stack_order: n,
    phase: extra.phase ?? 1,
    excluded: false,
    created_at: "2026-12-31T00:00:00.000Z",
    updated_at: "2026-12-31T00:00:00.000Z",
  });
}

const pick = (...numbers: number[]) =>
  vi.fn<NearNoteGenerator>(async () => ({
    notes: numbers.map((n) => ({ n, fit: "same" })),
  }));

type Harness = {
  sql: SqlStorage;
  ctx: HandlerCtx;
  results: () => string[][];
  search: (query?: string) => Promise<void>;
};

async function setup(
  name: string,
  generate: NearNoteGenerator | null,
  test: (h: Harness) => Promise<void>,
) {
  await runInRoomDO(name, async (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO members(user_id) VALUES (?1), (?2)", A, B);
    savePhase(sql, { kind: "step", phase: 1, step: 3 });
    addNote(sql, 1, "食堂の列が長い");
    addNote(sql, 2, "ほかの人の手元の付箋", { visibility: "private" });
    addNote(sql, 3, "コンセントのある席が少ない");
    addNote(sql, 4, "別のフェーズの付箋", { phase: 2 });
    const replies: ServerMessage[] = [];
    const pending: Promise<unknown>[] = [];
    const service = new NearNoteSearchService({
      sql,
      generate,
      waitUntil: (promise) => pending.push(promise),
    });
    const ctx = {
      sql,
      userId: A,
      reply: (message: ServerMessage) => replies.push(message),
      authorizeMutation: () => true,
    } as unknown as HandlerCtx;
    await test({
      sql,
      ctx,
      results: () =>
        replies.map((reply) => {
          if (reply.type !== "note:search-near:result")
            throw new Error(reply.type);
          expect(reply.requestId).toBe(REQUEST);
          return reply.noteIds;
        }),
      search: async (query = "電源") => {
        service.search(ctx, {
          type: "note:search-near",
          requestId: REQUEST,
          query,
        });
        await Promise.all(pending);
      },
    });
  });
}

describe("意味の近い付箋の検索", () => {
  it("今の盤面の共有の付箋の本文と、打った言葉だけを AI に送る", async () => {
    const generate = pick(2);
    await setup("near-sends", generate, async (h) => {
      await h.search();
      expect(generate.mock.calls).toEqual([
        [
          {
            notes: [
              { n: 1, text: "食堂の列が長い" },
              { n: 2, text: "コンセントのある席が少ない" },
            ],
            search: "電源",
          } satisfies NearNoteRequest,
        ],
      ]);
      expect(h.results()).toEqual([[note(3)]]);
    });
  });

  it("個人で書くステップでは、共有の付箋も送らない", async () => {
    const generate = pick(1);
    await setup("near-writing", generate, async (h) => {
      savePhase(h.sql, { kind: "step", phase: 1, step: 1 });
      await h.search();
      expect(generate).not.toHaveBeenCalled();
      expect(h.results()).toEqual([[]]);
    });
  });

  it("参加者でない人には、AI を呼ばず、何も返さない", async () => {
    const generate = pick(1);
    await setup("near-outsider", generate, async (h) => {
      h.sql.exec("DELETE FROM members WHERE user_id=?", A);
      await h.search();
      expect(generate).not.toHaveBeenCalled();
      expect(h.results()).toEqual([]);
    });
  });

  it("待つ間に外された人には返さず、手元へ戻った付箋は返さない", async () => {
    let onAsk = () => {};
    const generate: NearNoteGenerator = async () => {
      onAsk();
      return {
        notes: [
          { n: 1, fit: "same" },
          { n: 2, fit: "same" },
        ],
      };
    };
    await setup("near-changed", generate, async (h) => {
      onAsk = () =>
        h.sql.exec("UPDATE notes SET visibility='private' WHERE id=?", note(1));
      await h.search();
      expect(h.results()).toEqual([[note(3)]]);
      onAsk = () => h.sql.exec("DELETE FROM members WHERE user_id=?", A);
      await h.search("充電");
      expect(h.results()).toHaveLength(1);
    });
  });

  it("同じ物とまでは言えない付箋・知らない番号・重なりを除き、3 枚までにする", async () => {
    await setup(
      "near-picks",
      async () => ({
        notes: [
          { n: 9, fit: "same" },
          { n: 1, fit: "related" },
          { n: 2, fit: "same" },
          { n: 2, fit: "same" },
          { n: 0, fit: "same" },
        ],
      }),
      async (h) => {
        await h.search();
        expect(h.results()).toEqual([[note(3)]]);
      },
    );
    await setup("near-three", pick(1, 2, 3, 4), async (h) => {
      addNote(h.sql, 5, "電源が遠い");
      addNote(h.sql, 6, "充電できない");
      await h.search();
      expect(h.results()).toEqual([[note(1), note(3), note(5)]]);
    });
  });

  it("盤面が同じ間は同じ言葉で呼び直さず、付箋が変わったら呼び直す", async () => {
    const generate = pick(1);
    await setup("near-cache", generate, async (h) => {
      await h.search();
      await h.search();
      // 動かすと重なりの順だけが変わる。
      h.sql.exec("UPDATE notes SET stack_order=9 WHERE id=?", note(1));
      await h.search();
      expect(generate).toHaveBeenCalledTimes(1);
      addNote(h.sql, 5, "電源が遠い");
      await h.search();
      expect(generate).toHaveBeenCalledTimes(2);
      expect(h.results()).toHaveLength(4);
    });
  });

  it("失敗と崩れた返事は、見つからないのと同じに返し、次は呼び直す", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const generate = vi
      .fn<NearNoteGenerator>()
      .mockRejectedValueOnce(new Error("ai down"))
      .mockResolvedValueOnce({ picks: [1] })
      .mockResolvedValueOnce({ notes: [{ n: 1, fit: "same" }] });
    await setup("near-fails", generate, async (h) => {
      await h.search();
      await h.search();
      await h.search();
      expect(h.results()).toEqual([[], [], [note(1)]]);
    });
    vi.restoreAllMocks();
  });

  it("遅ければ見つからないと返し、遅れて届いた結果は同じ言葉の次に使う", async () => {
    vi.useFakeTimers();
    try {
      let answer = () => {};
      const generate = vi.fn<NearNoteGenerator>(
        () =>
          new Promise((resolve) => {
            answer = () => resolve({ notes: [{ n: 1, fit: "same" }] });
          }),
      );
      await setup("near-late", generate, async (h) => {
        const first = h.search();
        await vi.advanceTimersByTimeAsync(NEAR_NOTE_SEARCH_TIMEOUT_MS);
        await first;
        expect(h.results()).toEqual([[]]);
        answer();
        await h.search();
        expect(h.results()).toEqual([[], [note(1)]]);
        expect(generate).toHaveBeenCalledTimes(1);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("1 日の上限を超えたら AI を呼ばず、日が変わればまた呼ぶ", async () => {
    const generate = pick(1);
    await setup("near-limit", generate, async (h) => {
      const today = new Date().toISOString().slice(0, 10);
      h.sql.exec(
        "INSERT INTO near_note_searches(day,count) VALUES(?,?)",
        today,
        NEAR_NOTE_SEARCHES_PER_DAY,
      );
      await h.search();
      expect(generate).not.toHaveBeenCalled();
      expect(h.results()).toEqual([[]]);
      h.sql.exec("UPDATE near_note_searches SET day='2026-01-01'");
      await h.search();
      expect(h.results()).toEqual([[], [note(1)]]);
      expect(h.sql.exec("SELECT * FROM near_note_searches").toArray()).toEqual([
        { day: today, count: 1 },
      ]);
    });
  });

  it("AI を使わない環境では、すぐに見つからないと返す", async () => {
    await setup("near-disabled", null, async (h) => {
      await h.search();
      expect(h.results()).toEqual([[]]);
    });
  });
});

it("モデルの返事から、付箋の番号と近さを取り出す", async () => {
  const run = vi.fn(async () => ({
    choices: [{ message: { content: '{"notes":[{"n":1,"fit":"same"}]}' } }],
  }));
  const request = { notes: [{ n: 1, text: "食堂の列" }], search: "ランチ" };
  expect(await generateNearNotes({ run } as unknown as Ai, request)).toEqual({
    notes: [{ n: 1, fit: "same" }],
  });
  const [, input] = run.mock.calls[0] as unknown as [
    string,
    { messages: { content: string }[]; max_tokens: number },
  ];
  expect(JSON.parse(input.messages[1].content)).toEqual(request);
  // 上限が無いと、使った量の記録が 1 日分になって声が止まる。
  expect(input.max_tokens).toBeGreaterThan(0);
});

it("結果は頼んだ接続だけに届き、参加を確かめられない人・外れた人の頼みでは AI を呼ばない", async () => {
  const host = { sub: A, email: "a@test.example", name: "ホスト" };
  const guest = { sub: B, email: "b@test.example", name: "参加者" };
  const { roomId, inviteCode } = await createRoomAs(host);
  await joinRoomAs(guest, inviteCode);
  const sockets = await Promise.all(
    [host, host, guest].map((user) => connectRoomAs(user, roomId)),
  );
  for (const socket of sockets) await socket.next();
  await runInRoomDO(roomId, async (room, state) => {
    const sql = state.storage.sql;
    savePhase(sql, { kind: "step", phase: 1, step: 3 });
    addNote(sql, 1, "食堂の列が長い");
    const generate = pick(1);
    const internals = room as unknown as {
      env: Env;
      nearNoteSearch: { deps: { generate: NearNoteGenerator } };
    };
    internals.nearNoteSearch.deps.generate = generate;
    const all = state.getWebSockets();
    const ws = all.find((s) => s.deserializeAttachment().userId === A);
    if (!ws) throw new Error("テスト用ソケットがありません");
    const received = new Map<WebSocket, ServerMessage[]>();
    const spies = all.map((socket) => {
      const messages: ServerMessage[] = [];
      received.set(socket, messages);
      return vi.spyOn(socket, "send").mockImplementation((data) => {
        messages.push(JSON.parse(String(data)));
      });
    });
    let allowed = true;
    const lookup = vi
      .spyOn(internals.env.ACCOUNT_DO, "get")
      .mockReturnValue({ mayOperate: async () => allowed } as never);
    const ask = (query: string) =>
      room.webSocketMessage(
        ws,
        JSON.stringify({ type: "note:search-near", requestId: REQUEST, query }),
      );
    const result = (noteIds: string[]) => ({
      type: "note:search-near:result",
      requestId: REQUEST,
      noteIds,
    });
    try {
      await ask("ランチ");
      await vi.waitFor(() =>
        expect(received.get(ws)).toEqual([result([note(1)])]),
      );
      allowed = false;
      await ask("昼食");
      expect(received.get(ws)?.at(-1)).toEqual(result([]));
      allowed = true;
      sql.exec("DELETE FROM members WHERE user_id=?", A);
      await ask("昼ごはん");
      expect(received.get(ws)?.at(-1)).toMatchObject({
        type: "error",
        code: "forbidden",
      });
      expect(generate).toHaveBeenCalledTimes(1);
      for (const [socket, messages] of received)
        if (socket !== ws) expect(messages).toEqual([]);
    } finally {
      for (const spy of [...spies, lookup]) spy.mockRestore();
    }
  });
  for (const socket of sockets) socket.close();
});

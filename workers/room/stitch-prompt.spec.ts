// 続きのルームの「依頼文の雛形」。書き換えた下書きは 1 人 1 つ残り、本人にだけ返す。
// 埋める所の例は人が押したときだけ部屋で 1 回 AI に作らせ、失敗しても作り直さない。
import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../contracts/room-protocol";
import { runInRoomDO } from "../test-helpers";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import { writeContinuation } from "./canvas-continuation";
import type { HandlerCtx } from "./handler-context";
import { savePhase } from "./phase-store";
import {
  generateStitchPromptExamples,
  type StitchPromptGenerator,
  StitchPromptService,
  stitchPromptHandlers,
} from "./stitch-prompt";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "99999999-9999-4999-8999-999999999999";
const OP = "55555555-5555-4555-8555-555555555555";
const OP2 = "66666666-6666-4666-8666-666666666666";

const GOOD = {
  users: "部活の準備係の高校生",
  scene: "前日の夜に持ち物を確かめる",
  look: "明るく、太い文字",
};

type Harness = {
  ctx: HandlerCtx;
  ctxB: HandlerCtx;
  responses: ServerMessage[];
  peerMessages: ServerMessage[];
  outsiderMessages: ServerMessage[];
  service: StitchPromptService;
  generate: ReturnType<typeof vi.fn<StitchPromptGenerator>>;
  sql: SqlStorage;
  settle: () => Promise<void>;
};

function socket(userId: string, sink: ServerMessage[]): WebSocket {
  const attachment: SocketAttachment = {
    userId,
    sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
  };
  return {
    deserializeAttachment: () => attachment,
    serializeAttachment: () => {},
    readyState: 1,
    send: (payload: string) => sink.push(JSON.parse(payload)),
  } as unknown as WebSocket;
}

async function setup(
  name: string,
  test: (h: Harness) => Promise<void>,
  options: {
    generate?: StitchPromptGenerator | null;
    continuation?: boolean;
    phase?: "free" | "lobby";
  } = {},
) {
  await runInRoomDO(name, async (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO members(user_id) VALUES (?1), (?2)", A, B);
    savePhase(sql, { kind: options.phase ?? "free" });
    if (options.continuation !== false)
      writeContinuation(sql, {
        originRoomId: "33333333-3333-4333-8333-333333333333",
        originExpiresAt: Date.now() + 86_400_000,
        name: "元のルーム",
        cards: [
          { phase: 1, content: "準備がいつも直前になる" },
          { phase: 2, content: "前日に慌てないには？" },
          { phase: 3, content: "持ち物を前の晩に知らせる" },
        ],
        viewers: [A, B],
      });
    const responses: ServerMessage[] = [];
    const ownMessages: ServerMessage[] = [];
    const peerMessages: ServerMessage[] = [];
    const outsiderMessages: ServerMessage[] = [];
    const ws = socket(A, ownMessages);
    const wsB = socket(B, peerMessages);
    const generate = vi.fn<StitchPromptGenerator>(async () => GOOD);
    const pending: Promise<unknown>[] = [];
    const broadcaster = new RoomBroadcaster({
      getWebSockets: () => [ws, wsB, socket(OUTSIDER, outsiderMessages)],
    });
    const service = new StitchPromptService({
      storage: state.storage,
      broadcaster,
      generate: options.generate === undefined ? generate : options.generate,
      waitUntil: (promise) => pending.push(promise),
    });
    const base = {
      sql,
      storage: state.storage,
      broadcaster,
      refreshSnapshots: () => {},
      stitchPrompt: service,
    };
    const ctx: HandlerCtx = {
      ...base,
      userId: A,
      ws,
      reply: (response) => responses.push(response),
    };
    const ctxB: HandlerCtx = {
      ...base,
      userId: B,
      ws: wsB,
      reply: (response) => peerMessages.push(response),
    };
    await test({
      ctx,
      ctxB,
      responses,
      peerMessages,
      outsiderMessages,
      service,
      generate,
      sql,
      settle: async () => {
        while (pending.length) await pending.shift();
      },
    });
  });
}

const saveDraft = (ctx: HandlerCtx, body: string) =>
  stitchPromptHandlers["stitch-prompt:draft"](ctx, {
    type: "stitch-prompt:draft",
    body,
  });

const requestExamples = (ctx: HandlerCtx, operationId = OP) =>
  stitchPromptHandlers["stitch-prompt:examples"](ctx, {
    type: "stitch-prompt:examples",
    operationId,
  });

const updates = (messages: ServerMessage[]) =>
  messages.filter((m) => m.type === "stitch-prompt:examples-updated");
const errors = (messages: ServerMessage[]) =>
  messages.filter((m) => m.type === "error");

describe("依頼文の雛形の、自分だけの下書き", () => {
  it("書き換えた下書きは本人にだけ返り、ほかの人には送らない", () =>
    setup("stitch-draft-private", async (h) => {
      expect(h.service.state(A)).toEqual({
        draft: null,
        examples: { status: "idle" },
      });
      await saveDraft(h.ctx, "A の下書き");
      expect(h.service.state(A)?.draft).toBe("A の下書き");
      expect(h.service.state(B)?.draft).toBeNull();
      expect(h.peerMessages).toEqual([]);
      expect(h.outsiderMessages).toEqual([]);
      expect(h.responses).toEqual([]);
    }));

  it("1 人 1 つで、書き直すと置き換わり、空にすると消えて雛形に戻る", () =>
    setup("stitch-draft-replace", async (h) => {
      await saveDraft(h.ctx, "1 回目");
      await saveDraft(h.ctx, "2 回目");
      await saveDraft(h.ctxB, "B の下書き");
      expect(h.service.state(A)?.draft).toBe("2 回目");
      expect(h.service.state(B)?.draft).toBe("B の下書き");
      expect(
        h.sql
          .exec(
            "SELECT COUNT(*) AS n FROM stitch_prompt_drafts WHERE user_id=?",
            A,
          )
          .one().n,
      ).toBe(1);
      await saveDraft(h.ctx, "");
      expect(h.service.state(A)?.draft).toBeNull();
    }));

  it("続きのルームでない・フリーボードでない・中の人でないときは残さない", async () => {
    await setup(
      "stitch-draft-not-continuation",
      async (h) => {
        await saveDraft(h.ctx, "下書き");
        expect(h.service.state(A)).toBeUndefined();
        expect(
          h.sql.exec("SELECT COUNT(*) AS n FROM stitch_prompt_drafts").one().n,
        ).toBe(0);
      },
      { continuation: false },
    );
    await setup(
      "stitch-draft-lobby",
      async (h) => {
        await saveDraft(h.ctx, "下書き");
        expect(
          h.sql.exec("SELECT COUNT(*) AS n FROM stitch_prompt_drafts").one().n,
        ).toBe(0);
      },
      { phase: "lobby" },
    );
    await setup("stitch-draft-expired", async (h) => {
      // セッションが切れた接続からは書かせない。
      await saveDraft({ ...h.ctx, authorizeMutation: () => false }, "下書き");
      await requestExamples({ ...h.ctx, authorizeMutation: () => false });
      expect(h.generate).not.toHaveBeenCalled();
      expect(
        h.sql.exec("SELECT COUNT(*) AS n FROM stitch_prompt_drafts").one().n,
      ).toBe(0);
    });
    await setup("stitch-draft-outsider", async (h) => {
      await saveDraft({ ...h.ctx, userId: OUTSIDER }, "下書き");
      expect(
        h.sql.exec("SELECT COUNT(*) AS n FROM stitch_prompt_drafts").one().n,
      ).toBe(0);
    });
  });
});

describe("埋める所の例を AI に作らせる", () => {
  it("決めた課題・問い・アイデアを渡し、作った例を中の人全員に届けて残す", () =>
    setup("stitch-examples-ok", async (h) => {
      await requestExamples(h.ctx);
      // 作っている最中だと先に全員へ知らせ、ほかの人が同時に押さないようにする。
      expect(updates(h.peerMessages)[0]).toEqual({
        type: "stitch-prompt:examples-updated",
        examples: { status: "pending" },
        operationId: OP,
      });
      await h.settle();
      expect(h.generate).toHaveBeenCalledOnce();
      expect(h.generate.mock.calls[0][0]).toEqual({
        problems: ["準備がいつも直前になる"],
        questions: ["前日に慌てないには？"],
        ideas: ["持ち物を前の晩に知らせる"],
      });
      const ready = { status: "ready", ...GOOD };
      expect(updates(h.peerMessages).at(-1)).toEqual({
        type: "stitch-prompt:examples-updated",
        examples: ready,
        operationId: OP,
      });
      expect(h.outsiderMessages).toEqual([]);
      expect(h.service.state(B)?.examples).toEqual(ready);
    }));

  it("作るのは部屋で 1 回だけで、作った後や作っている最中は作り直さない", () =>
    setup("stitch-examples-once", async (h) => {
      await requestExamples(h.ctx);
      await requestExamples(h.ctxB, OP2);
      await h.settle();
      await requestExamples(h.ctx, OP2);
      await h.settle();
      expect(h.generate).toHaveBeenCalledOnce();
      expect(
        errors(h.responses).map((m) => "operationId" in m && m.operationId),
      ).toEqual([OP2]);
    }));

  it("失敗しても 1 回に数え、失敗を届けて作り直さない（雛形はそのまま使える）", () =>
    setup(
      "stitch-examples-failed",
      async (h) => {
        await requestExamples(h.ctx);
        await h.settle();
        expect(h.service.state(A)?.examples).toEqual({ status: "failed" });
        expect(updates(h.peerMessages).at(-1)?.examples).toEqual({
          status: "failed",
        });
        await requestExamples(h.ctx, OP2);
        await h.settle();
        expect(errors(h.responses)).toHaveLength(1);
      },
      {
        generate: async () => {
          throw new Error("boom");
        },
      },
    ));

  it("AI の返事が形に合わないときは失敗にし、長すぎる例は切って残す", async () => {
    await setup(
      "stitch-examples-bad",
      async (h) => {
        await requestExamples(h.ctx);
        await h.settle();
        expect(h.service.state(A)?.examples).toEqual({ status: "failed" });
      },
      { generate: async () => ({ users: "" }) },
    );
    await setup(
      "stitch-examples-long",
      async (h) => {
        await requestExamples(h.ctx);
        await h.settle();
        const examples = h.service.state(A)?.examples;
        expect(examples?.status).toBe("ready");
        if (examples?.status === "ready")
          expect([...examples.users]).toHaveLength(60);
      },
      { generate: async () => ({ ...GOOD, users: "あ".repeat(80) }) },
    );
  });

  it("作っている途中で DO が入れ替わって返事が来なくても、時間がたてば失敗として見せる", () =>
    setup("stitch-examples-stale", async (h) => {
      h.sql.exec(
        "INSERT INTO stitch_prompt_examples(id, status, created_at) VALUES(1, 'pending', ?)",
        Date.now() - 10 * 60_000,
      );
      expect(h.service.state(A)?.examples).toEqual({ status: "failed" });
    }));

  it("AI を使えない環境では例の欄を出さず、頼まれても断る", () =>
    setup(
      "stitch-examples-disabled",
      async (h) => {
        expect(h.service.state(A)).toEqual({ draft: null, examples: null });
        await requestExamples(h.ctx);
        expect(errors(h.responses)).toHaveLength(1);
      },
      { generate: null },
    ));

  it("続きのルームでない・中の人でないときは断る", async () => {
    await setup(
      "stitch-examples-not-continuation",
      async (h) => {
        await requestExamples(h.ctx);
        await h.settle();
        expect(h.generate).not.toHaveBeenCalled();
        expect(errors(h.responses)).toHaveLength(1);
      },
      { continuation: false },
    );
    await setup("stitch-examples-outsider", async (h) => {
      await requestExamples({ ...h.ctx, userId: OUTSIDER });
      await h.settle();
      expect(h.generate).not.toHaveBeenCalled();
      expect(errors(h.responses)).toHaveLength(1);
    });
  });
});

describe("AI への頼み方", () => {
  it("見た目の例は、作る画面の見た目（色・雰囲気・文字やボタンの大きさ）を答えさせ、物の描写にしない", async () => {
    const run = vi.fn(async () => ({ response: GOOD }));
    await generateStitchPromptExamples({ run } as unknown as Ai, {
      problems: ["ゴミの日を忘れる"],
      questions: [],
      ideas: ["玄関で光る札"],
    });
    const calls = run.mock.calls as unknown as [
      string,
      { messages: { role: string; content: string }[] },
    ][];
    const system = calls[0][1].messages[0].content;
    expect(system).toMatch(/look: .*app screen/);
    expect(system).toMatch(/button/);
    expect(system).toMatch(/not .*physical/);
  });
});

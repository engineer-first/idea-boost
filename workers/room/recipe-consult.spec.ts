// 開始待ちで「どんな場面？」を AI に相談する。中の参加者なら誰でも、部屋で 2 回まで。
// 返事は見本のカードだけに整え、全員に同じものを見せ、入り直しても残る。
import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../contracts/room-protocol";
import { runInRoomDO } from "../test-helpers";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import type { HandlerCtx } from "./handler-context";
import { savePhase } from "./phase-store";
import {
  type RecipeConsultGenerator,
  RecipeConsultService,
  recipeConsultHandlers,
} from "./recipe-consult";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "99999999-9999-4999-8999-999999999999";
const OP = "55555555-5555-4555-8555-555555555555";
const OP2 = "66666666-6666-4666-8666-666666666666";
const OP3 = "77777777-7777-4777-8777-777777777777";

type Harness = {
  ctx: HandlerCtx;
  responses: ServerMessage[];
  peerMessages: ServerMessage[];
  outsiderMessages: ServerMessage[];
  service: RecipeConsultService;
  generate: ReturnType<typeof vi.fn<RecipeConsultGenerator>>;
  settle: () => Promise<void>;
};

const GOOD = {
  cards: [
    {
      recipe: "quick",
      reason: "授業の1コマで決めきれる",
      axisY: "面白さ",
      axisX: "準備の軽さ",
    },
    { recipe: "express", reason: "残り15分で一つに絞る", axisY: "", axisX: "" },
  ],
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
  options: { generate?: RecipeConsultGenerator | null } = {},
) {
  await runInRoomDO(name, async (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO members(user_id) VALUES (?1), (?2)", A, B);
    savePhase(sql, { kind: "lobby" });
    const responses: ServerMessage[] = [];
    const ownMessages: ServerMessage[] = [];
    const peerMessages: ServerMessage[] = [];
    const outsiderMessages: ServerMessage[] = [];
    const ws = socket(A, ownMessages);
    const generate = vi.fn<RecipeConsultGenerator>(async () => GOOD);
    const pending: Promise<unknown>[] = [];
    const broadcaster = new RoomBroadcaster({
      getWebSockets: () => [
        ws,
        socket(B, peerMessages),
        socket(OUTSIDER, outsiderMessages),
      ],
    });
    const service = new RecipeConsultService({
      storage: state.storage,
      broadcaster,
      generate: options.generate === undefined ? generate : options.generate,
      waitUntil: (promise) => pending.push(promise),
    });
    const ctx: HandlerCtx = {
      sql,
      storage: state.storage,
      userId: A,
      ws,
      reply: (response) => responses.push(response),
      broadcaster,
      refreshSnapshots: () => {},
      recipeConsult: service,
    };
    await test({
      ctx,
      responses,
      peerMessages,
      outsiderMessages,
      service,
      generate,
      settle: async () => {
        while (pending.length) await pending.shift();
      },
    });
  });
}

function consult(h: Harness, scene: string, operationId = OP) {
  return recipeConsultHandlers["room:recipe-consult"](h.ctx, {
    type: "room:recipe-consult",
    scene,
    operationId,
  });
}

const consulted = (messages: ServerMessage[]) =>
  messages.filter((m) => m.type === "room:recipe-consulted");
const errors = (messages: ServerMessage[]) =>
  messages.filter((m) => m.type === "error");

describe("開始待ちで AI に流れを相談する", () => {
  it("場面と見本の一覧を AI に渡し、見本のカードに整えた返事を中の参加者全員に届ける", () =>
    setup("recipe-consult-ok", async (h) => {
      expect(h.service.state()).toEqual({ remaining: 2, consultations: [] });
      await consult(h, "高校の授業で文化祭の出し物を決める");
      await h.settle();
      expect(h.generate).toHaveBeenCalledOnce();
      const request = h.generate.mock.calls[0][0];
      expect(request.scene).toBe("高校の授業で文化祭の出し物を決める");
      expect(request.recipes.map((recipe) => recipe.id)).toEqual([
        "thorough",
        "balanced",
        "quick",
        "express",
      ]);
      const expected = {
        remaining: 1,
        consultations: [
          {
            scene: "高校の授業で文化祭の出し物を決める",
            cards: [
              {
                recipeId: "quick",
                reason: "授業の1コマで決めきれる",
                axisLabels: { y: "面白さ", x: "準備の軽さ" },
              },
              {
                recipeId: "express",
                reason: "残り15分で一つに絞る",
                axisLabels: null,
              },
            ],
          },
        ],
      };
      expect(consulted(h.peerMessages)).toEqual([
        {
          type: "room:recipe-consulted",
          recipeConsult: expected,
          operationId: OP,
        },
      ]);
      expect(consulted(h.outsiderMessages)).toEqual([]);
      // 入り直しても残る。
      expect(h.service.state()).toEqual(expected);
    }));

  it("知らない見本・重なり・長すぎる理由や軸の名前は除いたり切ったりして、カードを 3 枚までにする", () =>
    setup(
      "recipe-consult-sanitize",
      async (h) => {
        await consult(h, "会議のふりかえり");
        await h.settle();
        const cards = h.service.state()?.consultations[0]?.cards;
        expect(cards).toEqual([
          {
            recipeId: "quick",
            reason: "あ".repeat(60),
            axisLabels: null,
          },
          { recipeId: "express", reason: "短く", axisLabels: null },
          { recipeId: "thorough", reason: "じっくり", axisLabels: null },
        ]);
      },
      {
        generate: async () => ({
          cards: [
            { recipe: "free-board", reason: "自由に", axisY: "", axisX: "" },
            {
              recipe: "quick",
              reason: "あ".repeat(70),
              axisY: "とても長い軸の名前がここに入る",
              axisX: "手軽さ",
            },
            { recipe: "quick", reason: "重なり", axisY: "", axisX: "" },
            { recipe: "express", reason: "短く", axisY: "効果", axisX: "" },
            { recipe: "thorough", reason: "じっくり", axisY: "", axisX: "" },
            { recipe: "balanced", reason: "4枚目", axisY: "", axisX: "" },
          ],
        }),
      },
    ));

  it("相談は部屋で 2 回まで。失敗した相談も 1 回に数え、3 回目は AI を呼ばずに断る", () =>
    setup(
      "recipe-consult-limit",
      async (h) => {
        await consult(h, "ハッカソン", OP);
        await h.settle();
        expect(errors(h.responses)).toEqual([
          expect.objectContaining({ code: "forbidden", operationId: OP }),
        ]);
        expect(h.service.state()).toEqual({ remaining: 1, consultations: [] });
        // 失敗しても残りの回数は全員の画面で減る。
        expect(consulted(h.peerMessages)).toEqual([
          {
            type: "room:recipe-consulted",
            recipeConsult: { remaining: 1, consultations: [] },
            operationId: OP,
          },
        ]);
        await consult(h, "ハッカソン", OP2);
        await h.settle();
        await consult(h, "ハッカソン", OP3);
        await h.settle();
        expect(generate).toHaveBeenCalledTimes(2);
        expect(errors(h.responses).at(-1)).toMatchObject({
          code: "forbidden",
          operationId: OP3,
        });
        expect(h.service.state()?.remaining).toBe(0);
      },
      { generate: (...args) => generate(...args) },
    ));

  it("相談の返事を待っている間は、ほかの相談を受けない", () => {
    let answer: (value: unknown) => void = () => {};
    const slow = vi.fn<RecipeConsultGenerator>(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    return setup(
      "recipe-consult-running",
      async (h) => {
        await consult(h, "授業", OP);
        await consult(h, "授業", OP2);
        expect(errors(h.responses)).toEqual([
          expect.objectContaining({ code: "forbidden", operationId: OP2 }),
        ]);
        answer(GOOD);
        await h.settle();
        expect(slow).toHaveBeenCalledOnce();
        expect(h.service.state()?.consultations).toHaveLength(1);
      },
      { generate: slow },
    );
  });

  it("始まった後・在籍していない人・セッションの切れた接続・AI を使えない環境では断り、AI を呼ばない", async () => {
    await setup("recipe-consult-started", async (h) => {
      savePhase(h.ctx.sql, { kind: "step", phase: 1, step: 1 });
      await consult(h, "授業");
      expect(errors(h.responses)).toHaveLength(1);
      expect(h.generate).not.toHaveBeenCalled();
    });
    await setup("recipe-consult-outsider", async (h) => {
      h.ctx.userId = OUTSIDER;
      await consult(h, "授業");
      expect(errors(h.responses)).toHaveLength(1);
      expect(h.generate).not.toHaveBeenCalled();
    });
    await setup("recipe-consult-expired", async (h) => {
      // セッションの切れた接続からの相談は受けない。
      h.ctx.authorizeMutation = () => false;
      await consult(h, "授業");
      expect(errors(h.responses)).toHaveLength(1);
      expect(h.generate).not.toHaveBeenCalled();
    });
    await setup(
      "recipe-consult-disabled",
      async (h) => {
        expect(h.service.state()).toBeUndefined();
        await consult(h, "授業");
        expect(errors(h.responses)).toHaveLength(1);
      },
      { generate: null },
    );
  });
});

// 1 回目は失敗し、2 回目は成功する AI。
const generate = vi
  .fn<RecipeConsultGenerator>()
  .mockRejectedValueOnce(new Error("AI failed"))
  .mockResolvedValue(GOOD);

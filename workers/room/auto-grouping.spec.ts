import { describe, expect, it, vi } from "vitest";
import type { AutoGroupingStyle } from "../../contracts/auto-grouping";
import { calculateClusters } from "../../contracts/grouping";
import type { ServerMessage } from "../../contracts/room-protocol";
import {
  getRoomRecipe,
  roomRecipeFlowSteps,
} from "../../contracts/room-recipes";
import { runInRoomDO } from "../test-helpers";
import {
  AUTO_GROUPING_ATTEMPT_LIMIT,
  type AutoGroupingGenerator,
  type AutoGroupingRequest,
  AutoGroupingService,
  tidyGroupName,
} from "./auto-grouping";
import { RoomBroadcaster, type SocketAttachment } from "./broadcast";
import { setDecision } from "./decisions";
import { listGroups, saveGroups } from "./groups";
import type { HandlerCtx } from "./handler-context";
import { getBoardMutationForbiddenMessage } from "./message-rules";
import { moveHandlers } from "./move-operations";
import { deleteNote, findNote, insertNote, listSharedNotes } from "./notes";
import { getPhaseRevision, savePhase } from "./phase-store";
import { saveTimerState } from "./timer";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const OP = "55555555-5555-4555-8555-555555555555";
const OP2 = "66666666-6666-4666-8666-666666666666";
const UNDO = "77777777-7777-4777-8777-777777777777";
const PREVIEW = "88888888-8888-4888-8888-888888888888";
const note = (n: number) =>
  `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
// 1・3 は移動、2・4 はお金の話。
const CONTENTS = ["電車が混む", "昼食が高い", "バスが来ない", "教科書が高い"];

type Harness = {
  ctx: HandlerCtx;
  responses: ServerMessage[];
  peerMessages: Record<string, unknown>[];
  outsiderMessages: Record<string, unknown>[];
  service: AutoGroupingService;
  generate: ReturnType<typeof vi.fn<AutoGroupingGenerator>>;
  settle: () => Promise<void>;
  applied: () => number;
};

function byTopic(request: AutoGroupingRequest) {
  const transit = request.notes.filter((n) => /電車|バス|自転車/.test(n.text));
  const money = request.notes.filter((n) => /高い/.test(n.text));
  return {
    groups: [
      ...(transit.length
        ? [{ name: "通学の移動", notes: transit.map((n) => n.n) }]
        : []),
      ...(money.length ? [{ name: "お金", notes: money.map((n) => n.n) }] : []),
    ],
  };
}

function addNote(sql: SqlStorage, n: number, content: string) {
  insertNote(sql, {
    id: note(n),
    author_id: A,
    content,
    visibility: "shared",
    color: "yellow",
    font_size: 16,
    x: 100 + n * 400,
    y: 100 + (n % 2) * 500,
    stack_order: n,
    phase: 1,
    excluded: false,
    created_at: "2026-12-03T00:00:00.000Z",
    updated_at: "2026-12-03T00:00:00.000Z",
  });
}

async function setup(
  name: string,
  test: (h: Harness) => Promise<void>,
  options: {
    generate?: AutoGroupingGenerator | null;
    contents?: string[];
  } = {},
) {
  await runInRoomDO(name, async (_instance, state) => {
    const sql = state.storage.sql;
    sql.exec("INSERT INTO members(user_id) VALUES (?1), (?2)", A, B);
    savePhase(sql, { kind: "step", phase: 1, step: 3 });
    saveTimerState(sql, {
      status: "running",
      endsAt: Date.now() + 60_000,
      durationMs: 60_000,
    });
    for (const [index, content] of (options.contents ?? CONTENTS).entries())
      addNote(sql, index + 1, content);
    let attachment: SocketAttachment = {
      userId: A,
      sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
    };
    const responses: ServerMessage[] = [];
    const ws = {
      deserializeAttachment: () => attachment,
      serializeAttachment: (next: SocketAttachment) => {
        attachment = next;
      },
      readyState: 1,
      send: () => {},
    } as unknown as WebSocket;
    const peerMessages: Record<string, unknown>[] = [];
    const peer = {
      deserializeAttachment: () => ({
        userId: B,
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
      }),
      readyState: 1,
      send: (payload: string) => peerMessages.push(JSON.parse(payload)),
    } as unknown as WebSocket;
    // メンバーでない人の接続（外された後も残っている端末など）。
    const outsiderMessages: Record<string, unknown>[] = [];
    const outsider = {
      deserializeAttachment: () => ({
        userId: "99999999-9999-4999-8999-999999999999",
        sessionExpiresAt: Math.floor(Date.now() / 1000) + 600,
      }),
      readyState: 1,
      send: (payload: string) => outsiderMessages.push(JSON.parse(payload)),
    } as unknown as WebSocket;
    const ctx: HandlerCtx = {
      sql,
      storage: state.storage,
      userId: A,
      ws,
      reply: (response) => responses.push(response),
      broadcaster: new RoomBroadcaster({
        getWebSockets: () => [ws, peer, outsider],
      }),
      refreshSnapshots: () => {},
    };
    const generate = vi.fn<AutoGroupingGenerator>(async (request) =>
      byTopic(request),
    );
    const pending: Promise<unknown>[] = [];
    let appliedCount = 0;
    const service = new AutoGroupingService({
      storage: state.storage,
      broadcaster: ctx.broadcaster,
      generate: options.generate === undefined ? generate : options.generate,
      waitUntil: (promise) => pending.push(promise),
      onApplied: () => {
        appliedCount += 1;
      },
    });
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
      applied: () => appliedCount,
    });
  });
}

function apply(h: Harness, operationId = OP, style?: AutoGroupingStyle) {
  h.service.apply(h.ctx, {
    type: "group:auto:apply",
    operationId,
    expectedPhaseRevision: getPhaseRevision(h.ctx.sql),
    ...(style ? { style } : {}),
  });
}

function preview(
  h: Harness,
  operationId = PREVIEW,
  ctx = h.ctx,
  style?: AutoGroupingStyle,
) {
  h.service.preview(ctx, {
    type: "group:auto:preview",
    operationId,
    expectedPhaseRevision: getPhaseRevision(h.ctx.sql),
    ...(style ? { style } : {}),
  });
}

const proposals = (messages: unknown[]) =>
  messages.filter(
    (m) => (m as { type: string }).type === "group:auto:proposal",
  ) as Extract<ServerMessage, { type: "group:auto:proposal" }>[];

function clustersOf(sql: SqlStorage, phase = 1): string[][] {
  return calculateClusters(listSharedNotes(sql, phase))
    .filter((c) => c.length > 1)
    .map((c) => [...c].sort())
    .sort((a, b) => a[0].localeCompare(b[0]));
}

const states = (messages: unknown[]) =>
  messages
    .filter((m) => (m as { type: string }).type === "group:auto:state")
    .map((m) => (m as { status: string }).status);

const failing = vi.fn<AutoGroupingGenerator>(async () => {
  throw new Error("ai down");
});

describe("AI でグループ分け", () => {
  it("AI の返事を待つ間にルームが閉じたら、消した記録を書き戻さない", async () => {
    for (const fails of [false, true]) {
      let answer = () => {};
      const waiting = new Promise<void>((resolve) => {
        answer = resolve;
      });
      await setup(
        `auto-closed-${fails}`,
        async (h) => {
          h.service.prepare(h.ctx);
          h.ctx.sql.exec(
            "INSERT INTO room_creation_marker(id, host_id, closed) VALUES(1, 'x', 1) ON CONFLICT(id) DO UPDATE SET closed=1",
          );
          h.ctx.sql.exec("DELETE FROM auto_groupings");
          answer();
          await h.settle();
          expect(
            h.ctx.sql.exec("SELECT * FROM auto_groupings").toArray(),
          ).toEqual([]);
        },
        {
          generate: async (request) => {
            await waiting;
            if (fails) throw new Error("failed");
            return byTopic(request);
          },
        },
      );
    }
  });

  it("1-3 に来た画面の準備要求で1回だけ先に計算し、押すと AI を呼ばずにすぐ案を返す", () =>
    setup("auto-group-prepare-once", async (h) => {
      h.service.prepare(h.ctx);
      h.service.prepare(h.ctx);
      await h.settle();
      h.service.prepare(h.ctx);
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(1);
      expect(states(h.peerMessages)).toContain("computing");
      expect(states(h.responses).at(-1)).toBe("ready");
      const before = listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y]);
      preview(h);
      // 計算済みなので、待たずにその場で案が返る。付箋は動かさない。
      expect(proposals(h.responses).at(-1)?.groups.length).toBe(2);
      expect(h.generate).toHaveBeenCalledTimes(1);
      expect(listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y])).toEqual(before);
    }));

  it("1-3 以外のステップでは、準備要求で AI を呼ばない", () =>
    setup("auto-group-prepare-other-step", async (h) => {
      for (const phase of [
        { kind: "step", phase: 1, step: 2 },
        { kind: "step", phase: 1, step: 4 },
        { kind: "step", phase: 2, step: 3 },
        { kind: "free" },
      ] as const) {
        savePhase(h.ctx.sql, phase);
        h.service.prepare(h.ctx);
        await h.settle();
      }
      expect(h.generate).not.toHaveBeenCalled();
    }));

  it("先回りの計算が失敗した直後は、ほかの人の準備要求で呼び直さない。押したときは呼び直す", () =>
    setup(
      "auto-group-prepare-failed",
      async (h) => {
        h.service.prepare(h.ctx);
        await h.settle();
        h.service.prepare(h.ctx);
        await h.settle();
        expect(failing).toHaveBeenCalledTimes(1);
        preview(h);
        await h.settle();
        expect(failing).toHaveBeenCalledTimes(2);
      },
      { generate: failing },
    ));

  it("押すと1回だけ計算し、押した人にだけ案を返す。開き直しても作り直さず、付箋は動かさない", () =>
    setup("auto-group-preview-once", async (h) => {
      const before = listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y]);
      preview(h);
      preview(h, OP2);
      await h.settle();
      preview(h, UNDO);
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(1);
      const sent = proposals(h.responses);
      expect(sent.map((p) => p.operationId)).toEqual([PREVIEW, OP2, UNDO]);
      for (const proposal of sent) {
        expect(proposal.reason).toBeUndefined();
        expect(
          proposal.groups.map((g) => [g.name, [...g.noteIds].sort()]).sort(),
        ).toEqual([
          ["お金", [note(2), note(4)]],
          ["通学の移動", [note(1), note(3)]],
        ]);
      }
      expect(proposals(h.peerMessages)).toEqual([]);
      expect(proposals(h.outsiderMessages)).toEqual([]);
      expect(listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y])).toEqual(before);
      expect(h.generate.mock.calls[0][0].notes.map((n) => n.text)).toEqual(
        CONTENTS,
      );
      expect(h.generate.mock.calls[0][0].notes.map((n) => n.text)).toEqual(
        CONTENTS,
      );
      expect(states(h.peerMessages)).toContain("computing");
      expect(states(h.peerMessages).at(-1)).toBe("ready");
    }));

  it("1枚だけのグループは案にも当てはめにも出さない", () =>
    setup(
      "auto-group-preview-single",
      async (h) => {
        preview(h);
        await h.settle();
        expect(proposals(h.responses).at(-1)?.groups).toEqual([
          { name: "お金", noteIds: [note(2), note(4)] },
        ]);
      },
      { contents: ["電車が混む", "昼食が高い", "眠い", "教科書が高い"] },
    ));

  it("案を見た後の「これにする」は同じ分け方をすぐ当てはめ、全員に同じ位置とグループ名を送る", () =>
    setup("auto-group-apply", async (h) => {
      preview(h);
      await h.settle();
      apply(h);
      expect(h.generate).toHaveBeenCalledTimes(1);
      expect(clustersOf(h.ctx.sql)).toEqual([
        [note(1), note(3)],
        [note(2), note(4)],
      ]);
      expect(
        listGroups(h.ctx.sql)
          .map((g) => g.name)
          .sort(),
      ).toEqual(["お金", "通学の移動"]);
      expect(h.responses.at(-1)).toMatchObject({
        type: "note:move:result",
        operationId: OP,
        status: "accepted",
        receipt: { changed: true },
      });
      const moved = h.peerMessages.find((m) => m.type === "notes:moved");
      expect(moved).toMatchObject({ operationId: OP });
      expect(moved?.groups).toHaveLength(2);
      expect(h.applied()).toBe(1);
    }));

  it("当てはめは既存の「移動を元に戻す」で、押す前の位置とグループに戻せる", () =>
    setup("auto-group-undo", async (h) => {
      saveGroups(h.ctx.storage, [
        { id: OP2, name: "手で付けた名前", noteIds: [note(1), note(2)] },
      ]);
      // 手で作ったグループは、付箋が近くにある間だけ枠になる。
      h.ctx.sql.exec("UPDATE notes SET x=520,y=100 WHERE id=?1", note(2));
      const before = listSharedNotes(h.ctx.sql).map(({ id, x, y }) => ({
        id,
        x,
        y,
      }));
      const groupsBefore = listGroups(h.ctx.sql);
      preview(h);
      await h.settle();
      apply(h);
      const result = h.responses.at(-1);
      if (result?.type !== "note:move:result" || !result.receipt)
        throw new Error("receipt がありません");
      moveHandlers["note:move:inverse"](h.ctx, {
        type: "note:move:inverse",
        operationId: UNDO,
        sourceOperationId: OP,
        expectedTargets: result.receipt.affected,
        expectedGroupRevision: result.receipt.groupRevisionAfter,
      });
      expect(h.responses.at(-1)).toMatchObject({
        operationId: UNDO,
        status: "accepted",
      });
      expect(
        listSharedNotes(h.ctx.sql).map(({ id, x, y }) => ({ id, x, y })),
      ).toEqual(before);
      expect(listGroups(h.ctx.sql)).toEqual(
        groupsBefore.map((g) => ({ ...g, updatedAt: expect.any(String) })),
      );
    }));

  it("付箋が増えたら、案を開き直した時点で足りない付箋だけを AI に送って補う", () =>
    setup("auto-group-delta", async (h) => {
      preview(h);
      await h.settle();
      addNote(h.ctx.sql, 5, "自転車置き場が遠い");
      preview(h, OP2);
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(2);
      apply(h);
      expect(h.generate).toHaveBeenCalledTimes(2);
      const request = h.generate.mock.calls[1][0];
      expect(request.notes.map((n) => n.text)).toEqual(["自転車置き場が遠い"]);
      expect([...request.existingGroups].sort()).toEqual([
        "お金",
        "通学の移動",
      ]);
      expect(h.responses.at(-1)).toMatchObject({
        operationId: OP,
        status: "accepted",
      });
      expect(clustersOf(h.ctx.sql)).toEqual([
        [note(1), note(3), note(5)],
        [note(2), note(4)],
      ]);
    }));

  it("付箋が減っただけなら AI を呼ばない", () =>
    setup("auto-group-removed", async (h) => {
      addNote(h.ctx.sql, 5, "自転車置き場が遠い");
      preview(h);
      await h.settle();
      deleteNote(h.ctx.sql, note(5));
      apply(h);
      expect(h.generate).toHaveBeenCalledTimes(1);
      expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
      expect(clustersOf(h.ctx.sql)).toEqual([
        [note(1), note(3)],
        [note(2), note(4)],
      ]);
    }));

  it("AI が失敗したら状態で知らせ、押しても付箋を動かさず理由を返す", () =>
    setup(
      "auto-group-failed",
      async (h) => {
        const before = listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y]);
        preview(h);
        await h.settle();
        expect(states(h.peerMessages).at(-1)).toBe("failed");
        apply(h);
        await h.settle();
        expect(h.responses.at(-1)).toMatchObject({
          operationId: OP,
          status: "rejected",
          reason: expect.any(String),
        });
        expect(listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y])).toEqual(
          before,
        );
      },
      {
        generate: async () => {
          throw new Error("AI down");
        },
      },
    ));

  it("AI の返事の形が違っても、知らない付箋や重複は使わない", () =>
    setup(
      "auto-group-invalid",
      async (h) => {
        preview(h);
        await h.settle();
        apply(h);
        expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
        expect(clustersOf(h.ctx.sql)).toEqual([[note(1), note(2)]]);
        expect(listGroups(h.ctx.sql).map((g) => g.name)).toEqual([
          "とても長いグループ名とても長いグループ名",
        ]);
      },
      {
        generate: async () => ({
          groups: [
            {
              name: "とても長いグループ名とても長いグループ名です",
              notes: [1, 2, 2, 99],
            },
            { name: "", notes: [1] },
          ],
        }),
      },
    ));

  it("「連絡・連絡網」のように重なる言葉を並べた名前は、重なりを除いて見出しにする", () =>
    setup(
      "auto-group-overlap-name",
      async (h) => {
        preview(h);
        await h.settle();
        apply(h);
        expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
        expect(listGroups(h.ctx.sql).map((g) => g.name)).toEqual([
          "連絡網",
          "会計・経費",
        ]);
      },
      {
        generate: async () => ({
          groups: [
            { name: "連絡・連絡網", notes: [1, 3] },
            { name: " 会計 ・ 経費 ・会計 ", notes: [2, 4] },
          ],
        }),
      },
    ));

  it("前に保存した分け方の重なった名前も、当てはめるときに整える", () =>
    setup("auto-group-stored-overlap", async (h) => {
      h.ctx.sql.exec(
        "INSERT INTO auto_groupings(cache_key,value_json) VALUES('latest','\"old\"'),('result:old',?)",
        JSON.stringify({
          groups: [
            { name: "連絡・連絡網", noteIds: [note(1), note(3)] },
            { name: "連絡網", noteIds: [note(2), note(4)] },
          ],
          covered: [note(1), note(2), note(3), note(4)],
        }),
      );
      apply(h);
      expect(h.generate).not.toHaveBeenCalled();
      expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
      expect(listGroups(h.ctx.sql).map((g) => g.name)).toEqual(["連絡網"]);
    }));

  it("AI を止めた環境では計算せず、使えないことを返す", () =>
    setup(
      "auto-group-disabled",
      async (h) => {
        h.service.prepare(h.ctx);
        expect(h.responses.at(-1)).toEqual({
          type: "group:auto:state",
          status: "unavailable",
          reason: "disabled",
        });
        preview(h);
        await h.settle();
        expect(proposals(h.responses).at(-1)).toEqual({
          type: "group:auto:proposal",
          operationId: PREVIEW,
          groups: [],
          reason: "disabled",
        });
        apply(h);
        expect(h.responses.at(-1)).toMatchObject({ status: "rejected" });
      },
      { generate: null },
    ));

  it("文のある共有付箋が3枚未満なら AI を呼ばない", () =>
    setup(
      "auto-group-too-few",
      async (h) => {
        preview(h);
        await h.settle();
        expect(h.generate).not.toHaveBeenCalled();
        expect(proposals(h.responses).at(-1)).toMatchObject({
          groups: [],
          reason: "too-few",
        });
      },
      { contents: ["電車が混む", "昼食が高い", " "] },
    ));

  it(`AI を呼ぶのはルームで${AUTO_GROUPING_ATTEMPT_LIMIT}回まで`, () =>
    setup("auto-group-limit", async (h) => {
      for (let i = 0; i < AUTO_GROUPING_ATTEMPT_LIMIT + 2; i++) {
        addNote(h.ctx.sql, 10 + i, `電車 ${i}`);
        preview(h);
        await h.settle();
      }
      expect(h.generate).toHaveBeenCalledTimes(AUTO_GROUPING_ATTEMPT_LIMIT);
      // 上限の後も、計算済みの分け方は使える。新しい付箋は1枚ずつ離して置く。
      h.service.prepare(h.ctx);
      await h.settle();
      // 先回りの準備要求でも、上限を越えて AI を呼ばない。
      expect(h.generate).toHaveBeenCalledTimes(AUTO_GROUPING_ATTEMPT_LIMIT);
      expect(states(h.responses).at(-1)).toBe("ready");
      expect(proposals(h.responses).at(-1)?.groups.length).toBeGreaterThan(0);
      apply(h);
      expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
    }));

  it("ほかの人が付箋を掴んでいる間は当てはめない", () =>
    setup("auto-group-locked", async (h) => {
      preview(h);
      await h.settle();
      h.ctx.sql.exec(
        "INSERT INTO note_move_operations(operation_id,user_id,connection_id,request_json,state,lease_until,created_at) VALUES (?1,?2,'c','{}','active',?3,?4)",
        OP2,
        B,
        Date.now() + 15_000,
        Date.now(),
      );
      h.ctx.sql.exec(
        "INSERT INTO note_move_locks(note_id,operation_id) VALUES (?1,?2)",
        note(1),
        OP2,
      );
      apply(h);
      expect(h.responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(findNote(h.ctx.sql, note(2))?.x).toBe(900);
    }));
});

describe("AI が付けたグループ名の整え方", () => {
  it.each([
    ["連絡・連絡網", "連絡網"],
    ["連絡網・連絡", "連絡網"],
    ["準備・発注管理", "準備・発注管理"],
    ["通学／通学", "通学"],
    ["お金", "お金"],
    ["  ・ ", ""],
    ["Q&A", "Q&A"],
    ["A/Bテスト", "A/Bテスト"],
    [
      "とても長いグループ名とても長いグルー・別の語",
      "とても長いグループ名とても長いグルー",
    ],
  ])("%s → %s", (raw, expected) => {
    expect(tidyGroupName(raw)).toBe(expected);
  });
});

describe("AI でグループ分けの認可と可視性", () => {
  it("自分だけの付箋や別のフェーズの付箋は AI に送らず、動かさない", () =>
    setup("auto-group-private", async (h) => {
      insertNote(h.ctx.sql, {
        id: note(7),
        author_id: B,
        content: "まだ共有していないメモ",
        visibility: "private",
        color: "yellow",
        font_size: 16,
        x: 5000,
        y: 5000,
        stack_order: 7,
        phase: 1,
        excluded: false,
        created_at: "2026-12-03T00:00:00.000Z",
        updated_at: "2026-12-03T00:00:00.000Z",
      });
      insertNote(h.ctx.sql, {
        id: note(8),
        author_id: B,
        content: "フェーズ3の案",
        visibility: "shared",
        color: "yellow",
        font_size: 16,
        x: 6000,
        y: 6000,
        stack_order: 8,
        phase: 3,
        excluded: false,
        created_at: "2026-12-03T00:00:00.000Z",
        updated_at: "2026-12-03T00:00:00.000Z",
      });
      preview(h);
      await h.settle();
      const shown = proposals(h.responses).flatMap((p) =>
        p.groups.flatMap((g) => g.noteIds),
      );
      expect(shown).not.toContain(note(7));
      expect(shown).not.toContain(note(8));
      apply(h);
      const sent = h.generate.mock.calls.flatMap(([r]) =>
        r.notes.map((n) => n.text),
      );
      expect(sent).not.toContain("まだ共有していないメモ");
      expect(sent).not.toContain("フェーズ3の案");
      expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
      expect(findNote(h.ctx.sql, note(7))).toMatchObject({ x: 5000, y: 5000 });
      expect(findNote(h.ctx.sql, note(8))).toMatchObject({ x: 6000, y: 6000 });
    }));

  it("「これにする」では AI を呼ばない。まだ案が無い・付箋が増えて案と合わないときは断る", () =>
    setup("auto-group-apply-no-ai", async (h) => {
      const before = listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y]);
      apply(h);
      expect(h.responses.at(-1)).toMatchObject({
        operationId: OP,
        status: "rejected",
      });
      preview(h);
      await h.settle();
      addNote(h.ctx.sql, 5, "自転車置き場が遠い");
      apply(h, OP2);
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(1);
      expect(h.responses.at(-1)).toMatchObject({
        operationId: OP2,
        status: "rejected",
      });
      expect(
        listSharedNotes(h.ctx.sql)
          .filter((n) => n.id !== note(5))
          .map((n) => [n.x, n.y]),
      ).toEqual(before);
    }));

  it.each([
    [
      "退出した",
      (sql: SqlStorage) => sql.exec("DELETE FROM members WHERE user_id=?1", A),
    ],
    [
      "工程が変わった",
      (sql: SqlStorage) => savePhase(sql, { kind: "step", phase: 1, step: 4 }),
    ],
    [
      "タイマーが止まった",
      (sql: SqlStorage) =>
        saveTimerState(sql, {
          status: "paused",
          remainingMs: 1000,
          durationMs: 60_000,
        }),
    ],
  ])("AI の計算を待つ間に%sら、案を返さない", (_label, change) => {
    let release: (value: unknown) => void = () => {};
    return setup(
      `auto-group-wait-${_label}`,
      async (h) => {
        preview(h);
        change(h.ctx.sql);
        release({ groups: [{ name: "全部", notes: [1, 2, 3, 4] }] });
        await h.settle();
        expect(proposals(h.responses)).toEqual([
          {
            type: "group:auto:proposal",
            operationId: PREVIEW,
            groups: [],
            reason: "not-now",
          },
        ]);
      },
      {
        generate: () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      },
    );
  });

  it("ほかの人の操作 ID には、あるかどうかも中身も返さない", () =>
    setup("auto-group-foreign-op", async (h) => {
      preview(h);
      await h.settle();
      apply(h);
      const other: HandlerCtx = { ...h.ctx, userId: B };
      h.service.apply(other, {
        type: "group:auto:apply",
        operationId: OP,
        expectedPhaseRevision: getPhaseRevision(h.ctx.sql),
      });
      expect(h.responses.at(-1)).toEqual({
        type: "note:move:result",
        operationId: OP,
        status: "unknown",
      });
    }));

  it("見えない付箋を含むグループを巻き込むときは、位置も含めて何も変えない", () =>
    setup("auto-group-invisible-group", async (h) => {
      insertNote(h.ctx.sql, {
        id: note(7),
        author_id: B,
        content: "Bだけのメモ",
        visibility: "private",
        color: "yellow",
        font_size: 16,
        x: 100,
        y: 100,
        stack_order: 7,
        phase: 1,
        excluded: false,
        created_at: "2026-12-03T00:00:00.000Z",
        updated_at: "2026-12-03T00:00:00.000Z",
      });
      h.ctx.sql.exec(
        "INSERT INTO groups(id,name,note_ids,created_at,updated_at) VALUES (?1,'見えない',?2,'now','now')",
        OP2,
        JSON.stringify([note(1), note(7)]),
      );
      const before = listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y]);
      preview(h);
      await h.settle();
      apply(h);
      expect(h.responses.at(-1)).toMatchObject({ status: "rejected" });
      expect(listSharedNotes(h.ctx.sql).map((n) => [n.x, n.y])).toEqual(before);
      expect(listGroups(h.ctx.sql).map((g) => g.id)).toEqual([OP2]);
    }));

  it.each([
    [
      "メンバーでない人",
      (h: Harness) => {
        h.ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      },
    ],
    [
      "1-3 以外のステップ",
      (h: Harness) => {
        savePhase(h.ctx.sql, { kind: "step", phase: 1, step: 4 });
      },
    ],
    [
      "タイマーが止まっているとき",
      (h: Harness) => {
        saveTimerState(h.ctx.sql, {
          status: "paused",
          remainingMs: 1000,
          durationMs: 60_000,
        });
      },
    ],
    [
      "課題の採用を決めた後",
      (h: Harness) => {
        setDecision(h.ctx.sql, 1, note(1), A, "電車が混む");
      },
    ],
    [
      "セッションの切れた接続",
      (h: Harness) => {
        h.ctx.authorizeMutation = () => false;
      },
    ],
  ])("%sには案を返さず、AI も呼ばない", (label, change) =>
    setup(`auto-group-preview-deny-${label}`, async (h) => {
      change(h);
      preview(h);
      await h.settle();
      expect(h.generate).not.toHaveBeenCalled();
      expect(proposals(h.responses)).toEqual([
        {
          type: "group:auto:proposal",
          operationId: PREVIEW,
          groups: [],
          reason: "not-now",
        },
      ]);
    }),
  );

  it("古い版からの案の要求には案を返さない", () =>
    setup("auto-group-preview-stale", async (h) => {
      h.service.preview(h.ctx, {
        type: "group:auto:preview",
        operationId: PREVIEW,
        expectedPhaseRevision: getPhaseRevision(h.ctx.sql) + 1,
      });
      await h.settle();
      expect(h.generate).not.toHaveBeenCalled();
      expect(proposals(h.responses).at(-1)?.groups).toEqual([]);
    }));

  it("計算を待つ間に外されたら、案を返さない", () => {
    let release: (value: unknown) => void = () => {};
    return setup(
      "auto-group-preview-removed",
      async (h) => {
        preview(h);
        h.ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
        release({ groups: [{ name: "全部", notes: [1, 2, 3, 4] }] });
        await h.settle();
        expect(proposals(h.responses).at(-1)).toMatchObject({
          groups: [],
          reason: "not-now",
        });
      },
      {
        generate: () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      },
    );
  });

  it("案を作った後に共有を取り消した付箋は、開き直した案に出さない", () =>
    setup("auto-group-preview-unpublished", async (h) => {
      preview(h);
      await h.settle();
      h.ctx.sql.exec(
        "UPDATE notes SET visibility='private' WHERE id=?1",
        note(3),
      );
      preview(h, OP2);
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(1);
      const ids = proposals(h.responses)
        .at(-1)
        ?.groups.flatMap((g) => g.noteIds);
      expect(ids).not.toContain(note(3));
      expect(ids).toEqual(expect.arrayContaining([note(2), note(4)]));
    }));

  it("準備の状態はメンバーにだけ送る", () =>
    setup("auto-group-state-members", async (h) => {
      preview(h);
      await h.settle();
      expect(states(h.peerMessages)).toContain("ready");
      expect(states(h.outsiderMessages)).toEqual([]);
    }));
});

describe("AI でグループ分けを受け付けるステップ", () => {
  const message = {
    type: "group:auto:apply" as const,
    operationId: OP,
    expectedPhaseRevision: 0,
  };
  it("1-3 とフリーボードだけで受け付け、ほかのステップでは断る", () => {
    expect(
      getBoardMutationForbiddenMessage(
        { kind: "step", phase: 1, step: 3 },
        message,
      ),
    ).toBeNull();
    expect(
      getBoardMutationForbiddenMessage({ kind: "free" }, message),
    ).toBeNull();
    for (const phase of [
      { kind: "step", phase: 1, step: 4 },
      { kind: "step", phase: 3, step: 2 },
    ] as const)
      expect(getBoardMutationForbiddenMessage(phase, message)).not.toBeNull();
  });
});

// フリーボードに移す。付箋はフリーボードの付箋（3）にし、タイマーは止めておく。
function toFreeBoard(h: Harness) {
  savePhase(h.ctx.sql, { kind: "free" });
  h.ctx.sql.exec("UPDATE notes SET phase=3");
  saveTimerState(h.ctx.sql, { status: "idle" });
}

const positions = (sql: SqlStorage) =>
  listSharedNotes(sql, 3).map(({ id, x, y }) => ({ id, x, y }));

describe("フリーボードの AI でグループ分け", () => {
  it("入っただけでは AI を呼ばず、押すとグループに入っていない付箋だけを送って案を返す", () =>
    setup(
      "auto-group-free-preview",
      async (h) => {
        toFreeBoard(h);
        // 5・6 は手で作ったグループ。案にも AI にも入れない。
        saveGroups(h.ctx.storage, [
          { id: OP2, name: "手のグループ", noteIds: [note(5), note(6)] },
        ]);
        h.service.prepare(h.ctx);
        await h.settle();
        expect(h.generate).not.toHaveBeenCalled();
        const before = positions(h.ctx.sql);
        preview(h);
        await h.settle();
        expect(h.generate).toHaveBeenCalledTimes(1);
        expect(
          h.generate.mock.calls[0][0].notes.map((n) => n.text).sort(),
        ).toEqual([...CONTENTS].sort());
        const proposal = proposals(h.responses).at(-1);
        expect(proposal?.reason).toBeUndefined();
        expect(
          proposal?.groups.map((g) => [g.name, [...g.noteIds].sort()]).sort(),
        ).toEqual([
          ["お金", [note(2), note(4)]],
          ["通学の移動", [note(1), note(3)]],
        ]);
        expect(positions(h.ctx.sql)).toEqual(before);
      },
      {
        contents: [...CONTENTS, "自転車が壊れる", "財布を忘れる"],
      },
    ));

  it("「これにする」で案のグループを作って並べ、手で作ったグループは崩さない。元に戻すで押す前に戻る", () =>
    setup(
      "auto-group-free-apply",
      async (h) => {
        toFreeBoard(h);
        saveGroups(h.ctx.storage, [
          { id: OP2, name: "手のグループ", noteIds: [note(5), note(6)] },
        ]);
        const before = positions(h.ctx.sql);
        const manual = (sql: SqlStorage) =>
          positions(sql).filter((n) => [note(5), note(6)].includes(n.id));
        preview(h);
        await h.settle();
        apply(h);
        const result = h.responses.at(-1);
        if (result?.type !== "note:move:result" || !result.receipt)
          throw new Error("receipt がありません");
        const groups = listGroups(h.ctx.sql);
        expect(groups.find((g) => g.id === OP2)).toMatchObject({
          name: "手のグループ",
          noteIds: [note(5), note(6)],
        });
        expect(
          groups
            .filter((g) => g.id !== OP2)
            .map((g) => [g.name, [...g.noteIds].sort()])
            .sort(),
        ).toEqual([
          ["お金", [note(2), note(4)]],
          ["通学の移動", [note(1), note(3)]],
        ]);
        expect(manual(h.ctx.sql)).toEqual(
          before.filter((n) => [note(5), note(6)].includes(n.id)),
        );
        // 手でグループにして寄せるときと同じく、格子にきっちりそろえず少しずらして並べる。
        const rowTops = positions(h.ctx.sql)
          .filter((n) => [note(1), note(2), note(3), note(4)].includes(n.id))
          .map((n) => n.y);
        expect(new Set(rowTops).size).toBeGreaterThan(1);
        // 案のグループの付箋は、手で作ったグループの付箋と重ならない所に並ぶ。
        const moved = positions(h.ctx.sql).filter(
          (n) => ![note(5), note(6)].includes(n.id),
        );
        for (const a of moved)
          for (const b of manual(h.ctx.sql))
            expect(
              Math.abs(a.x - b.x) >= 200 || Math.abs(a.y - b.y) >= 120,
            ).toBe(true);
        moveHandlers["note:move:inverse"](h.ctx, {
          type: "note:move:inverse",
          operationId: UNDO,
          sourceOperationId: OP,
          expectedTargets: result.receipt.affected,
          expectedGroupRevision: result.receipt.groupRevisionAfter,
        });
        expect(h.responses.at(-1)).toMatchObject({
          operationId: UNDO,
          status: "accepted",
        });
        expect(positions(h.ctx.sql)).toEqual(before);
        expect(listGroups(h.ctx.sql).map((g) => g.id)).toEqual([OP2]);
      },
      {
        contents: [...CONTENTS, "自転車が壊れる", "財布を忘れる"],
      },
    ));

  it("グループ分けを切った後に当てはめを元に戻しても、付箋の位置だけが戻り、見えないグループは変えない", () =>
    setup(
      "auto-group-free-undo-off",
      async (h) => {
        toFreeBoard(h);
        const before = positions(h.ctx.sql);
        preview(h);
        await h.settle();
        apply(h);
        const result = h.responses.at(-1);
        if (result?.type !== "note:move:result" || !result.receipt)
          throw new Error("receipt がありません");
        const applied = listGroups(h.ctx.sql);
        h.ctx.sql.exec(
          "INSERT INTO board_features(id, pen, hold, branch, grouping) VALUES(1, 1, 1, 1, 0) ON CONFLICT(id) DO UPDATE SET grouping = 0",
        );
        moveHandlers["note:move:inverse"](h.ctx, {
          type: "note:move:inverse",
          operationId: UNDO,
          sourceOperationId: OP,
          expectedTargets: result.receipt.affected,
          expectedGroupRevision: result.receipt.groupRevisionAfter,
        });
        expect(h.responses.at(-1)).toMatchObject({
          operationId: UNDO,
          status: "accepted",
        });
        expect(positions(h.ctx.sql)).toEqual(before);
        expect(listGroups(h.ctx.sql)).toEqual(applied);
      },
      { contents: CONTENTS },
    ));

  it("グループを確定した後は AI のグループ分けを受けず、当てはめを元に戻しても付箋の位置だけが戻る", () =>
    setup(
      "auto-group-free-undo-locked",
      async (h) => {
        toFreeBoard(h);
        const before = positions(h.ctx.sql);
        preview(h);
        await h.settle();
        apply(h);
        const result = h.responses.at(-1);
        if (result?.type !== "note:move:result" || !result.receipt)
          throw new Error("receipt がありません");
        const applied = listGroups(h.ctx.sql);
        h.ctx.sql.exec(
          "INSERT INTO board_features(id, pen, hold, branch, grouping, grouping_editable) VALUES(1, 1, 1, 1, 1, 0) ON CONFLICT(id) DO UPDATE SET grouping_editable = 0",
        );
        moveHandlers["note:move:inverse"](h.ctx, {
          type: "note:move:inverse",
          operationId: UNDO,
          sourceOperationId: OP,
          expectedTargets: result.receipt.affected,
          expectedGroupRevision: result.receipt.groupRevisionAfter,
        });
        expect(h.responses.at(-1)).toMatchObject({
          operationId: UNDO,
          status: "accepted",
        });
        expect(positions(h.ctx.sql)).toEqual(before);
        expect(listGroups(h.ctx.sql)).toEqual(applied);
        const calls = h.generate.mock.calls.length;
        preview(h, OP2, h.ctx, "broad");
        await h.settle();
        expect(h.generate).toHaveBeenCalledTimes(calls);
      },
      { contents: CONTENTS },
    ));

  it("分け方ごとに案を保存し、同じ付箋の集合・同じ分け方では AI を呼び直さない", () =>
    setup("auto-group-free-styles", async (h) => {
      toFreeBoard(h);
      preview(h);
      await h.settle();
      preview(h, OP2, h.ctx, "broad");
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(2);
      expect(h.generate.mock.calls[1][0].style).toBe("broad");
      expect(proposals(h.responses).at(-1)?.style).toBe("broad");
      // 似た内容に戻しても、大まかにを開き直しても、AI は呼ばない。
      preview(h, UNDO, h.ctx, "similar");
      preview(h, PREVIEW, h.ctx, "broad");
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(2);
      apply(h, OP, "broad");
      expect(h.responses.at(-1)).toMatchObject({ status: "accepted" });
      expect(h.generate).toHaveBeenCalledTimes(2);
    }));

  it("フリーボードの付箋だけを対象にし、ほかのフェーズの付箋や自分だけの付箋は送らない", () =>
    setup("auto-group-free-targets", async (h) => {
      toFreeBoard(h);
      h.ctx.sql.exec("UPDATE notes SET phase=1 WHERE id=?1", note(4));
      addNote(h.ctx.sql, 7, "定期が高い");
      h.ctx.sql.exec(
        "UPDATE notes SET phase=3, visibility='private' WHERE id=?1",
        note(7),
      );
      addNote(h.ctx.sql, 8, "朝の電車が遅れる");
      h.ctx.sql.exec("UPDATE notes SET phase=3 WHERE id=?1", note(8));
      preview(h);
      await h.settle();
      expect(
        h.generate.mock.calls[0][0].notes.map((n) => n.text).sort(),
      ).toEqual(
        ["バスが来ない", "昼食が高い", "朝の電車が遅れる", "電車が混む"].sort(),
      );
    }));

  it("上限は分け方ごとに数え、ほかの分け方を使い切っても既定の分け方は使える", () =>
    setup("auto-group-free-limit-per-style", async (h) => {
      toFreeBoard(h);
      for (let i = 0; i < AUTO_GROUPING_ATTEMPT_LIMIT + 2; i++) {
        addNote(h.ctx.sql, 10 + i, `電車 ${i}`);
        h.ctx.sql.exec("UPDATE notes SET phase=3 WHERE id=?1", note(10 + i));
        preview(h, PREVIEW, h.ctx, "fine");
        await h.settle();
      }
      expect(h.generate).toHaveBeenCalledTimes(AUTO_GROUPING_ATTEMPT_LIMIT);
      preview(h, OP2);
      await h.settle();
      expect(h.generate).toHaveBeenCalledTimes(AUTO_GROUPING_ATTEMPT_LIMIT + 1);
      expect(proposals(h.responses).at(-1)?.reason).toBeUndefined();
    }));

  it.each([
    [
      "メンバーでない人",
      (h: Harness) => {
        h.ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      },
    ],
    [
      "古い版からの要求",
      (h: Harness) => {
        savePhase(h.ctx.sql, { kind: "free" });
      },
    ],
  ])(
    "%sには、フリーボードでも案を返さず AI を呼ばず、当てはめない",
    (_label, change) =>
      setup(`auto-group-free-deny-${_label}`, async (h) => {
        toFreeBoard(h);
        const revision = getPhaseRevision(h.ctx.sql);
        change(h);
        h.service.preview(h.ctx, {
          type: "group:auto:preview",
          operationId: PREVIEW,
          expectedPhaseRevision: revision,
        });
        await h.settle();
        expect(h.generate).not.toHaveBeenCalled();
        expect(proposals(h.responses).at(-1)?.reason).toBe("not-now");
        h.service.apply(h.ctx, {
          type: "group:auto:apply",
          operationId: OP,
          expectedPhaseRevision: revision,
        });
        expect(h.responses.at(-1)).toMatchObject({ status: "rejected" });
      }),
  );

  it("フリーボードで計算を待つ間に外されたら、案を返さない", () =>
    setup("auto-group-free-removed", async (h) => {
      toFreeBoard(h);
      preview(h);
      h.ctx.sql.exec("DELETE FROM members WHERE user_id=?1", A);
      await h.settle();
      expect(proposals(h.responses).at(-1)?.reason).toBe("not-now");
    }));
});

// 流れの見本「課題からアイデアまで」の並びは、問いの共有（2-2）と投票の間にグループ化を持つ。
describe("問いのフェーズのグループ化（見本の並びの 2-3）で AI でグループ分け", () => {
  const QUESTIONS = [
    "どうすれば電車の混雑を避けて通学できるか",
    "どうすれば高い昼食代を減らせるか",
    "どうすればバスの遅れを先に知れるか",
    "どうすれば教科書が高い負担を減らせるか",
  ];

  function atQuestionGrouping(sql: SqlStorage) {
    for (const [position, step] of (
      roomRecipeFlowSteps(getRoomRecipe("thorough")) ?? []
    ).entries())
      sql.exec(
        "INSERT INTO flow_steps(position, step_id, phase, kind) VALUES(?, ?, ?, ?)",
        position,
        step.id,
        step.phase,
        step.kind,
      );
    sql.exec("UPDATE notes SET phase = 2");
    // 並びの 2-3（問いのグループ化）。
    savePhase(sql, { kind: "step", phase: 2, step: 3 });
  }

  it("準備要求で 1 回だけ先に計算し、当てはめると問いの付箋を名前つきのグループにまとめる", () =>
    setup(
      "auto-group-question-phase",
      async (h) => {
        atQuestionGrouping(h.ctx.sql);
        h.service.prepare(h.ctx);
        await h.settle();
        expect(h.generate).toHaveBeenCalledTimes(1);
        preview(h);
        expect(proposals(h.responses).at(-1)?.groups.length).toBe(2);
        apply(h);
        // 一度生成した案をそのまま当てはめ、AI を呼び直さない。
        expect(h.generate).toHaveBeenCalledTimes(1);
        expect(clustersOf(h.ctx.sql, 2)).toEqual([
          [note(1), note(3)],
          [note(2), note(4)],
        ]);
        expect(
          listGroups(h.ctx.sql)
            .map((g) => g.name)
            .sort(),
        ).toEqual(["お金", "通学の移動"]);
        expect(
          h.peerMessages.find((m) => m.type === "notes:moved"),
        ).toMatchObject({ operationId: OP });
      },
      { contents: QUESTIONS },
    ));
});

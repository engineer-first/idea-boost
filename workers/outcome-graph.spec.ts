// 成果から PRD を組み立てるグラフを、完了ルームの閲覧者だけが読み書きでき、回答の入ったカードは書き換えず、
// AI に渡す経路をサーバーが組み立てることを確かめる。
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  CARD_ANSWER_MAX,
  CARD_CONTEXT_MAX,
  CARD_INSTRUCTION_MAX,
  GRAPH_BODY_MAX,
  GRAPH_CARDS_MAX,
  GRAPH_CONTEXT_ITEMS_MAX,
  GRAPH_CONTEXT_TEXT_MAX,
  GRAPH_MOCKUP_IMAGE_MAX,
  GRAPH_MOCKUP_LIKED_MAX,
  GRAPH_MOCKUP_SUMMARY_MAX,
  GRAPH_ROOT_ID,
  type GraphCard,
  type GraphResponse,
} from "../contracts/outcome-graph";
import worker from "./api-worker";
import {
  connectRoomAs,
  createRoomAs,
  endTimerForTest,
  joinRoomAs,
  runInRoomDO,
  sessionCookieFor,
  type TestUser,
} from "./test-helpers";

const host = {
  sub: "81111111-1111-4111-8111-111111111111",
  name: "Host",
  email: "host@test.invalid",
};
const guest = {
  sub: "82222222-2222-4222-8222-222222222222",
  name: "Guest",
  email: "guest@test.invalid",
};
const outsider = {
  sub: "83333333-3333-4333-8333-333333333333",
  name: "Other",
  email: "other@test.invalid",
};

async function request(
  roomId: string,
  user: TestUser | null = host,
  body?: unknown,
) {
  return worker.fetch(
    new Request(`https://api.test/api/completed-rooms/${roomId}/graph`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(user ? { Cookie: await sessionCookieFor(user) } : {}),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}
async function create(
  roomId: string,
  input: {
    kind?: "prompt" | "note";
    parents?: string[];
    instruction: string;
  },
  user: TestUser = host,
): Promise<GraphCard> {
  const response = await request(roomId, user, {
    action: "create",
    kind: input.kind ?? "prompt",
    parents: input.parents ?? [GRAPH_ROOT_ID],
    instruction: input.instruction,
    x: 0,
    y: 0,
  });
  expect(response.status).toBe(200);
  const graph = (await response.json()) as GraphResponse;
  const card = graph.cards.at(-1);
  if (!card) throw new Error("カードが置かれていない");
  return card;
}
function answer(
  roomId: string,
  cardId: string,
  body: string,
  user: TestUser = host,
) {
  return runInRoomDO(roomId, (instance) =>
    instance.answerGraphCard(user.sub, cardId, body, "test-model"),
  );
}
async function complete() {
  const room = await createRoomAs(host);
  await joinRoomAs(guest, room.inviteCode);
  await runInRoomDO(room.roomId, async (instance, state) => {
    await instance.setPhase({ kind: "step", phase: 3, step: 5 }, host.sub);
    for (const phase of [1, 2, 3])
      state.storage.sql.exec(
        "INSERT INTO decisions(phase,note_id,note_content,decided_by,decided_at) VALUES(?,?,?,?,?)",
        phase,
        crypto.randomUUID(),
        `決定${phase}`,
        host.sub,
        new Date().toISOString(),
      );
  });
  await endTimerForTest(room.roomId);
  const socket = await connectRoomAs(host, room.roomId);
  await socket.next();
  socket.ws.send(JSON.stringify({ type: "outcome:publish" }));
  expect(await socket.next()).toMatchObject({ type: "outcome:published" });
  return { ...room, socket };
}

describe("成果から PRD を組み立てるグラフ", () => {
  it("未認証は401、閲覧者でない人と完了前は同じ404にする", async () => {
    const room = await createRoomAs(host);
    expect((await request(room.roomId)).status).toBe(404);
    expect((await request(room.roomId, null)).status).toBe(401);
    const done = await complete();
    expect((await request(done.roomId, outsider)).status).toBe(404);
    expect(
      (
        await request(done.roomId, outsider, {
          action: "create",
          kind: "note",
          parents: [GRAPH_ROOT_ID],
          instruction: "入れない",
          x: 0,
          y: 0,
        })
      ).status,
    ).toBe(404);
    done.socket.ws.close();
  });

  it("参加者が置いたカードを全員が読め、置いた人だけに自分のカードと示す", async () => {
    const room = await complete();
    const empty = (await (await request(room.roomId)).json()) as GraphResponse;
    expect(empty.cards).toEqual([]);
    expect(empty.source).toEqual({
      issue: "決定1",
      question: "決定2",
      idea: "決定3",
    });
    const card = await create(room.roomId, {
      instruction: "誰の、どんな困りごとかを 3 行で",
    });
    expect(card).toMatchObject({
      kind: "prompt",
      parents: [GRAPH_ROOT_ID],
      answer: null,
      mine: true,
    });
    const seen = (await (
      await request(room.roomId, guest)
    ).json()) as GraphResponse;
    expect(seen.cards).toEqual([{ ...card, mine: false }]);
    expect(JSON.stringify(seen)).not.toContain(host.sub);
    room.socket.ws.close();
  });

  it("回答のまだ無い指示・知らないカード・同じ親の重複にはつなげない", async () => {
    const room = await complete();
    const waiting = await create(room.roomId, {
      instruction: "まだ答えがない",
    });
    for (const parents of [
      [waiting.id],
      [crypto.randomUUID()],
      [GRAPH_ROOT_ID, GRAPH_ROOT_ID],
    ]) {
      const response = await request(room.roomId, host, {
        action: "create",
        kind: "prompt",
        parents,
        instruction: "子",
        x: 0,
        y: 0,
      });
      expect(response.status).toBe(400);
    }
    room.socket.ws.close();
  });

  it("回答は一度だけ入り、入った後は書き換えない。文脈のカードには回答を入れない", async () => {
    const room = await complete();
    const card = await create(room.roomId, { instruction: "MVP を 1 画面に" });
    const note = await create(room.roomId, {
      kind: "note",
      instruction: "1・2 年生が中心",
    });
    // 答えられるのは、カードを置いた人がつないだ AI だけ。ほかの閲覧者は先回りして固定できない。
    expect(await answer(room.roomId, card.id, "横取り", guest)).toMatchObject({
      kind: "forbidden",
    });
    const first = await answer(room.roomId, card.id, "募集一覧だけ");
    expect(first).toMatchObject({
      kind: "answered",
      card: {
        id: card.id,
        answer: { body: "募集一覧だけ", model: "test-model", mine: true },
      },
    });
    const second = await answer(room.roomId, card.id, "書き換え");
    expect(second).toMatchObject({ kind: "already" });
    expect(await answer(room.roomId, note.id, "回答")).toMatchObject({
      kind: "invalid",
    });
    const graph = (await (
      await request(room.roomId, guest)
    ).json()) as GraphResponse;
    expect(graph.cards.find((item) => item.id === card.id)?.answer).toEqual(
      expect.objectContaining({ body: "募集一覧だけ", mine: false }),
    );
    expect(
      await runInRoomDO(room.roomId, (instance) =>
        instance.answerGraphCard(outsider.sub, card.id, "外", null),
      ),
    ).toBeNull();
    room.socket.ws.close();
  });

  describe("AI の回答を人が直す", () => {
    it("閲覧者は誰でも AI の回答を直せ、AI の回答は消さずに残し、AI に渡す経路は直した文にする", async () => {
      const room = await complete();
      const card = await create(room.roomId, { instruction: "画面を 3 つ" });
      await answer(room.roomId, card.id, "一覧・詳細・チャット");
      const edited = await request(room.roomId, guest, {
        action: "edit",
        cardId: card.id,
        body: "一覧・詳細・予約",
      });
      expect(edited.status).toBe(200);
      const graph = (await edited.json()) as GraphResponse;
      expect(graph.cards.find((item) => item.id === card.id)?.answer).toEqual(
        expect.objectContaining({
          body: "一覧・詳細・チャット",
          edited: "一覧・詳細・予約",
        }),
      );
      const next = await create(room.roomId, {
        parents: [card.id],
        instruction: "続き",
      });
      const context = await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(host.sub, next.id),
      );
      expect(context?.path.at(-1)).toMatchObject({
        id: card.id,
        answer: "一覧・詳細・予約",
      });
      // もう一度直すと、直した文だけを差し替える。
      await request(room.roomId, host, {
        action: "edit",
        cardId: card.id,
        body: "一覧と予約",
      });
      const again = (await (
        await request(room.roomId, guest)
      ).json()) as GraphResponse;
      expect(again.cards.find((item) => item.id === card.id)?.answer).toEqual(
        expect.objectContaining({
          body: "一覧・詳細・チャット",
          edited: "一覧と予約",
        }),
      );
      room.socket.ws.close();
    });

    it("開いた後にほかの人が直していたら 409 で断り、先の人の文を返す。見てから保存し直せば差し替わる", async () => {
      const room = await complete();
      const card = await create(room.roomId, { instruction: "画面を 3 つ" });
      await answer(room.roomId, card.id, "AI の回答");
      const edit = (
        user: TestUser,
        body: string,
        seenEditedAt?: number | null,
      ) =>
        request(room.roomId, user, {
          action: "edit",
          cardId: card.id,
          body,
          ...(seenEditedAt === undefined ? {} : { seenEditedAt }),
        });
      const answerOf = (graph: GraphResponse) =>
        graph.cards.find((item) => item.id === card.id)?.answer;
      expect((await edit(guest, "先の人の文", null)).status).toBe(200);
      const late = await edit(host, "後の人の文", null);
      expect(late.status).toBe(409);
      const { latest } = (await late.json()) as { latest: GraphResponse };
      expect(answerOf(latest)).toMatchObject({
        edited: "先の人の文",
        editedAt: expect.any(Number),
      });
      // 同じ文を送り直したときは、もう保存されているので断らない。
      expect((await edit(host, "先の人の文", null)).status).toBe(200);
      const seen = answerOf(latest)?.editedAt;
      const saved = await edit(host, "合わせた文", seen);
      expect(saved.status).toBe(200);
      expect(answerOf((await saved.json()) as GraphResponse)?.edited).toBe(
        "合わせた文",
      );
      // 公開の前から開いている画面は、見ていた版を送らない。今までどおり受ける。
      expect((await edit(guest, "前の画面の文")).status).toBe(200);
      room.socket.ws.close();
    });

    it("直した文に半分だけの文字が混じっても、同じ文の送り直しを、ほかの人の直しと取り違えない", async () => {
      const room = await complete();
      const card = await create(room.roomId, { instruction: "画面を 3 つ" });
      await answer(room.roomId, card.id, "AI の回答");
      const edit = () =>
        request(room.roomId, host, {
          action: "edit",
          cardId: card.id,
          body: "予約の画面\ud83d",
          seenEditedAt: null,
        });
      expect((await edit()).status).toBe(200);
      const again = await edit();
      expect(again.status).toBe(200);
      const graph = (await again.json()) as GraphResponse;
      expect(
        graph.cards.find((item) => item.id === card.id)?.answer?.edited,
      ).toBe("予約の画面\ufffd");
      room.socket.ws.close();
    });

    it("画面が書かせる長さ（2 万字）まで直せる", async () => {
      const room = await complete();
      const card = await create(room.roomId, { instruction: "長い回答" });
      await answer(room.roomId, card.id, "AI の回答");
      const body = "あ\n".repeat(CARD_ANSWER_MAX / 2).trim();
      const saved = await request(room.roomId, host, {
        action: "edit",
        cardId: card.id,
        body,
      });
      expect(saved.status).toBe(200);
      room.socket.ws.close();
    });

    it("回答の無いカード・文脈のカード・知らないカードは直せず、閲覧者でない人と長すぎる文と空の文は拒む", async () => {
      const room = await complete();
      const card = await create(room.roomId, { instruction: "まだ答えが無い" });
      const note = await create(room.roomId, {
        kind: "note",
        instruction: "文脈",
      });
      const edit = (cardId: string, body = "直す", user: TestUser = host) =>
        request(room.roomId, user, { action: "edit", cardId, body });
      expect((await edit(card.id)).status).toBe(400);
      expect((await edit(note.id)).status).toBe(400);
      expect((await edit(crypto.randomUUID())).status).toBe(404);
      await answer(room.roomId, card.id, "答え");
      expect((await edit(card.id, "直す", outsider)).status).toBe(404);
      expect((await edit(card.id, "")).status).toBe(400);
      expect(
        (await edit(card.id, "あ".repeat(CARD_ANSWER_MAX + 1))).status,
      ).toBe(400);
      const graph = (await (
        await request(room.roomId)
      ).json()) as GraphResponse;
      expect(
        graph.cards.find((item) => item.id === card.id)?.answer?.edited,
      ).toBeUndefined();
      room.socket.ws.close();
    });
  });

  it("閲覧者でない人は、実在するカードでも動かせず、経路も読めず、答えられない", async () => {
    const room = await complete();
    const card = await create(room.roomId, { instruction: "実在するカード" });
    const moved = await request(room.roomId, outsider, {
      action: "move",
      cardId: card.id,
      x: 999,
      y: 999,
    });
    expect(moved.status).toBe(404);
    expect(
      await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(outsider.sub, card.id),
      ),
    ).toBeNull();
    expect(await answer(room.roomId, card.id, "外から", outsider)).toBeNull();
    expect(
      await runInRoomDO(room.roomId, (instance) =>
        instance.listWaitingGraphCards(outsider.sub),
      ),
    ).toBeNull();
    const graph = (await (await request(room.roomId)).json()) as GraphResponse;
    expect(graph.cards[0]).toMatchObject({ x: 0, y: 0, answer: null });
    room.socket.ws.close();
  });

  it("成果の期限が過ぎたら、表を消す前でも読み書き・経路・回答をすべて止める", async () => {
    const room = await complete();
    const card = await create(room.roomId, { instruction: "期限の前に置いた" });
    await runInRoomDO(room.roomId, (_instance, state) => {
      state.storage.sql.exec(
        "UPDATE completed_room SET expires_at=? WHERE id=1",
        Date.now() - 1,
      );
    });
    expect((await request(room.roomId)).status).toBe(404);
    expect(
      (
        await request(room.roomId, host, {
          action: "move",
          cardId: card.id,
          x: 1,
          y: 1,
        })
      ).status,
    ).toBe(404);
    expect(
      await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(host.sub, card.id),
      ),
    ).toBeNull();
    expect(await answer(room.roomId, card.id, "期限の後")).toBeNull();
    room.socket.ws.close();
  });

  it("位置は誰でも動かせ、指示と回答は変わらない", async () => {
    const room = await complete();
    const card = await create(room.roomId, { instruction: "動かす" });
    const moved = await request(room.roomId, guest, {
      action: "move",
      cardId: card.id,
      x: 320,
      y: -40,
    });
    expect(moved.status).toBe(200);
    const graph = (await moved.json()) as GraphResponse;
    expect(graph.cards[0]).toMatchObject({
      x: 320,
      y: -40,
      instruction: "動かす",
    });
    const missing = await request(room.roomId, guest, {
      action: "move",
      cardId: crypto.randomUUID(),
      x: 0,
      y: 0,
    });
    expect(missing.status).toBe(404);
    room.socket.ws.close();
  });

  it("AI に渡す経路は根から順に並び、合流で共有する祖先は 1 回だけ入れる", async () => {
    const room = await complete();
    const pain = await create(room.roomId, { instruction: "困りごと" });
    await answer(room.roomId, pain.id, "相手探しが面倒");
    const one = await create(room.roomId, {
      parents: [pain.id],
      instruction: "1 画面",
    });
    await answer(room.roomId, one.id, "一覧だけ");
    const three = await create(room.roomId, {
      parents: [pain.id],
      instruction: "3 画面",
    });
    await answer(room.roomId, three.id, "一覧・詳細・チャット");
    const note = await create(room.roomId, {
      kind: "note",
      instruction: "モックの良かった点：ワンタップ",
    });
    const merge = await create(room.roomId, {
      parents: [one.id, three.id, note.id],
      instruction: "比べて骨子に",
    });
    const context = await runInRoomDO(room.roomId, (instance) =>
      instance.getGraphCardContext(guest.sub, merge.id),
    );
    expect(context).toEqual({
      outcome: { issue: "決定1", question: "決定2", idea: "決定3" },
      path: [
        {
          id: pain.id,
          kind: "prompt",
          instruction: "困りごと",
          answer: "相手探しが面倒",
        },
        {
          id: one.id,
          kind: "prompt",
          instruction: "1 画面",
          answer: "一覧だけ",
        },
        {
          id: three.id,
          kind: "prompt",
          instruction: "3 画面",
          answer: "一覧・詳細・チャット",
        },
        {
          id: note.id,
          kind: "note",
          instruction: "モックの良かった点：ワンタップ",
          answer: null,
        },
      ],
      omitted: 0,
      card: {
        id: merge.id,
        instruction: "比べて骨子に",
        answer: null,
        merged: true,
      },
    });
    // 選んだカードの経路に無いカードは入れない。
    const other = await create(room.roomId, { instruction: "別の枝" });
    const otherContext = await runInRoomDO(room.roomId, (instance) =>
      instance.getGraphCardContext(host.sub, other.id),
    );
    expect(otherContext?.path).toEqual([]);
    expect(
      await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(outsider.sub, merge.id),
      ),
    ).toBeNull();
    room.socket.ws.close();
  });

  it("経路が長すぎるときは、選んだカードから遠い古い祖先から外して、外した数を伝える", async () => {
    const room = await complete();
    let parent: string = GRAPH_ROOT_ID;
    const long = "あ".repeat(CARD_INSTRUCTION_MAX);
    const count = Math.ceil(CARD_CONTEXT_MAX / CARD_INSTRUCTION_MAX) + 2;
    for (let index = 0; index < count; index += 1) {
      const card = await create(room.roomId, {
        kind: "note",
        parents: [parent],
        instruction: long,
      });
      parent = card.id;
    }
    const last = await create(room.roomId, {
      parents: [parent],
      instruction: "まとめて",
    });
    const context = await runInRoomDO(room.roomId, (instance) =>
      instance.getGraphCardContext(host.sub, last.id),
    );
    expect(context?.omitted).toBeGreaterThan(0);
    expect((context?.path.length ?? 0) + (context?.omitted ?? 0)).toBe(count);
    const size = (context?.path ?? []).reduce(
      (sum, step) => sum + step.instruction.length + (step.answer?.length ?? 0),
      0,
    );
    expect(size).toBeLessThanOrEqual(CARD_CONTEXT_MAX);
    // 外すのは古い祖先。選んだカードの親は残す。
    expect(context?.path.at(-1)?.id).toBe(parent);
    room.socket.ws.close();
  });

  it("カードは上限まで置け、上限を超えたら置かず、置いたカードは消さない", async () => {
    const room = await complete();
    await runInRoomDO(room.roomId, (_instance, state) => {
      for (let index = 0; index < GRAPH_CARDS_MAX; index += 1)
        state.storage.sql.exec(
          "INSERT INTO outcome_graph_cards(id,seq,kind,parents_json,instruction,requested_by,x,y,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
          crypto.randomUUID(),
          index + 1,
          "note",
          JSON.stringify([GRAPH_ROOT_ID]),
          `文脈${index}`,
          host.sub,
          0,
          0,
          Date.now(),
        );
    });
    const response = await request(room.roomId, host, {
      action: "create",
      kind: "note",
      parents: [GRAPH_ROOT_ID],
      instruction: "上限を超える",
      x: 0,
      y: 0,
    });
    expect(response.status).toBe(409);
    const graph = (await (await request(room.roomId)).json()) as GraphResponse;
    expect(graph.cards).toHaveLength(GRAPH_CARDS_MAX);
    room.socket.ws.close();
  });

  it("長すぎる指示・空の指示・回答の偽装・範囲の外の位置は400で拒む", async () => {
    const room = await complete();
    for (const body of [
      {
        action: "create",
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "あ".repeat(CARD_INSTRUCTION_MAX + 1),
        x: 0,
        y: 0,
      },
      {
        action: "create",
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "   ",
        x: 0,
        y: 0,
      },
      {
        action: "create",
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "回答つき",
        answer: "偽の回答",
        x: 0,
        y: 0,
      },
      {
        action: "create",
        kind: "note",
        parents: [GRAPH_ROOT_ID],
        instruction: "遠く",
        x: 1e9,
        y: 0,
      },
    ])
      expect((await request(room.roomId, host, body)).status).toBe(400);
    const graph = (await (await request(room.roomId)).json()) as GraphResponse;
    expect(graph.cards).toEqual([]);
    room.socket.ws.close();
  });

  describe("盤面で選んだ物を添えて頼む", () => {
    it("添えた物は置いた人の AI にだけ経路と一緒に渡し、PRD は今の下書きを入れる", async () => {
      const room = await complete();
      await runInRoomDO(room.roomId, (instance) =>
        instance.updateOutcomePrd(
          host.sub,
          { section: "problem", revision: 0, body: "相手を探す手間" },
          "person",
        ),
      );
      const parent = await create(room.roomId, { instruction: "困りごと" });
      await answer(room.roomId, parent.id, "相手探しが面倒");
      const response = await request(room.roomId, host, {
        action: "create",
        kind: "prompt",
        parents: [parent.id],
        instruction: "まとめて画面の流れに",
        context: [
          { kind: "note", text: "夜でも使いたい" },
          { kind: "prd", text: "" },
          { kind: "nextSteps", text: "12/20 に、3 人に見せる" },
        ],
        x: 0,
        y: 0,
      });
      expect(response.status).toBe(200);
      const graph = (await response.json()) as GraphResponse;
      const card = graph.cards.at(-1);
      if (!card) throw new Error("カードが置かれていない");
      // 盤面に出すカードには、添えた物の中身を載せない。
      expect(JSON.stringify(card)).not.toContain("夜でも使いたい");
      const mine = await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(host.sub, card.id),
      );
      expect(mine?.path.map((step) => step.id)).toEqual([parent.id]);
      expect(mine?.card.context).toEqual([
        { kind: "note", text: "夜でも使いたい" },
        { kind: "prd", text: "## problem\n相手を探す手間" },
        { kind: "nextSteps", text: "12/20 に、3 人に見せる" },
      ]);
      // ほかの閲覧者の AI には、添えた物を渡さない。
      const others = await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(guest.sub, card.id),
      );
      expect(others?.card.context).toBeUndefined();
      // 添えずに置いたカードは、これまでどおり context を持たない。
      const plain = await create(room.roomId, { instruction: "添えない" });
      const plainContext = await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(host.sub, plain.id),
      );
      expect(plainContext?.card.context).toBeUndefined();
      room.socket.ws.close();
    });

    it("添える物が多すぎる・長すぎる・知らない種類は 400 で拒み、カードを置かない", async () => {
      const room = await complete();
      const base = {
        action: "create",
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "まとめて",
        x: 0,
        y: 0,
      };
      for (const context of [
        Array.from({ length: GRAPH_CONTEXT_ITEMS_MAX + 1 }, () => ({
          kind: "note",
          text: "付箋",
        })),
        [{ kind: "note", text: "あ".repeat(GRAPH_CONTEXT_TEXT_MAX + 1) }],
        [
          { kind: "note", text: "あ".repeat(GRAPH_CONTEXT_TEXT_MAX / 2) },
          { kind: "note", text: "い".repeat(GRAPH_CONTEXT_TEXT_MAX / 2 + 1) },
        ],
        [{ kind: "secret", text: "知らない種類" }],
        [{ kind: "note", text: "余分", author: "誰か" }],
        // PRD は読むときに全文へ差し替えるので、1 枚のカードに 1 つまで。
        [
          { kind: "prd", text: "" },
          { kind: "prd", text: "" },
        ],
      ])
        expect(
          (await request(room.roomId, host, { ...base, context })).status,
        ).toBe(400);
      // 上限ちょうどまでは受ける。
      expect(
        (
          await request(room.roomId, host, {
            ...base,
            context: [
              { kind: "note", text: "あ".repeat(GRAPH_CONTEXT_TEXT_MAX) },
            ],
          })
        ).status,
      ).toBe(200);
      const graph = (await (
        await request(room.roomId)
      ).json()) as GraphResponse;
      expect(graph.cards).toHaveLength(1);
      room.socket.ws.close();
    });
  });

  // 盤面の画面などを選んで頼んだカードは、つなぐ線をその物から出す（メンバーの指摘、12/15）。
  describe("選んだ物から線を出す", () => {
    it("選んだ盤面の物の鍵を anchors として持ち、全員に返す。中身は返さない", async () => {
      const room = await complete();
      const anchors = [
        "image:6b7c0f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
        "note:7c8d1e2f-3a4b-4c5d-8e6f-1a2b3c4d5e6f",
        "decision:3",
        "prd",
        "outcome:map",
      ];
      const response = await request(room.roomId, host, {
        action: "create",
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "これもっとシンプルにしたい",
        context: [{ kind: "image", text: "画面 1" }],
        anchors,
        x: 0,
        y: 0,
      });
      expect(response.status).toBe(200);
      const placed = ((await response.json()) as GraphResponse).cards.at(-1);
      expect(placed?.anchors).toEqual(anchors);
      // ほかの閲覧者にも、どこから線を出すかは返す（添えた物の中身は返さない）。
      const seen = (await (
        await request(room.roomId, guest)
      ).json()) as GraphResponse;
      expect(seen.cards.at(-1)?.anchors).toEqual(anchors);
      expect(JSON.stringify(seen)).not.toContain("画面 1");
      // 選ばずに置いたカードは anchors を持たない。
      const plain = await create(room.roomId, { instruction: "選ばない" });
      expect(plain.anchors).toBeUndefined();
      room.socket.ws.close();
    });

    it("知らない形・多すぎる・重複した鍵は 400 で拒み、カードを置かない", async () => {
      const room = await complete();
      const base = {
        action: "create",
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "まとめて",
        x: 0,
        y: 0,
      };
      for (const anchors of [
        ["graph:6b7c0f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f"],
        ["image:"],
        ["decision:4"],
        ["note:<script>"],
        ["prd", "prd"],
        Array.from(
          { length: GRAPH_CONTEXT_ITEMS_MAX + 1 },
          (_, index) =>
            `note:00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        ),
        "prd",
      ])
        expect(
          (await request(room.roomId, host, { ...base, anchors })).status,
        ).toBe(400);
      const graph = (await (
        await request(room.roomId)
      ).json()) as GraphResponse;
      expect(graph.cards).toHaveLength(0);
      room.socket.ws.close();
    });
  });

  describe("モックアップの画面", () => {
    // 1x1 の PNG。
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
    function mockup(
      roomId: string,
      input: { title?: string; summary?: string; image?: string | null } = {},
      user: TestUser = host,
    ) {
      return request(roomId, user, {
        action: "mockup",
        title: input.title ?? "ホーム",
        summary: input.summary ?? "見出し: 今日の募集／ボタン: 参加する",
        image:
          input.image === undefined
            ? `data:image/png;base64,${png}`
            : input.image,
        x: 10,
        y: 20,
      });
    }
    async function imageAs(
      roomId: string,
      cardId: string,
      user: TestUser | null,
    ) {
      return worker.fetch(
        new Request(
          `https://api.test/api/completed-rooms/${roomId}/graph/mockups/${cardId}/image`,
          { headers: user ? { Cookie: await sessionCookieFor(user) } : {} },
        ),
        env,
      );
    }

    it("画面を入れると、根につながる文脈のカードになり、画像は閲覧者だけが別に読める", async () => {
      const room = await complete();
      const response = await mockup(room.roomId, {}, guest);
      expect(response.status).toBe(200);
      const card = ((await response.json()) as GraphResponse).cards.at(-1);
      expect(card).toMatchObject({
        kind: "mockup",
        parents: [GRAPH_ROOT_ID],
        instruction: "ホーム",
        answer: null,
        x: 10,
        y: 20,
        mine: true,
        mockup: {
          summary: "見出し: 今日の募集／ボタン: 参加する",
          image: true,
          liked: "",
        },
      });
      const id = card?.id ?? "";
      const picture = await imageAs(room.roomId, id, host);
      expect(picture.status).toBe(200);
      expect(picture.headers.get("Content-Type")).toBe("image/png");
      expect(picture.headers.get("Cache-Control")).toContain("private");
      expect(new Uint8Array(await picture.arrayBuffer())).toEqual(
        Uint8Array.from(atob(png), (char) => char.charCodeAt(0)),
      );
      expect((await imageAs(room.roomId, id, outsider)).status).toBe(404);
      expect((await imageAs(room.roomId, id, null)).status).toBe(401);
      room.socket.ws.close();
    });

    it("画像の無い画面（コードを貼った）も置け、画像は 404 にする", async () => {
      const room = await complete();
      const response = await mockup(room.roomId, { image: null });
      const card = ((await response.json()) as GraphResponse).cards.at(-1);
      expect(card?.mockup).toEqual({
        summary: "見出し: 今日の募集／ボタン: 参加する",
        image: false,
        liked: "",
      });
      expect((await imageAs(room.roomId, card?.id ?? "", host)).status).toBe(
        404,
      );
      room.socket.ws.close();
    });

    it("良かったところは閲覧者の誰でも書き換えられ、AI に渡す経路に要約と一緒に入る", async () => {
      const room = await complete();
      const placed = (
        (await (await mockup(room.roomId)).json()) as GraphResponse
      ).cards[0] as GraphCard;
      const liked = await request(room.roomId, guest, {
        action: "liked",
        cardId: placed.id,
        liked: "募集が一目で分かる",
      });
      expect(liked.status).toBe(200);
      expect(
        ((await liked.json()) as GraphResponse).cards[0]?.mockup?.liked,
      ).toBe("募集が一目で分かる");
      const prompt = await create(room.roomId, {
        parents: [placed.id],
        instruction: "この画面から MVP を",
      });
      const context = await runInRoomDO(room.roomId, (instance) =>
        instance.getGraphCardContext(host.sub, prompt.id),
      );
      expect(context?.path).toEqual([
        {
          id: placed.id,
          kind: "mockup",
          instruction:
            "画面案（モックアップ）の画面「ホーム」\n画面の要約: 見出し: 今日の募集／ボタン: 参加する\n良かったところ: 募集が一目で分かる",
          answer: null,
        },
      ]);
      expect(
        (
          await request(room.roomId, outsider, {
            action: "liked",
            cardId: placed.id,
            liked: "外から",
          })
        ).status,
      ).toBe(404);
      room.socket.ws.close();
    });

    it("指示や文脈のカードには良かったところを書けず、知らないカードは 404 にする", async () => {
      const room = await complete();
      const note = await create(room.roomId, {
        kind: "note",
        instruction: "文脈",
      });
      expect(
        (
          await request(room.roomId, host, {
            action: "liked",
            cardId: note.id,
            liked: "書けない",
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await request(room.roomId, host, {
            action: "liked",
            cardId: crypto.randomUUID(),
            liked: "無い",
          })
        ).status,
      ).toBe(404);
      room.socket.ws.close();
    });

    it("画像でないデータ・大きすぎる画像・長すぎる要約と良かったところは 400 で拒み、画面のほかは大きな本文を受けない", async () => {
      const room = await complete();
      for (const input of [
        { image: "data:text/html;base64,PHNjcmlwdD4=" },
        { image: "https://example.com/a.png" },
        {
          image: `data:image/jpeg;base64,${"A".repeat(GRAPH_MOCKUP_IMAGE_MAX)}`,
        },
        { summary: "あ".repeat(GRAPH_MOCKUP_SUMMARY_MAX + 1) },
        { title: "" },
      ])
        expect((await mockup(room.roomId, input)).status).toBe(400);
      const placed = (
        (await (await mockup(room.roomId)).json()) as GraphResponse
      ).cards[0] as GraphCard;
      expect(
        (
          await request(room.roomId, host, {
            action: "liked",
            cardId: placed.id,
            liked: "あ".repeat(GRAPH_MOCKUP_LIKED_MAX + 1),
          })
        ).status,
      ).toBe(400);
      // 画面のほかの操作は、これまでどおり小さな本文しか受けない。
      const padded = await worker.fetch(
        new Request(
          `https://api.test/api/completed-rooms/${room.roomId}/graph`,
          {
            method: "POST",
            headers: {
              Cookie: await sessionCookieFor(host),
              "Content-Type": "application/json",
            },
            body: `${JSON.stringify({
              action: "create",
              kind: "note",
              parents: [GRAPH_ROOT_ID],
              instruction: "あ",
              x: 0,
              y: 0,
            })}${" ".repeat(GRAPH_BODY_MAX)}`,
          },
        ),
        env,
      );
      expect(padded.status).toBe(400);
      expect(await padded.json()).toEqual({ error: "入力が長すぎます。" });
      room.socket.ws.close();
    });
  });
});

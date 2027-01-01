import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GRAPH_ROOT_ID, type GraphResponse } from "@/contracts/outcome-graph";
import {
  emptyGraphResponseFixture,
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import { useOutcomeGraph } from "./use-outcome-graph";

afterEach(() => {
  vi.unstubAllGlobals();
});

function positionOf(graph: GraphResponse | null, id: string) {
  const card = graph?.cards.find((item) => item.id === id);
  return card ? { x: card.x, y: card.y } : null;
}

it("動かした位置はすぐ出し、保存できなければ知らせて、保存されている位置に戻す", async () => {
  const graph = graphResponseFixture();
  let saveFails = true;
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST")
      return saveFails
        ? Response.json({ error: "x" }, { status: 500 })
        : Response.json(graph);
    return Response.json(graph);
  });
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  act(() => result.current.move(ids.pain, 900, 900));
  expect(positionOf(result.current.graph, ids.pain)).toEqual({
    x: 900,
    y: 900,
  });
  await waitFor(() => expect(result.current.error).toBe("move"));
  await waitFor(() =>
    expect(positionOf(result.current.graph, ids.pain)).toEqual({
      x: 360,
      y: 0,
    }),
  );
  saveFails = false;
  act(() => result.current.move(ids.pain, 10.4, 20.6));
  expect(result.current.error).toBeNull();
  await waitFor(() =>
    expect(
      fetch.mock.calls.filter(([, init]) => init?.method === "POST").at(-1),
    ).toBeDefined(),
  );
  const body = JSON.parse(
    fetch.mock.calls.filter(([, init]) => init?.method === "POST").at(-1)?.[1]
      ?.body as string,
  );
  expect(body).toEqual({ action: "move", cardId: ids.pain, x: 10, y: 21 });
});

it("書き込みの前に始めた読み直しが後から届いても、書いた結果を古い結果で上書きしない", async () => {
  const empty = emptyGraphResponseFixture();
  const placed = graphResponseFixture();
  let releaseStaleRead: (() => void) | undefined;
  let reads = 0;
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") return Response.json(placed);
    reads += 1;
    if (reads === 1) return Response.json(empty);
    // 2 回目の読み直しは、書き込みが終わった後に古い結果を返す。
    await new Promise<void>((resolve) => {
      releaseStaleRead = resolve;
    });
    return Response.json(empty);
  });
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  act(() => result.current.reload());
  await waitFor(() => expect(releaseStaleRead).toBeDefined());
  let id: string | null = null;
  await act(async () => {
    id = await result.current.place("prompt", [GRAPH_ROOT_ID], "置く");
  });
  // 返るのは、置いた順でいちばん後ろの自分のカード。
  expect(id).toBe(placed.cards.findLast((card) => card.mine)?.id);
  await act(async () => {
    releaseStaleRead?.();
  });
  expect(result.current.graph?.cards).toHaveLength(placed.cards.length);
});

it("書き込みの間に始めた読み直しが返事の後に届いても、返事の中身を古い結果に戻さない", async () => {
  const empty = emptyGraphResponseFixture();
  const placed = graphResponseFixture();
  let answer: (() => void) | undefined;
  let releaseStaleRead: (() => void) | undefined;
  let reads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return Response.json(placed);
      }
      reads += 1;
      if (reads > 1)
        await new Promise<void>((resolve) => {
          releaseStaleRead = resolve;
        });
      return Response.json(empty);
    }),
  );
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph?.cards).toEqual([]));
  let saving: Promise<unknown> = Promise.resolve();
  act(() => {
    saving = result.current.edit(ids.mvpThree, "直した文", null);
  });
  act(() => result.current.reload());
  await act(async () => {
    answer?.();
    await saving;
  });
  await act(async () => {
    releaseStaleRead?.();
  });
  expect(result.current.graph?.cards).toHaveLength(placed.cards.length);
});

it("置けなければ、置けなかったことを知らせて ID を返さない", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? Response.json({ error: "上限" }, { status: 409 })
        : Response.json(emptyGraphResponseFixture()),
    ),
  );
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  let id: string | null = "unset";
  await act(async () => {
    id = await result.current.place("note", [GRAPH_ROOT_ID], "文脈");
  });
  expect(id).toBeNull();
  expect(result.current.error).toBe("place");
});

it("選んだ物を添えて置くときは、添えた物を送り、添えないときは送らない", async () => {
  const placed = graphResponseFixture();
  const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? Response.json(placed)
      : Response.json(emptyGraphResponseFixture()),
  );
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  await act(async () => {
    await result.current.place("prompt", [GRAPH_ROOT_ID], "まとめて", [
      { kind: "note", text: "夜も使う" },
    ]);
  });
  await act(async () => {
    await result.current.place("prompt", [GRAPH_ROOT_ID], "添えない", []);
  });
  const bodies = fetch.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(init?.body as string));
  expect(bodies[0]).toMatchObject({
    instruction: "まとめて",
    context: [{ kind: "note", text: "夜も使う" }],
  });
  expect(bodies[1]).not.toHaveProperty("context");
});

it("選んだ物から線を出すために、選んだ物の鍵を添えて送る", async () => {
  const placed = graphResponseFixture();
  const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? Response.json(placed)
      : Response.json(emptyGraphResponseFixture()),
  );
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  await act(async () => {
    await result.current.place(
      "prompt",
      [GRAPH_ROOT_ID],
      "直して",
      [{ kind: "image", text: "画面" }],
      ["image:img-1"],
    );
  });
  await act(async () => {
    await result.current.place("prompt", [GRAPH_ROOT_ID], "なし", [], []);
  });
  const bodies = fetch.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(init?.body as string));
  expect(bodies[0]).toMatchObject({ anchors: ["image:img-1"] });
  expect(bodies[1]).not.toHaveProperty("anchors");
});

it("AI の回答を人が直すと、直した文を送り、直せたかを返す", async () => {
  const latest = graphResponseFixture();
  latest.cards = latest.cards.filter((card) => card.id === ids.mvpThree);
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const body =
      init?.method === "POST" ? JSON.parse(init.body as string).body : null;
    if (body === "失敗") return Response.json({ error: "x" }, { status: 400 });
    if (body === "ぶつかる")
      return Response.json({ error: "x", latest }, { status: 409 });
    return Response.json(graphResponseFixture());
  });
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  const edit = (body: string) =>
    act(() => result.current.edit(ids.mvpThree, body, 5));
  expect(await edit("直した文")).toBe("saved");
  expect(await edit("失敗")).toBe("failed");
  // ほかの人が先に直していたら、断りに付いてきた今のグラフを出す。
  expect(await edit("ぶつかる")).toBe("conflict");
  expect(result.current.graph?.cards).toHaveLength(1);
  const bodies = fetch.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([, init]) => JSON.parse(init?.body as string));
  expect(bodies[0]).toEqual({
    action: "edit",
    cardId: ids.mvpThree,
    body: "直した文",
    seenEditedAt: 5,
  });
});

it("ほかの人が同時に置いたカードではなく、自分が置いたカードの ID を返す", async () => {
  const placed = graphResponseFixture();
  const [first] = placed.cards;
  if (!first) throw new Error("カードがありません");
  const theirs = { ...first, id: "00000000-0000-4000-8000-0000000000a1" };
  const own = { ...first, id: "00000000-0000-4000-8000-0000000000a2" };
  const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(
      init?.method === "POST"
        ? {
            ...placed,
            // サーバーは置いた順に返す。相手のカードが先に入っている。
            cards: [
              { ...theirs, mine: false },
              { ...own, mine: true },
            ],
          }
        : emptyGraphResponseFixture(),
    ),
  );
  vi.stubGlobal("fetch", fetch);
  const { result } = renderHook(() => useOutcomeGraph("room"));
  await waitFor(() => expect(result.current.graph).not.toBeNull());
  let id: string | null = null;
  await act(async () => {
    id = await result.current.place("prompt", [GRAPH_ROOT_ID], "頼む");
  });
  expect(id).toBe(own.id);
});

// 続きのキャンバスに出す、元の成果の AI と PRD のカード（ADR 0059）。
// 中身は元の成果のグラフの API で読み書きし、盤面での位置だけを続きのルームへ送る。
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import type { GraphResponse } from "@/contracts/outcome-graph";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
  mockupGraphResponseFixture,
} from "@/contracts/outcome-graph.fixture";
import {
  graphBoardLayout,
  graphBoardPosition,
  graphPositionMap,
  placeGraphChildOnBoard,
} from "../logic/continuation-graph-layout";
import {
  type ContinuationGraphOptions,
  useContinuationGraph,
} from "./use-continuation-graph";

function ContinuationGraph(props: ContinuationGraphOptions) {
  const graph = useContinuationGraph(props);
  return (
    <>
      {graph.layer}
      {graph.actions?.node}
      <output data-testid="graph-areas">
        {`mockup:${graph.areas.mockup.length} ai:${graph.areas.ai.length}`}
      </output>
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const origin = "11111111-1111-4111-8111-111111111111";
const continuation: RoomContinuation = {
  originRoomId: origin,
  cards: [
    { phase: 1, content: "課題", x: -260, y: 0 },
    { phase: 2, content: "問い", x: -260, y: 190 },
    { phase: 3, content: "アイデア", x: -260, y: 380 },
  ],
};
const newId = "a1000000-0000-4000-8000-000000000009";

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as RequestInit).body as string);
}

function setup(overrides: { signedIn?: boolean; graph?: GraphResponse } = {}) {
  const graph = overrides.graph ?? graphResponseFixture();
  const placed: GraphResponse = {
    ...graph,
    cards: [
      ...graph.cards,
      {
        id: newId,
        kind: "prompt",
        parents: [ids.mvpThree],
        instruction: "画面の数を減らすと？",
        answer: null,
        x: 1080,
        y: 120,
        createdAt: 2,
        mine: true,
      },
    ],
  };
  const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(init?.method === "POST" ? placed : graph),
  );
  vi.stubGlobal("fetch", fetch);
  const onMove = vi.fn();
  const positions = [{ cardId: ids.mvpThree, x: 800, y: 1400 }];
  render(
    <ContinuationGraph
      originRoomId={origin}
      continuation={continuation}
      positions={positions}
      signedIn={overrides.signedIn ?? true}
      getZoom={() => 1}
      onMove={onMove}
    />,
  );
  return { fetch, onMove, positions, graph };
}

it("元の成果のカードを盤面に出し、元の成果の API だけで読む", async () => {
  const { fetch } = setup();
  const list = await screen.findByRole("list", { name: "AI と PRD のカード" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  expect(fetch.mock.calls[0]?.[0]).toBe(`/api/completed-rooms/${origin}/graph`);
  expect(screen.getByTestId("graph-areas")).toHaveTextContent("mockup:0 ai:5");
});

it("右下の地図では、成果に足した画面のカードを AI のカードと別の区画にする", async () => {
  setup({ graph: mockupGraphResponseFixture() });
  await screen.findByRole("list", { name: "AI と PRD のカード" });
  expect(screen.getByTestId("graph-areas")).toHaveTextContent("mockup:2 ai:0");
});

it("選んだカードの先に頼むと、元の成果のグラフに置き、盤面では親の右に置いた位置を続きのルームへ送る", async () => {
  const { fetch, onMove, positions, graph } = setup();
  // 選ぶまでは書く欄を出さない。
  expect(screen.queryByRole("textbox", { name: "AI への指示" })).toBeNull();
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
    target: { value: "画面の数を減らすと？" },
  });
  fireEvent.click(screen.getByRole("button", { name: "置く" }));
  await vi.waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
  const post = fetch.mock.calls.find((call) => call[1]?.method === "POST");
  if (!post) throw new Error("置いていません");
  expect(post[0]).toBe(`/api/completed-rooms/${origin}/graph`);
  expect(bodyOf(post)).toMatchObject({
    action: "create",
    kind: "prompt",
    parents: [ids.mvpThree],
    instruction: "画面の数を減らすと？",
  });
  const layout = graphBoardLayout(continuation);
  if (!layout) throw new Error("札がありません");
  const map = graphPositionMap(positions);
  const expected = placeGraphChildOnBoard(
    [{ x: 800, y: 1400 }],
    graph.cards.map((card) => graphBoardPosition(card, map, layout)),
    layout,
  );
  expect(onMove).toHaveBeenCalledWith(newId, expected.x, expected.y);
  // 置いたカードを選び、自分の Claude で実行できる。
  expect(
    await screen.findByRole("link", { name: /自分の Claude で実行/ }),
  ).toHaveAttribute("href", expect.stringContaining(encodeURIComponent(newId)));
});

it("Escape で選ぶのをやめ、書く欄を閉じる", async () => {
  setup();
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
  );
  expect(screen.getByRole("textbox", { name: "AI への指示" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("textbox", { name: "AI への指示" })).toBeNull();
});

it("盤面で動かすと、元の成果の位置は変えずに続きのルームへ送る", async () => {
  const { fetch, onMove } = setup();
  const card = await screen.findByRole("button", { name: /1 画面に絞ると/ });
  fireEvent.pointerDown(card, { pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(card, { pointerId: 1, clientX: 50, clientY: 0 });
  fireEvent.pointerUp(card, { pointerId: 1, clientX: 50, clientY: 0 });
  expect(onMove).toHaveBeenCalledWith(
    ids.mvpOne,
    expect.any(Number),
    expect.any(Number),
  );
  expect(fetch.mock.calls.some((call) => call[1]?.method === "POST")).toBe(
    false,
  );
});

it("元の成果を読めないときは、盤面に何も出さない", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  render(
    <ContinuationGraph
      originRoomId={origin}
      continuation={continuation}
      positions={[]}
      signedIn
      getZoom={() => 1}
      onMove={vi.fn()}
    />,
  );
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByRole("list", { name: "AI と PRD のカード" })).toBeNull();
});

it("ゲストが自分の回答待ちの指示を選んでも、自分の Claude で実行する入口は出さない", async () => {
  setup({ signedIn: false });
  fireEvent.click(await screen.findByRole("button", { name: /2 案を比べて/ }));
  expect(
    screen.queryByRole("link", { name: /自分の Claude で実行/ }),
  ).toBeNull();
  expect(screen.queryByRole("textbox", { name: "AI への指示" })).toBeNull();
});

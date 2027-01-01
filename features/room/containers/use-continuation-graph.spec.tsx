// 続きのキャンバスに出す、元の成果の AI と PRD のカード（ADR 0059）。
// 中身は元の成果のグラフの API で読み書きし、盤面での位置だけを続きのルームへ送る。
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import type { GraphResponse } from "@/contracts/outcome-graph";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
  mockupGraphResponseFixture,
} from "@/contracts/outcome-graph.fixture";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  graphBoardLayout,
  graphBoardPosition,
  graphPositionMap,
  placeGraphChildOnBoard,
} from "../logic/continuation-graph-layout";
import { GRAPH_STEP_X } from "../logic/outcome-graph-layout";
import {
  type ContinuationGraphOptions,
  useContinuationGraph,
} from "./use-continuation-graph";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

function ContinuationGraph(props: ContinuationGraphOptions) {
  const graph = useContinuationGraph(props);
  return (
    <>
      {graph.layer}
      {graph.actions?.node}
      <output data-testid="ask-placed">
        {graph.actions?.placed.map((box) => box.pick).join(",")}
      </output>
      <button
        type="button"
        onClick={() => graph.askFromRoot({ x: 3000, y: 0 })}
      >
        空いた区画から頼む
      </button>
      <output data-testid="graph-areas">
        {`mockup:${graph.areas.mockup.length} ai:${graph.areas.ai.length}`}
      </output>
    </>
  );
}

const aiConnect = vi.hoisted(() => ({
  value: null as { open: (entry: string) => void } | null,
}));
vi.mock("@/features/ai-connect", () => ({
  useAiConnect: () => aiConnect.value,
}));

afterEach(() => {
  aiConnect.value = null;
  vi.unstubAllGlobals();
  vi.mocked(captureAnalyticsEvent).mockClear();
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

function setup(
  overrides: {
    signedIn?: boolean;
    graph?: GraphResponse;
    others?: ContinuationGraphOptions["others"];
    onGraphPick?: ContinuationGraphOptions["onGraphPick"];
    ai?: ContinuationGraphOptions["ai"];
    touch?: ContinuationGraphOptions["touch"];
    positions?: { cardId: string; x: number; y: number }[];
  } = {},
) {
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
  const positions = overrides.positions ?? [
    { cardId: ids.mvpThree, x: 800, y: 1400 },
  ];
  render(
    <ContinuationGraph
      originRoomId={origin}
      continuation={continuation}
      positions={positions}
      signedIn={overrides.signedIn ?? true}
      getZoom={() => 1}
      onMove={onMove}
      others={overrides.others}
      onGraphPick={overrides.onGraphPick}
      ai={overrides.ai}
      touch={overrides.touch}
    />,
  );
  return { fetch, onMove, positions, graph };
}

it("元の成果のカードを盤面に出し、元の成果の API だけで読む", async () => {
  const { fetch } = setup();
  const list = await screen.findByRole("list", { name: "AI と企画書のカード" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  expect(fetch.mock.calls[0]?.[0]).toBe(`/api/completed-rooms/${origin}/graph`);
  expect(screen.getByTestId("graph-areas")).toHaveTextContent("mockup:0 ai:5");
});

it("右下の地図では、成果に足した画面のカードを AI のカードと別の区画にする", async () => {
  setup({ graph: mockupGraphResponseFixture() });
  await screen.findByRole("list", { name: "AI と企画書のカード" });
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
  fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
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

it.each([
  ["変換中", { isComposing: true }],
  ["変換を取り消した直後（Safari）", { keyCode: 229 }],
])(
  "日本語の%sの Escape では、書く欄を閉じず書きかけを残す",
  async (_, init) => {
    setup();
    fireEvent.click(
      await screen.findByRole("button", { name: /3 画面で作ると/ }),
    );
    const field = screen.getByRole("textbox", { name: "AI への指示" });
    fireEvent.change(field, { target: { value: "書きかけ" } });
    fireEvent.keyDown(field, { key: "Escape", ...init });
    expect(screen.getByRole("textbox", { name: "AI への指示" })).toHaveValue(
      "書きかけ",
    );
  },
);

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
  expect(
    screen.queryByRole("list", { name: "AI と企画書のカード" }),
  ).toBeNull();
});

it("ゲストが自分の回答待ちの指示を選んでも、自分の Claude で実行する入口は出さない", async () => {
  setup({ signedIn: false });
  fireEvent.click(await screen.findByRole("button", { name: /2 案を比べて/ }));
  expect(
    screen.queryByRole("link", { name: /自分の Claude で実行/ }),
  ).toBeNull();
  expect(screen.queryByRole("textbox", { name: "AI への指示" })).toBeNull();
});

it("ゲストには、頼む前と自分の回答待ちのカードで Google ログインの入口を出し、同じ窓を開く", async () => {
  const open = vi.fn();
  aiConnect.value = { open };
  setup({ signedIn: false });
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Google でログイン" }));
  expect(open).toHaveBeenLastCalledWith("free-board");
  fireEvent.click(screen.getByRole("button", { name: /2 案を比べて/ }));
  fireEvent.click(
    screen.getByRole("button", { name: "Google でログインして実行" }),
  );
  await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
});

it("ログインした人には、頼む欄にログインの入口を出さない", async () => {
  aiConnect.value = { open: vi.fn() };
  setup();
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
  );
  expect(
    screen.queryByRole("button", { name: "Google でログイン" }),
  ).toBeNull();
});

it("カードを選び直しても、書きかけの文を残す", async () => {
  setup();
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
  );
  fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
    target: { value: "画面の数を" },
  });
  fireEvent.click(screen.getByRole("button", { name: /1 画面に絞ると/ }));
  expect(screen.getByRole("textbox", { name: "AI への指示" })).toHaveValue(
    "画面の数を",
  );
});

function othersOf(
  overrides: Partial<NonNullable<ContinuationGraphOptions["others"]>> = {},
): NonNullable<ContinuationGraphOptions["others"]> {
  return {
    chips: [
      { key: "note:n1", label: "夜も使いたい" },
      { key: "prd", label: "企画書" },
    ],
    boxes: [
      { x: 2000, y: 100, width: 200, height: 160 },
      { x: 2300, y: 0, width: 400, height: 500 },
    ],
    context: () => [
      { kind: "note", text: "夜も使いたい" },
      { kind: "prd", text: "" },
    ],
    anchors: ["note:n1", "prd"],
    anchorBox: () => null,
    obstacles: [],
    remove: vi.fn(),
    clear: vi.fn(),
    focusKey: 0,
    ...overrides,
  };
}

it("付箋や PRD だけを選んでも頼む欄を出して札を並べ、根から頼んで添えた物を送り、選んだ物の右に置く", async () => {
  const others = othersOf();
  const { fetch, onMove } = setup({ others });
  await screen.findByRole("list", { name: "AI と企画書のカード" });
  const chips = screen.getByRole("list", { name: "AI に渡すもの" });
  expect(within(chips).getAllByRole("listitem")).toHaveLength(2);
  fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
    target: { value: "まとめて画面の流れに" },
  });
  fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
  await vi.waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
  const post = fetch.mock.calls.find((call) => call[1]?.method === "POST");
  if (!post) throw new Error("置いていません");
  expect(bodyOf(post)).toMatchObject({
    action: "create",
    kind: "prompt",
    parents: ["outcome"],
    instruction: "まとめて画面の流れに",
    context: [
      { kind: "note", text: "夜も使いたい" },
      { kind: "prd", text: "" },
    ],
    // 線を根でなく、選んだ物から出すための鍵。
    anchors: ["note:n1", "prd"],
  });
  // 選んだ物の右端（2700）の右に置く。
  expect(onMove).toHaveBeenCalledWith(newId, 2780, 0);
  // 選んだままにし、置いたカードを自分の Claude で実行する入口を出す。
  expect(others.clear).not.toHaveBeenCalled();
  expect(screen.getByRole("list", { name: "AI に渡すもの" })).toBeVisible();
  expect(
    await screen.findByRole("link", { name: /自分の Claude で実行/ }),
  ).toHaveAttribute("href", expect.stringContaining(encodeURIComponent(newId)));
});

it.each([
  ["AI に頼む", "AI に頼む"],
  ["メモ", "メモで置く"],
])(
  "ほかの物を選んだまま%sで置いたカードを、見える所まで寄せる相手として渡す",
  async (_, button) => {
    setup({ others: othersOf() });
    fireEvent.change(
      await screen.findByRole("textbox", { name: "AI への指示" }),
      { target: { value: "まとめて画面の流れに" } },
    );
    expect(screen.getByTestId("ask-placed")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: button }));
    await vi.waitFor(() =>
      expect(screen.getByTestId("ask-placed")).toHaveTextContent(
        `graph:${newId}`,
      ),
    );
  },
);

it("カードとほかの物を一緒に選ぶと、カードを親にしてほかの物を添え、札の × で 1 つずつ外す", async () => {
  const others = othersOf();
  const { fetch, onMove } = setup({ others });
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
    { detail: 1, shiftKey: true },
  );
  const chips = screen.getByRole("list", { name: "AI に渡すもの" });
  expect(within(chips).getAllByRole("listitem")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "企画書 を外す" }));
  expect(others.remove).toHaveBeenCalledWith("prd");
  fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
    target: { value: "比べて" },
  });
  fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
  await vi.waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
  const post = fetch.mock.calls.find((call) => call[1]?.method === "POST");
  if (!post) throw new Error("置いていません");
  expect(bodyOf(post)).toMatchObject({
    parents: [ids.mvpThree],
    context: [
      { kind: "note", text: "夜も使いたい" },
      { kind: "prd", text: "" },
    ],
  });
  // カードの札も × で外せる。
  fireEvent.click(screen.getByRole("button", { name: /^#\d+ を外す$/ }));
  expect(
    screen.getByRole("button", { name: /3 画面で作ると/ }),
  ).toHaveAttribute("aria-pressed", "false");
});

it("カードを Shift なしで押すとほかの物の選びを外すよう知らせ、キーボードで押すと入力欄へ移る", async () => {
  const onGraphPick = vi.fn();
  setup({ onGraphPick });
  const card = await screen.findByRole("button", { name: /3 画面で作ると/ });
  fireEvent.click(card, { detail: 1 });
  expect(onGraphPick).toHaveBeenLastCalledWith(false);
  fireEvent.click(card, { detail: 1, shiftKey: true });
  expect(onGraphPick).toHaveBeenLastCalledWith(true);
  fireEvent.click(
    await screen.findByRole("button", { name: /1 画面に絞ると/ }),
    {
      detail: 0,
    },
  );
  expect(screen.getByRole("textbox", { name: "AI への指示" })).toHaveFocus();
});

it("ほかの物を選んでいる間に Escape を押すと、まとめて選ぶのをやめる", async () => {
  const others = othersOf();
  setup({ others });
  await screen.findByRole("list", { name: "AI と企画書のカード" });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(others.clear).toHaveBeenCalled();
});

it("元の成果に AI のカードがまだ無くても、付箋や PRD を選べば頼む欄を出す", async () => {
  const empty = graphResponseFixture();
  setup({ others: othersOf(), graph: { ...empty, cards: [] } });
  expect(
    await screen.findByRole("list", { name: "AI に渡すもの" }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "AI に頼む" })).toBeVisible();
});

it("選んでいるカードをキーボードで押し直しても、ほかの物の選びは外さない", async () => {
  const onGraphPick = vi.fn();
  setup({ others: othersOf(), onGraphPick });
  const card = await screen.findByRole("button", { name: /3 画面で作ると/ });
  fireEvent.click(card, { detail: 1, shiftKey: true });
  onGraphPick.mockClear();
  fireEvent.click(card, { detail: 0 });
  expect(onGraphPick).not.toHaveBeenCalled();
  expect(screen.getByRole("textbox", { name: "AI への指示" })).toHaveFocus();
});

it("一度キーボードで選んだ後も、マウスで選び直したときは入力欄へ移らない", async () => {
  setup();
  fireEvent.click(
    await screen.findByRole("button", { name: /1 画面に絞ると/ }),
    { detail: 0 },
  );
  const field = screen.getByRole("textbox", { name: "AI への指示" });
  expect(field).toHaveFocus();
  field.blur();
  fireEvent.click(screen.getByRole("button", { name: /3 画面で作ると/ }), {
    detail: 1,
  });
  expect(
    screen.getByRole("textbox", { name: "AI への指示" }),
  ).not.toHaveFocus();
});

it("空いた AI の区画から頼むと、決めた内容の先に頼み、その区画に置く", async () => {
  const { fetch, onMove } = setup({ others: othersOf({ chips: [] }) });
  await screen.findByRole("list", { name: "AI と企画書のカード" });
  fireEvent.click(screen.getByRole("button", { name: "空いた区画から頼む" }));
  const chips = screen.getByRole("list", { name: "AI に渡すもの" });
  expect(within(chips).getByText("決めた内容")).toBeVisible();
  const field = screen.getByRole("textbox", { name: "AI への指示" });
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "最初の画面を考えて" } });
  fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
  await vi.waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
  const post = fetch.mock.calls.find((call) => call[1]?.method === "POST");
  if (!post) throw new Error("置いていません");
  expect(bodyOf(post)).toMatchObject({ parents: ["outcome"] });
  expect(bodyOf(post)).not.toHaveProperty("context");
  expect(onMove).toHaveBeenCalledWith(newId, 3000, 0);
});

describe("頼む欄の計測（渡した文は送らない）", () => {
  it("カードの先に置いたら from: card と選んだ数の帯を送り、実行を押したら board_ask_run を送る", async () => {
    setup();
    fireEvent.click(
      await screen.findByRole("button", { name: /3 画面で作ると/ }),
    );
    fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
      target: { value: "画面の数を減らすと？" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_ask_placed", {
      from: "card",
      count: "1",
      kind: "prompt",
    });
    fireEvent.click(
      await screen.findByRole("link", { name: /自分の Claude で実行/ }),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_ask_run", {
      from: "card",
    });
    expect(
      JSON.stringify(vi.mocked(captureAnalyticsEvent).mock.calls),
    ).not.toContain("画面の数を減らすと");
  });

  it("ほかの物と一緒に置いたら from: picks と数の帯を送り、置いた後の実行は from: placed にする", async () => {
    const others = othersOf();
    setup({ others });
    fireEvent.click(
      await screen.findByRole("button", { name: /3 画面で作ると/ }),
      { detail: 1, shiftKey: true },
    );
    fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
      target: { value: "比べて" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_ask_placed", {
      from: "picks",
      count: "2-4",
      kind: "prompt",
    });
    fireEvent.click(
      await screen.findByRole("link", { name: /自分の Claude で実行/ }),
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_ask_run", {
      from: "placed",
    });
  });

  it("空いた区画から決めた内容の先に置いたら from: root を送る", async () => {
    const { onMove } = setup({ others: othersOf({ chips: [] }) });
    await screen.findByRole("list", { name: "AI と企画書のカード" });
    fireEvent.click(screen.getByRole("button", { name: "空いた区画から頼む" }));
    fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
      target: { value: "最初の画面を考えて" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
    await vi.waitFor(() => expect(onMove).toHaveBeenCalledTimes(1));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("board_ask_placed", {
      from: "root",
      kind: "prompt",
    });
  });
});

it("選ぶと「AI に頼む」吹き出しを出し、合流のボタンは置かない。キーボードでも Shift で選び足せる", async () => {
  setup();
  const first = await screen.findByRole("button", { name: /3 画面で作ると/ });
  fireEvent.click(first);
  const bubble = screen.getByRole("region", { name: "AI に頼む" });
  expect(bubble).toHaveTextContent("1 枚");
  expect(screen.queryByRole("button", { name: /合流/ })).toBeNull();
  // Shift + Enter で、ほかのカードも選びに足す。
  const second = screen.getByRole("button", { name: /2 案を比べて/ });
  fireEvent.keyDown(second, { key: "Enter", shiftKey: true });
  expect(first).toHaveAttribute("aria-pressed", "true");
  expect(second).toHaveAttribute("aria-pressed", "true");
});

it("回答の入ったカードは、全文を読む画面で人が直せ、直した文を元の成果へ送る", async () => {
  const { fetch } = setup();
  fireEvent.click(
    await screen.findByRole("button", { name: /3 画面で作ると/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "全文を読む" }));
  fireEvent.click(await screen.findByRole("button", { name: "直す" }));
  fireEvent.change(screen.getByRole("textbox", { name: "回答を直す" }), {
    target: { value: "一覧・予約・チャット" },
  });
  fireEvent.click(screen.getByRole("button", { name: "保存" }));
  await vi.waitFor(() =>
    expect(
      fetch.mock.calls
        .filter(([, init]) => init?.method === "POST")
        .map((call) => bodyOf(call)),
    ).toContainEqual({
      action: "edit",
      cardId: ids.mvpThree,
      body: "一覧・予約・チャット",
      seenEditedAt: null,
    }),
  );
});

function aiOf(listening: boolean, pending = false) {
  return {
    listening,
    requests: {
      pendingCard: vi.fn(() =>
        pending
          ? {
              id: newId,
              kind: "card" as const,
              cardId: newId,
              status: "working" as const,
              reply: null,
              createdAt: 1,
            }
          : null,
      ),
      pendingEdits: vi.fn(() => []),
      lastEdit: vi.fn(() => null),
      ask: vi.fn(() => true),
      cancel: vi.fn(),
    },
  };
}
async function askFromIdea(
  listening: boolean,
  obstacles: Rect[] = [],
  box: Rect = { x: 0, y: 0, width: 200, height: 160 },
) {
  const ai = aiOf(listening);
  const result = setup({
    ai,
    others: othersOf({
      chips: [{ key: "decision:3", label: "アイデア" }],
      boxes: [box],
      anchors: ["decision:3"],
      obstacles,
    }),
  });
  fireEvent.change(
    await screen.findByRole("textbox", { name: "AI への指示" }),
    { target: { value: "触る画面にして" } },
  );
  fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
  await vi.waitFor(() => expect(result.onMove).toHaveBeenCalledTimes(1));
  return { ai, ...result };
}
type Rect = { x: number; y: number; width: number; height: number };

it("待ち受けていれば、置いたカードをそのまま自分の AI に頼み、Claude を開く入口は出さない", async () => {
  const { ai } = await askFromIdea(true);
  expect(ai.requests.ask).toHaveBeenCalledWith({ kind: "card", cardId: newId });
  expect(captureAnalyticsEvent).toHaveBeenCalledWith("touch_screen_asked", {
    via: "listening",
  });
  expect(screen.queryByRole("link", { name: /自分の Claude/ })).toBeNull();
});

it("待ち受けていなければ依頼を送らず、今までの Claude の入口を残す。アイデアから頼んだカードは、画面になる背の分だけ空いた所に置く", async () => {
  const { ai, onMove } = await askFromIdea(false, [
    { x: 280, y: 300, width: 280, height: 100 },
  ]);
  expect(ai.requests.ask).not.toHaveBeenCalled();
  // ふつうのカードの背なら 0 に置けるが、画面案の背では下の物に重なる。
  expect(onMove.mock.calls[0]?.[2]).toBeGreaterThanOrEqual(400);
  expect(
    await screen.findByRole("link", { name: /自分の Claude で実行/ }),
  ).toBeVisible();
});

it("直していて背の伸びたカードがあれば、その今の背を空けて置く", async () => {
  const height = vi
    .spyOn(HTMLElement.prototype, "offsetHeight", "get")
    .mockImplementation(function (this: HTMLElement) {
      return this.dataset.boardPick?.startsWith("graph:") ? 900 : 0;
    });
  try {
    // 右どなりの (800, 1400) に、もうカードがある。
    const box = { x: 520, y: 1400, width: 200, height: 160 };
    const { onMove } = await askFromIdea(false, [], box);
    expect(onMove.mock.calls[0]?.[1]).toBe(800);
    expect(onMove.mock.calls[0]?.[2]).toBeGreaterThanOrEqual(1400 + 900);
    cleanup();

    // カードだけを選んで頼むときも同じ。
    const only = setup({
      positions: [
        { cardId: ids.mvpThree, x: 800, y: 1400 },
        { cardId: ids.merge, x: 800 + GRAPH_STEP_X, y: 1400 },
      ],
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /3 画面で作ると/ }),
    );
    fireEvent.change(
      await screen.findByRole("textbox", { name: "AI への指示" }),
      { target: { value: "続けて" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
    await vi.waitFor(() => expect(only.onMove).toHaveBeenCalledTimes(1));
    expect(only.onMove.mock.calls[0]?.[2]).toBeGreaterThanOrEqual(1400 + 900);
  } finally {
    height.mockRestore();
  }
});

it("画面案を企画書に入れ、結果を出す。計測には画面の中の文を渡さない", async () => {
  const { fetch } = setup({
    ai: aiOf(true),
    touch: {
      cardIds: new Set([ids.mvpOne]),
      controlsOf: (cardId) =>
        cardId === ids.mvpOne
          ? {
              pages: touchPagesFixture(),
              sharedPages: touchPagesFixture,
              writing: [],
              refused: [],
              canUndo: false,
              edit: vi.fn(() => true),
              focusText: vi.fn(),
              typeText: vi.fn(),
              blurText: vi.fn(),
              resolveText: vi.fn(),
              undo: vi.fn(),
            }
          : null,
    },
  });
  const add = await screen.findByRole("button", { name: "企画書に入れる" });
  fetch.mockImplementationOnce(async () => Response.json({ result: "added" }));
  fireEvent.click(add);
  expect(await screen.findByText("企画書に入れました")).toBeVisible();
  // 成果を見られない人は、押し直しても入らないことが分かる。
  fetch.mockImplementationOnce(async () => new Response("{}", { status: 404 }));
  fireEvent.click(add);
  expect(
    await screen.findByText("成果を見られる人だけが入れられます"),
  ).toBeVisible();
  const post = fetch.mock.calls.find((call) => call[1]?.method === "POST");
  expect(post?.[0]).toBe(
    `/api/completed-rooms/${origin}/touch-screens/${ids.mvpOne}/prd`,
  );
  expect(bodyOf(post ?? []).text).toMatch(/^### 触れる画面案 #\d+\n1\. /);
  fireEvent.click(screen.getByRole("button", { name: "軽め" }));
  fireEvent.click(screen.getByRole("button", { name: "がっつり" }));
  expect(vi.mocked(captureAnalyticsEvent).mock.calls).toEqual([
    ["touch_screen_to_prd", { result: "added" }],
    ["touch_screen_to_prd", { result: "denied" }],
    ["touch_screen_used", {}],
  ]);
});

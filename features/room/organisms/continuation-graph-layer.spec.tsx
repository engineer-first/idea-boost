import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
  MOCKUP_FIXTURE_IDS,
  mockupGraphResponseFixture,
} from "@/contracts/outcome-graph.fixture";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import {
  graphBoardLayout,
  graphPositionMap,
} from "../logic/continuation-graph-layout";
import { GRAPH_STEP_X } from "../logic/outcome-graph-layout";
import {
  ContinuationGraphLayer,
  type ContinuationGraphLayerProps,
} from "./continuation-graph-layer";

const continuation: RoomContinuation = {
  originRoomId: "11111111-1111-4111-8111-111111111111",
  cards: [
    { phase: 1, content: "課題", x: -260, y: 0 },
    { phase: 2, content: "問い", x: -260, y: 190 },
    { phase: 3, content: "アイデア", x: -260, y: 380 },
  ],
};
function layoutOf(value: RoomContinuation) {
  const layout = graphBoardLayout(value);
  if (!layout) throw new Error("札がありません");
  return layout;
}
const layout = layoutOf(continuation);

function setup(overrides: Partial<ContinuationGraphLayerProps> = {}) {
  const props = {
    graph: graphResponseFixture(),
    layout,
    positions: graphPositionMap([{ cardId: ids.mvpOne, x: 900, y: 1200 }]),
    selected: [],
    path: new Set<string>(),
    getZoom: () => 2,
    onSelect: vi.fn(),
    onMove: vi.fn(),
    ...overrides,
  } satisfies ContinuationGraphLayerProps;
  render(<ContinuationGraphLayer {...props} />);
  const list = screen.getByRole("list", { name: "AI と企画書のカード" });
  return {
    props,
    list,
    card: (name: RegExp) => within(list).getByRole("button", { name }),
  };
}

describe("ContinuationGraphLayer", () => {
  it("線だけを、渡された下の層に描く。カードはそのままの層に残す", () => {
    const edgeHost = document.createElement("div");
    const { list } = setup({ edgeHost });
    expect(edgeHost.querySelectorAll("svg path").length).toBeGreaterThan(0);
    expect(edgeHost.querySelector("button")).toBeNull();
    expect(list.parentElement?.querySelector(":scope > svg")).toBeNull();
  });

  it("元の成果のカードを、動かした所か元の並びの所に置き、名前を出さずに自分のカードだけ「あなた」と示す", () => {
    const { list, card } = setup();
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    // 動かしたカードは覚えた位置に置く。
    expect(card(/#2/).closest("li")).toHaveStyle({
      left: "900px",
      top: "1200px",
    });
    // まだ動かしていないカードは、札の下に元の並びのまま置く。
    expect(card(/#1/).closest("li")).toHaveStyle({
      left: `${layout.origin.x + 360 - GRAPH_STEP_X}px`,
      top: `${layout.origin.y}px`,
    });
    expect(within(card(/#1/)).getByText("あなた")).toBeVisible();
    expect(within(card(/#2/)).queryByText("あなた")).toBeNull();
  });

  it("カードの読み上げ名に、見えている「合流」と「あなた」を表示の順で入れる", () => {
    const { card } = setup();
    expect(card(/#1/)).toHaveAccessibleName(
      "指示 #1 あなた 誰の、どんな困りごとかを 3 行で",
    );
    expect(card(/#5/)).toHaveAccessibleName(
      "指示 #5 3 枚から あなた 2 案を比べて PRD の骨子に 回答待ち",
    );
    expect(card(/#2/)).toHaveAccessibleName(/^指示 #2 MVP/);
  });

  it("押すと選び、Shift を押しながらだと選んだものに足す", () => {
    const { props, card } = setup();
    fireEvent.click(card(/#1/), { detail: 1 });
    fireEvent.click(card(/#3/), { detail: 1, shiftKey: true });
    expect(props.onSelect).toHaveBeenNthCalledWith(1, ids.pain, false, false);
    expect(props.onSelect).toHaveBeenNthCalledWith(
      2,
      ids.mvpThree,
      true,
      false,
    );
  });

  it("キーボードで押したことを知らせ、範囲選択で拾えるようカードに選ぶ物の鍵を付ける", () => {
    const { props, card } = setup();
    fireEvent.click(card(/#1/), { detail: 0 });
    expect(props.onSelect).toHaveBeenCalledWith(ids.pain, false, true);
    expect(card(/#1/)).toHaveAttribute("data-board-pick", `graph:${ids.pain}`);
  });

  it("引きずると、拡大率で割った量だけ動かして送り、選びはしない", () => {
    const { props, card } = setup();
    const target = card(/#2/);
    fireEvent.pointerDown(target, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.click(target);
    expect(props.onMove).toHaveBeenCalledWith(ids.mvpOne, 950, 1220);
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("引きずった後に click が届かなくても、次に押せば選べる", () => {
    const { props, card } = setup();
    const target = card(/#2/);
    fireEvent.pointerDown(target, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 110, clientY: 50 });
    // 指で大きく動かすと、ブラウザによっては click が来ない。
    fireEvent.pointerDown(target, { pointerId: 2, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(target, { pointerId: 2, clientX: 110, clientY: 50 });
    fireEvent.click(target, { detail: 1 });
    expect(props.onSelect).toHaveBeenCalledWith(ids.mvpOne, false, false);
  });

  it("引きずっている間だけ、引きずっていることを知らせる", () => {
    const onDraggingChange = vi.fn();
    const { card } = setup({ onDraggingChange });
    const target = card(/#2/);
    fireEvent.pointerDown(target, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(onDraggingChange).toHaveBeenLastCalledWith(true);
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(onDraggingChange).toHaveBeenLastCalledWith(false);
  });

  it("触れないときは引きずっても動かさない", () => {
    const { props, card } = setup({ disabled: true });
    const target = card(/#2/);
    fireEvent.pointerDown(target, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("選んだ物から頼んだカードへの線は、根でなく選んだ物の右から出し、物が無くなっていれば根から出す", () => {
    const graph = graphResponseFixture();
    const child = graph.cards.find(
      (card) => card.parents.length === 1 && card.parents[0] === "outcome",
    );
    if (!child) throw new Error("根の子がありません");
    const anchored = {
      ...graph,
      cards: graph.cards.map((card) =>
        card.id === child.id
          ? { ...card, anchors: ["image:img-1", "note:gone"] }
          : card,
      ),
    };
    const box = { x: 100, y: 200, width: 300, height: 100 };
    setup({
      graph: anchored,
      anchorBoxOf: (key) => (key === "image:img-1" ? box : null),
    });
    const starts = () =>
      [...document.querySelectorAll("svg path")].map(
        (path) => (path.getAttribute("d") ?? "").split(" C ")[0],
      );
    expect(starts()).toContain("M 400 250");
    const rootStart = `M ${layout.root.x} ${layout.root.y}`;
    const rootSideStart = `M ${layout.rootSide.x} ${layout.rootSide.y}`;
    const fromRoot = starts().filter(
      (start) => start === rootStart || start === rootSideStart,
    );
    document.body.innerHTML = "";
    setup({ graph: anchored, anchorBoxOf: () => null });
    const fallback = starts().filter(
      (start) => start === rootStart || start === rootSideStart,
    );
    // 物が無くなっていれば、その線は根から出す。
    expect(fallback.length).toBe(fromRoot.length + 1);
  });

  it("選んだカードを押した状態で示す", () => {
    const { card } = setup({ selected: [ids.mvpThree] });
    expect(card(/#3/)).toHaveAttribute("aria-pressed", "true");
    expect(card(/#1/)).toHaveAttribute("aria-pressed", "false");
  });

  it("成果に足した画面は、取り込んだ絵を小さく出す（絵の無い画面は文字だけ）", () => {
    const { list } = setup({
      graph: mockupGraphResponseFixture(),
      imageSrcOf: (cardId) => `/images/${cardId}`,
    });
    const images = list.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute(
      "src",
      `/images/${MOCKUP_FIXTURE_IDS.home}`,
    );
  });

  it("触れる画面案のカードは、見出しで選び・引きずり、中を押しても選ばず動かない。範囲選択と枠はカード全体を測る", () => {
    const { props, list } = setup({
      touchScreenOf: (cardId) =>
        cardId === ids.mvpOne
          ? {
              pages: touchPagesFixture(),
              sharedPages: () => touchPagesFixture(),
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
    });
    const heading = within(list).getByRole("button", { name: /触れる画面案/ });
    fireEvent.click(heading, { detail: 1 });
    expect(props.onSelect).toHaveBeenCalledWith(ids.mvpOne, false, false);
    const whole = list.querySelector(`[data-board-pick="graph:${ids.mvpOne}"]`);
    const inside = whole?.querySelector("[data-board-native-control]");
    expect(whole).toContainElement(heading);
    if (!inside) throw new Error("中身がありません");
    fireEvent.pointerDown(inside, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(inside, { pointerId: 1, clientX: 80, clientY: 0 });
    fireEvent.pointerUp(inside, { pointerId: 1, clientX: 80, clientY: 0 });
    fireEvent.click(inside);
    expect(props.onMove).not.toHaveBeenCalled();
    expect(props.onSelect).toHaveBeenCalledTimes(1);
    // 直して背が伸びても操作が隠れないよう、最後に触ったカードを、重なったカードの手前に出す。
    const front = () =>
      [...list.children].filter((item) => item.matches(".z-1"));
    expect(front()).toEqual([whole?.closest("li")]);
    const other = within(list).getByRole("button", { name: /2 案を比べて/ });
    act(() => other.focus());
    expect(front()).toEqual([other.closest("li")]);
    // 手前に出したカードが下の物を隠したままにならないよう、外を押したら戻す。
    fireEvent.pointerDown(document.body);
    expect(front()).toEqual([]);
    // 書いている間は盤面を指でずらしても隠さず、欄を離れたら戻す。
    const box = document.createElement("textarea");
    other.closest("li")?.append(box);
    act(() => box.focus());
    fireEvent.pointerDown(document.body);
    expect(front()).toEqual([other.closest("li")]);
    act(() => box.blur());
    expect(front()).toEqual([]);
    box.remove();
    fireEvent.pointerDown(heading, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(heading, { pointerId: 1, clientX: 80, clientY: 0 });
    fireEvent.pointerUp(heading, { pointerId: 1, clientX: 80, clientY: 0 });
    expect(props.onMove).toHaveBeenCalledWith(ids.mvpOne, 940, 1200);
  });
});

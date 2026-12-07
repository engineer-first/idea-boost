import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gestureHintStorageKey } from "../logic/use-gesture-hint";
import {
  IdeaMapCardDeck,
  type IdeaMapCardDeckNote,
} from "./idea-map-card-deck";

const plane = { left: 20, top: 100, right: 220, bottom: 300 };
const notes: IdeaMapCardDeckNote[] = [
  {
    id: "a",
    color: "yellow",
    content: "学びたいことプロフィール",
    feasibility: 50,
    value: 50,
  },
  {
    id: "b",
    color: "blue",
    content: "5分だけ質問タイム",
    feasibility: 80,
    value: 20,
  },
];

let now = 0;
beforeEach(() => {
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  // 2 回目以降の表示として、最初の 1 回だけの案内は見終えた状態にしておく。
  window.localStorage.setItem(gestureHintStorageKey("map-card"), "1");
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function setup(onPlace = vi.fn(() => true)) {
  render(
    <IdeaMapCardDeck
      notes={notes}
      getPlaneRect={() => plane}
      onPlace={onPlace}
    />,
  );
  return { onPlace, card: screen.getByRole("button", { name: /カード/ }) };
}

function drag(
  card: HTMLElement,
  path: readonly { x: number; y: number; time: number }[],
) {
  const [first, ...rest] = path;
  now = first.time;
  fireEvent.pointerDown(card, {
    pointerId: 1,
    button: 0,
    clientX: first.x,
    clientY: first.y,
  });
  for (const point of rest) {
    now = point.time;
    fireEvent.pointerMove(card, {
      pointerId: 1,
      clientX: point.x,
      clientY: point.y,
    });
  }
  const last = path.at(-1) ?? first;
  fireEvent.pointerUp(card, {
    pointerId: 1,
    clientX: last.x,
    clientY: last.y,
  });
}

describe("IdeaMapCardDeck", () => {
  it("1 枚目のカードを本文と何枚目かで見せる", () => {
    setup();
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
    expect(screen.getByText("1 / 2 枚目")).toBeInTheDocument();
  });

  it("カードを動かすと盤面の影が同じだけ動き、離すとその位置へ置いて次のカードへ進む", () => {
    const { onPlace, card } = setup();
    now = 0;
    fireEvent.pointerDown(card, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    now = 300;
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 230, clientY: 660 });
    // 付箋の点（実現 50・価値 50）はマップ面の中央（120, 200）。そこから指と同じだけ動く。
    const ghost = screen.getByTestId("idea-map-card-ghost");
    expect(ghost).toHaveInlineStyle({ left: "150px", top: "160px" });
    now = 600;
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 230, clientY: 660 });
    expect(onPlace).toHaveBeenCalledExactlyOnceWith("a", 150, 160);
    expect(screen.queryByTestId("idea-map-card-ghost")).not.toBeInTheDocument();
    expect(screen.getByText("5分だけ質問タイム")).toBeInTheDocument();
    expect(screen.getByText("2 / 2 枚目")).toBeInTheDocument();
  });

  it("下へ素早くはらうと置かずに次のカードへ進む", () => {
    const { onPlace, card } = setup();
    drag(card, [
      { x: 200, y: 700, time: 0 },
      { x: 200, y: 720, time: 30 },
      { x: 200, y: 800, time: 90 },
    ]);
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.getByText("5分だけ質問タイム")).toBeInTheDocument();
  });

  it("ゆっくり下へ動かしたときは、価値を下げて置く", () => {
    const { onPlace, card } = setup();
    drag(card, [
      { x: 200, y: 700, time: 0 },
      { x: 200, y: 740, time: 400 },
      { x: 200, y: 760, time: 800 },
    ]);
    expect(onPlace).toHaveBeenCalledExactlyOnceWith("a", 120, 260);
  });

  it("動かさずに離したときは置かない", () => {
    const { onPlace, card } = setup();
    drag(card, [
      { x: 200, y: 700, time: 0 },
      { x: 202, y: 701, time: 100 },
    ]);
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
  });

  it("置けなかったときは同じカードのまま残す", () => {
    const { onPlace, card } = setup(vi.fn(() => false));
    drag(card, [
      { x: 200, y: 700, time: 0 },
      { x: 240, y: 690, time: 400 },
    ]);
    expect(onPlace).toHaveBeenCalledOnce();
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
  });

  it("「あとで」を押すと置かずに次のカードへ進む", () => {
    const { onPlace } = setup();
    fireEvent.click(screen.getByRole("button", { name: "あとで" }));
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.getByText("5分だけ質問タイム")).toBeInTheDocument();
  });

  it("矢印キーで影を動かし、Enter で置ける", () => {
    const { onPlace, card } = setup();
    fireEvent.keyDown(card, { key: "ArrowRight" });
    fireEvent.keyDown(card, { key: "ArrowUp" });
    fireEvent.keyDown(card, { key: "Enter" });
    // 1 回で各軸の 10 分の 1（幅 200・高さ 200 の 20px）動かす。
    expect(onPlace).toHaveBeenCalledExactlyOnceWith("a", 140, 180);
  });

  it("操作できない間はカードを動かしても置かず、「あとで」も押せない", () => {
    const onPlace = vi.fn(() => true);
    render(
      <IdeaMapCardDeck
        notes={notes}
        getPlaneRect={() => plane}
        onPlace={onPlace}
        disabled
      />,
    );
    drag(screen.getByRole("button", { name: /カード/ }), [
      { x: 200, y: 700, time: 0 },
      { x: 240, y: 690, time: 400 },
    ]);
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "あとで" })).toBeDisabled();
  });

  it("動かしている間に今の付箋が消えたときは、離してもほかの付箋を置かない", () => {
    const onPlace = vi.fn(() => true);
    const { rerender } = render(
      <IdeaMapCardDeck
        notes={notes}
        getPlaneRect={() => plane}
        onPlace={onPlace}
      />,
    );
    const card = screen.getByRole("button", { name: /カード/ });
    now = 0;
    fireEvent.pointerDown(card, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    now = 300;
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 240, clientY: 690 });
    rerender(
      <IdeaMapCardDeck
        notes={notes.slice(1)}
        getPlaneRect={() => plane}
        onPlace={onPlace}
      />,
    );
    now = 600;
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 240, clientY: 690 });
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("idea-map-card-ghost")).not.toBeInTheDocument();
  });

  it("動かしている間にカードが無くなり、また出てきたときも動かして置ける", () => {
    const onPlace = vi.fn(() => true);
    const { rerender } = render(
      <IdeaMapCardDeck
        notes={notes}
        getPlaneRect={() => plane}
        onPlace={onPlace}
      />,
    );
    now = 0;
    fireEvent.pointerDown(screen.getByRole("button", { name: /カード/ }), {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    rerender(
      <IdeaMapCardDeck
        notes={[]}
        getPlaneRect={() => plane}
        onPlace={onPlace}
      />,
    );
    rerender(
      <IdeaMapCardDeck
        notes={notes}
        getPlaneRect={() => plane}
        onPlace={onPlace}
      />,
    );
    // 新しい指（別の pointerId）で動かす。
    const card = screen.getByRole("button", { name: /カード/ });
    now = 1000;
    fireEvent.pointerDown(card, {
      pointerId: 2,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    now = 1400;
    fireEvent.pointerMove(card, { pointerId: 2, clientX: 240, clientY: 690 });
    fireEvent.pointerUp(card, { pointerId: 2, clientX: 240, clientY: 690 });
    expect(onPlace).toHaveBeenCalledOnce();
  });

  it("離すときにマップが見えなくなっていたら、影を消して置かない", () => {
    let visible = true;
    const onPlace = vi.fn(() => true);
    render(
      <IdeaMapCardDeck
        notes={notes}
        getPlaneRect={() => (visible ? plane : null)}
        onPlace={onPlace}
      />,
    );
    const card = screen.getByRole("button", { name: /カード/ });
    now = 0;
    fireEvent.pointerDown(card, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    now = 300;
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 240, clientY: 690 });
    visible = false;
    now = 600;
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 240, clientY: 690 });
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("idea-map-card-ghost")).not.toBeInTheDocument();
  });

  it("矢印キーで影を出したまま離れると、影を消す", () => {
    const { card } = setup();
    fireEvent.keyDown(card, { key: "ArrowRight" });
    expect(screen.getByTestId("idea-map-card-ghost")).toBeInTheDocument();
    fireEvent.blur(card);
    expect(screen.queryByTestId("idea-map-card-ghost")).not.toBeInTheDocument();
  });

  it("動かしている途中で指の操作が取り消されたら、影を消して置かない", () => {
    const { onPlace, card } = setup();
    now = 0;
    fireEvent.pointerDown(card, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    now = 300;
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 240, clientY: 690 });
    fireEvent.pointerCancel(card, { pointerId: 1, clientX: 240, clientY: 690 });
    expect(onPlace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("idea-map-card-ghost")).not.toBeInTheDocument();
  });

  describe("指の動きの案内", () => {
    it("初めてのときだけ案内を出し、カードに触れると閉じて次からは出さない", () => {
      window.localStorage.clear();
      const { unmount } = render(
        <IdeaMapCardDeck
          notes={notes}
          getPlaneRect={() => plane}
          onPlace={vi.fn(() => true)}
        />,
      );
      expect(screen.getByRole("note")).toHaveTextContent(
        "離すとそこに置けます",
      );
      // 案内はカードに重なるが、指はカードへ通り、触れると閉じる（別の閉じるボタンは置かない）。
      expect(
        screen.queryByRole("button", { name: "わかった" }),
      ).not.toBeInTheDocument();
      fireEvent.pointerDown(screen.getByTestId("idea-map-card"), {
        pointerId: 1,
        button: 0,
        clientX: 200,
        clientY: 700,
      });
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
      unmount();
      render(
        <IdeaMapCardDeck
          notes={notes}
          getPlaneRect={() => plane}
          onPlace={vi.fn(() => true)}
        />,
      );
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it("案内を閉じずに 1 枚置いたときも、次からは出さない", () => {
      window.localStorage.clear();
      render(
        <IdeaMapCardDeck
          notes={notes}
          getPlaneRect={() => plane}
          onPlace={vi.fn(() => true)}
        />,
      );
      drag(screen.getByRole("button", { name: /カード/ }), [
        { x: 200, y: 700, time: 0 },
        { x: 240, y: 690, time: 400 },
      ]);
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
      expect(
        window.localStorage.getItem(gestureHintStorageKey("map-card")),
      ).toBe("1");
    });
  });
});

describe("軸の名前", () => {
  it("開始待ちで決めた軸の名前で、上と右の向きを示す", () => {
    render(
      <IdeaMapCardDeck
        notes={notes}
        getPlaneRect={() => plane}
        onPlace={vi.fn(() => true)}
        settings={{
          axisLabels: { y: "効果", x: "手軽さ" },
          background: "grid",
        }}
      />,
    );
    expect(screen.getByText(/^↑ 効果\s+→ 手軽さ$/)).toBeInTheDocument();
  });

  it("軸の名前を変えていなければ、価値と実現のしやすさで示す", () => {
    setup();
    expect(screen.getByText(/^↑ 価値が高い\s+→ しやすい$/)).toBeInTheDocument();
  });
});

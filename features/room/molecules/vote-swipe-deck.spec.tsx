import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gestureHintStorageKey } from "../logic/use-gesture-hint";
import { VoteSwipeDeck, type VoteSwipeDeckNote } from "./vote-swipe-deck";

const notes: VoteSwipeDeckNote[] = [
  {
    id: "a",
    color: "yellow",
    content: "学びたいことプロフィール",
    own: { subjective: 0, objective: 0 },
  },
  {
    id: "b",
    color: "blue",
    content: "5分だけ質問タイム",
    own: { subjective: 0, objective: 1 },
  },
];

beforeEach(() => {
  // 2 回目以降の表示として、最初の 1 回だけの案内は見終えた状態にしておく。
  window.localStorage.setItem(gestureHintStorageKey("vote-swipe"), "1");
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function setup(overrides: Partial<Parameters<typeof VoteSwipeDeck>[0]> = {}) {
  const onVote = vi.fn();
  const onRemove = vi.fn();
  render(
    <VoteSwipeDeck
      notes={notes}
      phase={3}
      remaining={{ subjective: 1, objective: 3 }}
      onVote={onVote}
      onRemove={onRemove}
      {...overrides}
    />,
  );
  return {
    onVote,
    onRemove,
    card: screen.getByRole("button", { name: /カード：/ }),
  };
}

function swipe(card: HTMLElement, dx: number, dy: number) {
  fireEvent.pointerDown(card, {
    pointerId: 1,
    button: 0,
    clientX: 200,
    clientY: 600,
  });
  fireEvent.pointerMove(card, {
    pointerId: 1,
    clientX: 200 + dx / 2,
    clientY: 600 + dy / 2,
  });
  fireEvent.pointerMove(card, {
    pointerId: 1,
    clientX: 200 + dx,
    clientY: 600 + dy,
  });
  fireEvent.pointerUp(card, {
    pointerId: 1,
    clientX: 200 + dx,
    clientY: 600 + dy,
  });
}

describe("VoteSwipeDeck", () => {
  it("1 枚目のカードを本文と何枚目かで見せる", () => {
    setup();
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
    expect(screen.getByText("1 / 2 枚目")).toBeInTheDocument();
  });

  it("右へはらうと「需要ありそう」を貼って次のカードへ進む", () => {
    const { onVote, card } = setup();
    swipe(card, 120, 10);
    expect(onVote).toHaveBeenCalledExactlyOnceWith("a", "objective");
    expect(screen.getByText("5分だけ質問タイム")).toBeInTheDocument();
  });

  it("上へはらうと「イチオシ！」を貼る", () => {
    const { onVote, card } = setup();
    swipe(card, 0, -120);
    expect(onVote).toHaveBeenCalledExactlyOnceWith("a", "subjective");
  });

  it("下へはらうと貼らずに次のカードへ進む", () => {
    const { onVote, card } = setup();
    swipe(card, 0, 120);
    expect(onVote).not.toHaveBeenCalled();
    expect(screen.getByText("5分だけ質問タイム")).toBeInTheDocument();
  });

  it("少し動かしただけ・左へはらったときは何もしない", () => {
    const { onVote, card } = setup();
    swipe(card, 30, 0);
    swipe(card, -120, 0);
    expect(onVote).not.toHaveBeenCalled();
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
  });

  it("残りが無いシールの向きへはらっても貼らず、同じカードのまま", () => {
    const { onVote, card } = setup({
      remaining: { subjective: 0, objective: 3 },
    });
    swipe(card, 0, -120);
    expect(onVote).not.toHaveBeenCalled();
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /「イチオシ！」を貼る/ }),
    ).toBeDisabled();
  });

  it("ボタンでも貼れて、残りの数を見せる", () => {
    const { onVote } = setup();
    const objective = screen.getByRole("button", {
      name: /「需要ありそう」を貼る/,
    });
    expect(objective).toHaveTextContent("残り 3");
    fireEvent.click(objective);
    expect(onVote).toHaveBeenCalledExactlyOnceWith("a", "objective");
  });

  it("「あとで」を押すと貼らずに次のカードへ進む", () => {
    const { onVote } = setup();
    fireEvent.click(screen.getByRole("button", { name: "あとで" }));
    expect(onVote).not.toHaveBeenCalled();
    expect(screen.getByText("5分だけ質問タイム")).toBeInTheDocument();
  });

  it("矢印キーでもはらうのと同じことができる", () => {
    const { onVote, card } = setup();
    fireEvent.keyDown(card, { key: "ArrowUp" });
    expect(onVote).toHaveBeenCalledExactlyOnceWith("a", "subjective");
    const next = screen.getByRole("button", { name: /カード：/ });
    fireEvent.keyDown(next, { key: "ArrowDown" });
    expect(screen.getByText("学びたいことプロフィール")).toBeInTheDocument();
  });

  it("自分が貼ったシールを見せ、1 枚外せる", () => {
    const { onRemove } = setup();
    fireEvent.click(screen.getByRole("button", { name: "あとで" }));
    const own = screen.getByRole("group", { name: "貼ったシール" });
    fireEvent.click(
      within(own).getByRole("button", { name: "「需要ありそう」を 1 枚外す" }),
    );
    expect(onRemove).toHaveBeenCalledExactlyOnceWith("b", "objective");
  });

  it("課題・問いの投票では「いいね」と呼ぶ", () => {
    setup({ phase: 1 });
    expect(
      screen.getByRole("button", { name: /「いいね」を貼る/ }),
    ).toBeInTheDocument();
  });

  it("操作できない間は、はらっても・押しても貼らない", () => {
    const { onVote, card } = setup({ disabled: true });
    swipe(card, 120, 0);
    expect(onVote).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /「需要ありそう」を貼る/ }),
    ).toBeDisabled();
  });

  it("貼れなかったときは、その知らせをカードの中に出す", () => {
    setup({
      feedback: { state: "failed", message: "この付箋には投票できません。" },
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "この付箋には投票できません。",
    );
  });

  it("貼れたときの知らせは文で出さない", () => {
    setup({ feedback: { state: "confirmed", message: "貼りました" } });
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("初めてのときだけ指の動きの案内を出し、カードに触れると次からは出さない", () => {
    window.localStorage.clear();
    const { card } = setup();
    expect(screen.getByRole("note")).toHaveTextContent("右へはらうと");
    expect(
      screen.queryByRole("button", { name: "わかった" }),
    ).not.toBeInTheDocument();
    fireEvent.pointerDown(card, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 700,
    });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(
      window.localStorage.getItem(gestureHintStorageKey("vote-swipe")),
    ).toBe("1");
  });
});

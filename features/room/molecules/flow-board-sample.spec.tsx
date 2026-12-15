import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listFlowSteps } from "@/contracts/room-flow";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { FlowBoardSample } from "./flow-board-sample";

const stepName = (key: string) => `${key} の名前`;

function Sample({
  skipped = [],
  initial = "1-1",
}: {
  skipped?: SkippedSteps;
  initial?: string;
}) {
  const [selected, setSelected] = useState(initial);
  return (
    <FlowBoardSample
      steps={listFlowSteps(skipped)}
      skippedSteps={skipped}
      selected={selected}
      onSelect={setSelected}
      stepName={stepName}
    />
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("選んだステップの画面を見せる", () => {
  it("書くはマイ付箋だけ、共有からは盤面に付箋が並ぶ", () => {
    const { rerender } = render(<Sample initial="1-1" />);
    const picture = screen.getByTestId("flow-board-sample");
    expect(picture).toHaveAttribute("data-scene", "1-1");
    expect(picture).toHaveTextContent("マイ付箋");
    rerender(<Sample initial="1-2" key="share" />);
    const shared = screen.getByTestId("flow-board-sample");
    expect(shared).toHaveAttribute("data-scene", "1-2");
    expect(shared).not.toHaveTextContent("マイ付箋");
    expect(shared.querySelectorAll("[data-testid=sample-note]")).toHaveLength(
      5,
    );
  });

  it("グループ化の後は枠が付き、投票の後はシールが付き、決定でスタンプが押される", async () => {
    render(<Sample initial="1-5" />);
    const picture = screen.getByTestId("flow-board-sample");
    expect(
      picture.querySelectorAll("[data-testid=note-group-card]").length,
    ).toBeGreaterThan(0);
    expect(
      picture.querySelectorAll("[data-testid^=dot-vote-sticker-image]").length,
    ).toBeGreaterThan(0);
    await waitFor(() =>
      expect(picture).toHaveAttribute("data-decided", "true"),
    );
  });

  it("投票を外すと決定に票が無く、グループ化を外すと枠が無い", () => {
    render(<Sample initial="1-5" skipped={["1-3", "1-4"]} />);
    const picture = screen.getByTestId("flow-board-sample");
    expect(
      picture.querySelectorAll("[data-testid=note-group-card]"),
    ).toHaveLength(0);
    expect(
      picture.querySelectorAll("[data-testid^=dot-vote-sticker-image]"),
    ).toHaveLength(0);
  });

  it("2軸評価の画面では軸の上に置く", () => {
    render(<Sample initial="3-3" />);
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-mapped",
      "true",
    );
  });

  it("ステップの印を押すとそのステップを選ぶ", () => {
    render(<Sample initial="1-1" />);
    const button = screen.getByRole("button", {
      name: "1-4 の名前の画面を見る",
    });
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-4",
    );
  });

  it("ステップの印は Tab で1回だけ止まり、矢印キーで隣の印へ移って選ぶ", () => {
    render(<Sample initial="1-2" />);
    const dots = screen.getAllByRole("button", { name: /の画面を見る$/ });
    expect(dots.filter((dot) => dot.tabIndex === 0)).toEqual([
      screen.getByRole("button", { name: "1-2 の名前の画面を見る" }),
    ]);
    const current = screen.getByRole("button", {
      name: "1-2 の名前の画面を見る",
    });
    current.focus();
    fireEvent.keyDown(current, { key: "ArrowRight" });
    const next = screen.getByRole("button", { name: "1-3 の名前の画面を見る" });
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-pressed", "true");
    expect(next.tabIndex).toBe(0);
    fireEvent.keyDown(next, { key: "Home" });
    expect(dots[0]).toHaveFocus();
    expect(dots[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(dots[0] as HTMLElement, { key: "ArrowLeft" });
    expect(dots[0]).toHaveFocus();
    fireEvent.keyDown(dots[0] as HTMLElement, { key: "End" });
    expect(dots.at(-1)).toHaveFocus();
  });

  it("修飾キー付きの矢印や端で動かない矢印では、印を選び直さない", () => {
    render(<Sample initial="1-1" />);
    const first = screen.getByRole("button", {
      name: "1-1 の名前の画面を見る",
    });
    const back = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    first.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(false);
    expect(first).toHaveAttribute("aria-pressed", "true");
    const edge = new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
      cancelable: true,
    });
    first.dispatchEvent(edge);
    expect(edge.defaultPrevented).toBe(false);
  });

  it("外したステップの印は出さない", () => {
    render(<Sample skipped={["1-4"]} />);
    expect(
      screen.queryByRole("button", { name: "1-4 の名前の画面を見る" }),
    ).toBeNull();
  });
});

describe("通しで見る", () => {
  it("ステップの間に予告の帯を出して次の画面へ進み、まって！で止まる", () => {
    vi.useFakeTimers();
    render(<Sample initial="1-1" />);
    fireEvent.click(screen.getByRole("button", { name: "通しで見る" }));
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-1",
    );
    expect(screen.queryByTestId("advance-notice-band")).toBeNull();
    act(() => vi.advanceTimersByTime(2600));
    expect(screen.getByTestId("advance-notice-band")).toBeInTheDocument();
    // 見本の帯も、ルームの予告と同じ 5 秒を数える。
    expect(screen.getByTestId("advance-notice-seconds")).toHaveTextContent("5");
    act(() => vi.advanceTimersByTime(4900));
    expect(screen.getByTestId("advance-notice-band")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByTestId("advance-notice-band")).toBeNull();
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-2",
    );
    act(() => vi.advanceTimersByTime(2600));
    fireEvent.click(screen.getByRole("button", { name: "まって！" }));
    expect(screen.queryByTestId("advance-notice-band")).toBeNull();
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-2",
    );
    expect(screen.getByRole("button", { name: "通しで見る" })).toBeVisible();
  });

  it("止めるボタンで最初の画面に戻らず止まる", () => {
    vi.useFakeTimers();
    render(<Sample initial="1-1" />);
    fireEvent.click(screen.getByRole("button", { name: "通しで見る" }));
    act(() => vi.advanceTimersByTime(2600));
    act(() => vi.advanceTimersByTime(5000));
    fireEvent.click(screen.getByRole("button", { name: "止める" }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId("flow-board-sample")).toHaveAttribute(
      "data-scene",
      "1-2",
    );
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DemoBoardFrame } from "./demo-board-frame";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup() {
  const onTouch = vi.fn();
  render(
    <DemoBoardFrame
      boardRef={createRef()}
      leadsNext={false}
      autoHoldVote={false}
      writingSamples={false}
      onTouch={onTouch}
      className=""
    >
      <p>付箋</p>
      <div data-demo-bar>帯</div>
    </DemoBoardFrame>,
  );
  return onTouch;
}

it("マウスの動きは 0.5 秒に 1 回だけ数え、動くたびに描き直さない", () => {
  const onTouch = setup();
  for (let moved = 0; moved < 100; moved += 1) {
    fireEvent.pointerMove(screen.getByText("付箋"), { pointerType: "mouse" });
    vi.advanceTimersByTime(10);
  }
  expect(onTouch.mock.calls).toEqual([["move"], ["move"]]);
});

it("間引いている間でも、押したことはすぐ数える", () => {
  const onTouch = setup();
  fireEvent.pointerMove(screen.getByText("付箋"), { pointerType: "mouse" });
  fireEvent.pointerDown(screen.getByText("付箋"), { pointerType: "mouse" });
  expect(onTouch).toHaveBeenLastCalledWith("board");
});

it("指の動きと、デモの帯の上の動きは数えない", () => {
  const onTouch = setup();
  fireEvent.pointerMove(screen.getByText("付箋"), { pointerType: "touch" });
  fireEvent.pointerMove(screen.getByText("帯"), { pointerType: "mouse" });
  expect(onTouch).not.toHaveBeenCalled();
});

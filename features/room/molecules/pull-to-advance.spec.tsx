import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gestureHintStorageKey } from "../logic/use-gesture-hint";
import { PULL_ADVANCE_DISTANCE, PullToAdvance } from "./pull-to-advance";

beforeEach(() => {
  // 2 回目以降の表示として、最初の 1 回だけの案内は見終えた状態にしておく。
  window.localStorage.setItem(gestureHintStorageKey("pull-advance"), "1");
});
afterEach(() => {
  window.localStorage.clear();
});

function setup(overrides: Partial<Parameters<typeof PullToAdvance>[0]> = {}) {
  const onAdvance = vi.fn();
  render(
    <PullToAdvance
      nextLabel="投票"
      disabled={false}
      onAdvance={onAdvance}
      {...overrides}
    />,
  );
  return {
    onAdvance,
    handle: screen.getByRole("button", { name: "次のステップへ（投票）" }),
  };
}

function pull(handle: HTMLElement, distance: number) {
  fireEvent.pointerDown(handle, {
    pointerId: 1,
    button: 0,
    clientX: 200,
    clientY: 840,
  });
  fireEvent.pointerMove(handle, {
    pointerId: 1,
    clientX: 200,
    clientY: 840 - distance,
  });
  fireEvent.pointerUp(handle, {
    pointerId: 1,
    clientX: 200,
    clientY: 840 - distance,
  });
  // 指を離すと、ブラウザは押した所へ click も送る。
  fireEvent.click(handle);
}

describe("PullToAdvance", () => {
  it("つまみに次のステップの名前を出す", () => {
    setup();
    expect(screen.getByText("引き上げて 投票へ")).toBeInTheDocument();
  });

  it("上へ十分に引いて離すと、確かめずに進める", () => {
    const { onAdvance, handle } = setup();
    pull(handle, PULL_ADVANCE_DISTANCE + 4);
    expect(onAdvance).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("引き方が足りないときは進めず、確かめる画面も出さない", () => {
    const { onAdvance, handle } = setup();
    pull(handle, PULL_ADVANCE_DISTANCE - 20);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("引いている間に、離すと進むことを文で出す", () => {
    const { handle } = setup();
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: 200,
      clientY: 840,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: 200,
      clientY: 840 - PULL_ADVANCE_DISTANCE - 4,
    });
    expect(screen.getByText("離すと 投票へ")).toBeInTheDocument();
  });

  it("つまみを押すと確かめる画面を出し、「進む」で進める", () => {
    const { onAdvance, handle } = setup();
    fireEvent.click(handle);
    const dialog = screen.getByRole("alertdialog", {
      name: "投票へ進みますか？",
    });
    expect(onAdvance).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "進む" }));
    expect(onAdvance).toHaveBeenCalledOnce();
  });

  it("確かめる画面で「キャンセル」を押すと進めない", () => {
    const { onAdvance, handle } = setup();
    fireEvent.click(handle);
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it("進めない間は、引いても押しても進めない", () => {
    const { onAdvance, handle } = setup({ disabled: true });
    pull(handle, PULL_ADVANCE_DISTANCE + 20);
    fireEvent.click(handle);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("通信を待つ間は、待っている理由をつまみに出す", () => {
    setup({ disabled: true, waitingLabel: "再接続中…" });
    expect(screen.getByText("再接続中…")).toBeInTheDocument();
  });

  it("初めてのときだけ指の動きの案内を出し、1 回引いて進めると次からは出さない", () => {
    window.localStorage.clear();
    const { handle } = setup();
    expect(screen.getByRole("note")).toHaveTextContent("上へ引くか");
    pull(handle, PULL_ADVANCE_DISTANCE + 4);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(
      window.localStorage.getItem(gestureHintStorageKey("pull-advance")),
    ).toBe("1");
  });
});

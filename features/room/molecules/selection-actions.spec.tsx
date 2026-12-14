import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  SelectionActions,
  type SelectionBranchProps,
} from "./selection-actions";

function setup(branch: Partial<SelectionBranchProps> = {}, count = 1) {
  const props: SelectionBranchProps = {
    actions: { grow: "p", disconnect: null, arrange: null, connect: null },
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onArrange: vi.fn(),
    ...branch,
  };
  render(
    <SelectionActions
      count={count}
      disabled={false}
      onDuplicate={vi.fn()}
      onArrange={vi.fn()}
      branch={props}
    />,
  );
  return props;
}

describe("選んだ付箋の枝の操作", () => {
  it("枝を足す操作は列に置かない（付箋の端の＋とキーで足す）", () => {
    setup({
      actions: { grow: "p", disconnect: null, arrange: null, connect: null },
    });
    expect(screen.queryByRole("button", { name: "枝を伸ばす" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("親のある付箋は外せ、子のある付箋は並べ直せる", () => {
    const props = setup({
      actions: { grow: "p", disconnect: "p", arrange: "p", connect: null },
    });
    fireEvent.click(screen.getByRole("button", { name: "枝を外す" }));
    fireEvent.click(screen.getByRole("button", { name: "枝を並べ直す" }));
    expect(props.onDisconnect).toHaveBeenCalledOnce();
    expect(props.onArrange).toHaveBeenCalledOnce();
  });

  it("2 枚選んだときはつなぐだけを出す", () => {
    const props = setup(
      {
        actions: {
          grow: null,
          disconnect: null,
          arrange: null,
          connect: { parentId: "a", childId: "b" },
        },
      },
      2,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "枝でつなぐ（左の付箋が親）" }),
    );
    expect(props.onConnect).toHaveBeenCalledOnce();
  });
});

describe("選んだ付箋の操作のヒント", () => {
  it("道具欄と同じヒントを 0.2 秒で出し、隣へ移ると待たずに出す", () => {
    vi.useFakeTimers();
    try {
      setup(
        {
          actions: {
            grow: null,
            disconnect: null,
            arrange: null,
            connect: null,
          },
        },
        2,
      );
      const duplicate = screen.getByRole("button", { name: "複製" });
      expect(duplicate).not.toHaveAttribute("title");
      fireEvent.pointerMove(duplicate, { pointerType: "mouse" });
      act(() => vi.advanceTimersByTime(199));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByRole("tooltip")).toHaveTextContent("複製");

      fireEvent.pointerLeave(duplicate);
      const row = screen.getByRole("button", { name: "横に並べる" });
      // 隣のボタンへ移ると、前のヒントは閉じる。
      fireEvent.pointerMove(row, {
        pointerType: "mouse",
        clientX: 500,
        clientY: 500,
      });
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      fireEvent.pointerMove(row, { pointerType: "mouse" });
      expect(screen.getByRole("tooltip")).toHaveTextContent("横に並べる");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Tab で移ったときもヒントを出す", () => {
    setup();
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => screen.getByRole("button", { name: "複製" }).focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent("複製");
  });

  it("Tab 以外で移ったフォーカスではヒントを出さない（開いた直後・戻った直後）", () => {
    setup();
    fireEvent.keyDown(document.body, { key: "Enter" });
    act(() => screen.getByRole("button", { name: "複製" }).focus());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("タッチで触れたときはヒントを出さない", () => {
    vi.useFakeTimers();
    try {
      setup();
      const duplicate = screen.getByRole("button", { name: "複製" });
      fireEvent.pointerMove(duplicate, { pointerType: "touch" });
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

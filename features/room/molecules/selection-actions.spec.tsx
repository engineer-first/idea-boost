import { fireEvent, render, screen } from "@testing-library/react";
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

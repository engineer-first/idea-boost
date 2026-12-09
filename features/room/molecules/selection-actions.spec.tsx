import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  SelectionActions,
  type SelectionBranchProps,
} from "./selection-actions";

function setup(branch: Partial<SelectionBranchProps> = {}, count = 1) {
  const props: SelectionBranchProps = {
    actions: { grow: "p", disconnect: null, arrange: null, connect: null },
    onGrow: vi.fn(() => true),
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onArrange: vi.fn(),
    ...branch,
  };
  const result = render(
    <SelectionActions
      count={count}
      disabled={false}
      onDuplicate={vi.fn()}
      onArrange={vi.fn()}
      branch={props}
    />,
  );
  rerenderWith = (next: SelectionBranchProps) =>
    result.rerender(
      <SelectionActions
        count={count}
        disabled={false}
        onDuplicate={vi.fn()}
        onArrange={vi.fn()}
        branch={next}
      />,
    );
  return props;
}
let rerenderWith: (next: SelectionBranchProps) => void = () => {};

describe("選んだ付箋の枝の操作", () => {
  it("枝を伸ばすを押すと書く欄が開き、Enter で子の付箋を足して続けて書ける", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    const input = screen.getByRole("textbox", { name: "枝の先に書く" });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "  食べ物 " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onGrow).toHaveBeenCalledExactlyOnceWith("食べ物", {
      descend: false,
    });
    expect(input).toHaveValue("");
    // 変換中の Enter と空の Enter は出さない。
    fireEvent.change(input, { target: { value: "かな" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(props.onGrow).toHaveBeenCalledOnce();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "枝の先に書く" })).toBeNull();
  });

  it("出せなかったときは書いた文を残す", () => {
    setup({ onGrow: vi.fn(() => false) });
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    const input = screen.getByRole("textbox", { name: "枝の先に書く" });
    fireEvent.change(input, { target: { value: "残る" } });
    fireEvent.click(screen.getByRole("button", { name: "足す" }));
    expect(input).toHaveValue("残る");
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
    expect(screen.queryByRole("button", { name: "枝を伸ばす" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "枝でつなぐ（左の付箋が親）" }),
    );
    expect(props.onConnect).toHaveBeenCalledOnce();
  });

  it("選ぶ付箋が変わったら、開いた欄と書きかけを閉じる（前の付箋の子にしない）", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    fireEvent.change(screen.getByRole("textbox", { name: "枝の先に書く" }), {
      target: { value: "書きかけ" },
    });
    rerenderWith({ ...props, actions: { ...props.actions, grow: "q" } });
    expect(screen.queryByRole("textbox", { name: "枝の先に書く" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    expect(screen.getByRole("textbox", { name: "枝の先に書く" })).toHaveValue(
      "",
    );
  });

  it("Tab で書いた文を子にして、その付箋の下へ続けて書く", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    const input = screen.getByRole("textbox", { name: "枝の先に書く" });
    fireEvent.change(input, { target: { value: "学生" } });
    const tab = fireEvent.keyDown(input, { key: "Tab" });
    expect(tab).toBe(false);
    expect(props.onGrow).toHaveBeenCalledWith("学生", { descend: true });
    expect(input).toHaveValue("");
  });

  it("空の欄での Tab は止めず、ほかの所へ移れる", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    const input = screen.getByRole("textbox", { name: "枝の先に書く" });
    expect(fireEvent.keyDown(input, { key: "Tab" })).toBe(true);
    expect(props.onGrow).not.toHaveBeenCalled();
  });

  it("Enter は今の付箋の子（きょうだい）を足し、下へは移らない", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    const input = screen.getByRole("textbox", { name: "枝の先に書く" });
    fireEvent.change(input, { target: { value: "先生" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onGrow).toHaveBeenCalledWith("先生", { descend: false });
  });

  it("空の欄で Shift+Tab を押すと、親の付箋へ戻る", () => {
    const onAscend = vi.fn(() => true);
    setup({ onAscend });
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    const input = screen.getByRole("textbox", { name: "枝の先に書く" });
    expect(fireEvent.keyDown(input, { key: "Tab", shiftKey: true })).toBe(
      false,
    );
    expect(onAscend).toHaveBeenCalledOnce();
  });

  it("続けて書く先に選び直した付箋では、欄を開いたままにする", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    rerenderWith({
      ...props,
      actions: { ...props.actions, grow: "q" },
      continueFrom: "q",
    });
    expect(screen.getByRole("textbox", { name: "枝の先に書く" })).toHaveFocus();
  });

  it("どの付箋の下に書くかを、欄の説明として読み上げる", () => {
    setup({ parentLabel: "新しい機能" });
    fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
    expect(
      screen.getByRole("textbox", { name: "枝の先に書く" }),
    ).toHaveAccessibleDescription(/「新しい機能」の下に書きます/);
  });

  it("細かく指せる道具（マウス・トラックパッド）が無い端末では、Tab の案内を出さない", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    try {
      setup();
      fireEvent.click(screen.getByRole("button", { name: "枝を伸ばす" }));
      expect(
        screen.getByRole("textbox", { name: "枝の先に書く" }),
      ).toHaveAttribute("placeholder", "書いて Enter");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});


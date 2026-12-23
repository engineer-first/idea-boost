import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardAskBubble } from "./board-ask-bubble";

function setup(overrides: Partial<Parameters<typeof BoardAskBubble>[0]> = {}) {
  const props = {
    from: "#1・夜も使いたい の先に書く",
    count: 2,
    mode: { kind: "compose" } as const,
    onPlace: vi.fn(async () => true),
    placing: false,
    error: null,
    ...overrides,
  };
  const view = render(<BoardAskBubble {...props} />);
  return { props, ...view };
}

describe("BoardAskBubble", () => {
  it("選んだ物の数を見せ、書いて送ると AI に頼むカードを置く", async () => {
    const { props } = setup();
    const bubble = screen.getByRole("region", { name: "AI に頼む" });
    expect(bubble).toHaveTextContent("2 枚");
    expect(bubble).toHaveAccessibleDescription("#1・夜も使いたい の先に書く");
    fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
      target: { value: "この案のアプリ画面を 3 つ考えて" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI に頼む" }));
    expect(props.onPlace).toHaveBeenCalledWith(
      "prompt",
      "この案のアプリ画面を 3 つ考えて",
    );
  });

  it("自分で書くだけなら「メモで置く」で文脈のカードにする", () => {
    const { props } = setup();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "夜の利用が多い" },
    });
    fireEvent.click(screen.getByRole("button", { name: "メモで置く" }));
    expect(props.onPlace).toHaveBeenCalledWith("note", "夜の利用が多い");
  });

  it("合流のボタンは置かず、Shift で選び足せることを読み上げで伝える", () => {
    setup();
    expect(screen.queryByRole("button", { name: /合流/ })).toBeNull();
    expect(screen.getByRole("region", { name: "AI に頼む" })).toHaveTextContent(
      /Shift/,
    );
  });

  it("何も書いていない間は送れない。Ctrl・⌘ + Enter でも AI に頼む", () => {
    const { props } = setup();
    expect(screen.getByRole("button", { name: "AI に頼む" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "メモで置く" })).toBeDisabled();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "画面の流れに" } });
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    expect(props.onPlace).toHaveBeenCalledWith("prompt", "画面の流れに");
  });

  it("focusKey が変わると入力欄へ移る", () => {
    const { rerender, props } = setup({ focusKey: 0 });
    const field = screen.getByRole("textbox");
    expect(field).not.toHaveFocus();
    rerender(<BoardAskBubble {...props} focusKey={1} />);
    expect(field).toHaveFocus();
  });

  it("ログインしていない人には、送る前に回答にログインが要ることを知らせ、送ることは止めない", () => {
    const { unmount } = setup();
    expect(screen.queryByText(/回答をもらうには/)).toBeNull();
    unmount();
    const onGuestSignIn = vi.fn();
    const { props } = setup({ onGuestSignIn });
    expect(screen.getByText(/回答をもらうには/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Google でログイン" }));
    expect(onGuestSignIn).toHaveBeenCalledOnce();
    expect(props.onPlace).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "困る人を挙げて" },
    });
    expect(screen.getByRole("button", { name: "AI に頼む" })).toBeEnabled();
  });

  it("置いたカードと回答待ちのカードは、自分の Claude で実行する入口を出す", () => {
    const { unmount } = setup({ placedRunUrl: "https://claude.example/new" });
    expect(
      screen.getByRole("link", { name: /自分の Claude で実行/ }),
    ).toHaveAttribute("href", "https://claude.example/new");
    unmount();
    setup({ mode: { kind: "run", url: "https://claude.example/card" } });
    expect(
      screen.getByRole("link", { name: /自分の Claude で実行/ }),
    ).toHaveAttribute("href", "https://claude.example/card");
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});

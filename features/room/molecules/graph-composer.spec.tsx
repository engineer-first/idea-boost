import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GraphComposer } from "./graph-composer";

function setup(overrides: Partial<Parameters<typeof GraphComposer>[0]> = {}) {
  const props = {
    from: "#1 の先に書く",
    mode: { kind: "compose" } as const,
    merging: false,
    onToggleMerge: vi.fn(),
    onPlace: vi.fn(async () => true),
    placing: false,
    error: null,
    ...overrides,
  };
  const view = render(<GraphComposer {...props} />);
  return { props, ...view };
}

describe("GraphComposer", () => {
  it("札を渡すと、見出しの文の代わりに札を並べる（見出しは読み上げにだけ残す）", () => {
    setup({ chips: <ul aria-label="AI に渡すもの" /> });
    expect(screen.getByRole("list", { name: "AI に渡すもの" })).toBeVisible();
    expect(screen.getByRole("region", { name: "#1 の先に書く" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "#1 の先に書く" })).toHaveClass(
      "sr-only",
    );
  });

  it("focusKey が変わると入力欄へ移る", () => {
    const { rerender, props } = setup({ focusKey: 0 });
    const field = screen.getByRole("textbox");
    expect(field).not.toHaveFocus();
    rerender(<GraphComposer {...props} focusKey={1} />);
    expect(field).toHaveFocus();
  });

  it("置いたカードを自分の Claude で実行する入口を、書く欄の下に出す", () => {
    setup({ placedRunUrl: "https://claude.example/new" });
    expect(
      screen.getByRole("link", { name: /自分の Claude で実行/ }),
    ).toHaveAttribute("href", "https://claude.example/new");
    expect(screen.getByRole("textbox")).toBeVisible();
  });

  it("Ctrl・⌘ + Enter で置く", async () => {
    const { props } = setup();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "画面の流れに" } });
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    expect(props.onPlace).toHaveBeenCalledWith("prompt", "画面の流れに");
  });
});

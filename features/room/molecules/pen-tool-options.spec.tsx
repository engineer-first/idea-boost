import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PenToolOptions, type PenToolOptionsProps } from "./pen-tool-options";

function setup(props: Partial<PenToolOptionsProps> = {}) {
  const handlers = {
    onKindChange: vi.fn(),
    onColorChange: vi.fn(),
    onWidthChange: vi.fn(),
    onErasingChange: vi.fn(),
    onUndo: vi.fn(),
  };
  render(
    <PenToolOptions
      kind="pen"
      color="black"
      width={4}
      erasing={false}
      canUndo
      disabled={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("ペンの道具", () => {
  it("ペン・蛍光ペン・消しゴムから 1 つを選び、選んでいるものが押された形になる", () => {
    const { onKindChange, onErasingChange } = setup({ kind: "highlighter" });
    expect(screen.getByRole("button", { name: "蛍光ペン" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "ペン" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(screen.getByRole("button", { name: "ペン" }));
    expect(onKindChange).toHaveBeenCalledExactlyOnceWith("pen");
    expect(onErasingChange).toHaveBeenCalledWith(false);
  });

  it("消しゴムを選んでいる間は、ペンも蛍光ペンも押された形にしない", () => {
    setup({ erasing: true });
    expect(screen.getByRole("button", { name: "消しゴム" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "ペン" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("色は 8 つから選べる", () => {
    const { onColorChange } = setup();
    for (const name of ["黒", "灰", "赤", "橙", "黄", "緑", "青", "紫"])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "紫" }));
    expect(onColorChange).toHaveBeenCalledExactlyOnceWith("purple");
  });

  it("ペン・蛍光ペン・消しゴムには、切り替えるキーを示す", () => {
    setup();
    expect(screen.getByRole("button", { name: "ペン" })).toHaveAttribute(
      "aria-keyshortcuts",
      "P",
    );
    expect(screen.getByRole("button", { name: "蛍光ペン" })).toHaveAttribute(
      "aria-keyshortcuts",
      "Shift+P",
    );
    expect(screen.getByRole("button", { name: "消しゴム" })).toHaveAttribute(
      "aria-keyshortcuts",
      "E",
    );
  });
});

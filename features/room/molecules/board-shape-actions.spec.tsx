import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  BoardShapeActions,
  type BoardShapeActionsProps,
} from "./board-shape-actions";

function setup(overrides: Partial<BoardShapeActionsProps> = {}) {
  const handlers = {
    onColorChange: vi.fn(),
    onOpacityChange: vi.fn(),
    onTextSizeChange: vi.fn(),
    onFillChange: vi.fn(),
    onBringToFront: vi.fn(),
    onSendToBack: vi.fn(),
    onDelete: vi.fn(),
  };
  render(
    <BoardShapeActions
      color="black"
      opacity={100}
      {...handlers}
      {...overrides}
    />,
  );
  return handlers;
}

describe("図形と文字のメニュー", () => {
  it("色・透明度・前へ・後ろへ・消す を出す。線には大きさも塗りも出さない", () => {
    const handlers = setup();
    fireEvent.click(screen.getByRole("button", { name: "赤" }));
    expect(handlers.onColorChange).toHaveBeenCalledWith("red");
    fireEvent.click(screen.getByRole("button", { name: "前へ" }));
    expect(handlers.onBringToFront).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "後ろへ" }));
    expect(handlers.onSendToBack).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    expect(handlers.onDelete).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "うすく塗る" })).toBeNull();
    expect(screen.queryByRole("button", { name: "大きい字" })).toBeNull();
  });

  it("透明度は 4 段のつまみで、左ほど薄い", () => {
    const handlers = setup({ opacity: 75 });
    const slider = screen.getByRole("slider", { name: "透明度" });
    expect(slider).toHaveAttribute("aria-valuetext", "75%");
    fireEvent.change(slider, { target: { value: "0" } });
    expect(handlers.onOpacityChange).toHaveBeenCalledWith(25);
    fireEvent.change(slider, { target: { value: "3" } });
    expect(handlers.onOpacityChange).toHaveBeenLastCalledWith(100);
  });

  it("文字には大きさ、図形には うすく塗る を出す", () => {
    const handlers = setup({ textSize: "m", fill: "none" });
    expect(screen.getByRole("button", { name: "ふつうの字" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "大きい字" }));
    expect(handlers.onTextSizeChange).toHaveBeenCalledWith("l");
    fireEvent.click(screen.getByRole("button", { name: "うすく塗る" }));
    expect(handlers.onFillChange).toHaveBeenCalledWith("light");
  });

  it("ばらばらの色を選んだときは、どの色も押された見た目にしない", () => {
    setup({ color: null });
    expect(
      screen
        .getAllByRole("button")
        .filter((button) => button.getAttribute("aria-pressed") === "true"),
    ).toHaveLength(0);
  });
});

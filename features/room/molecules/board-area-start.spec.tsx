import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BoardAreaStart } from "./board-area-start";

// 地図で空いた区画へ移ったとき、その区画で最初にすることを出す。
it("空いた区画の真ん中に最初にすることのボタンを出し、押すと始める", () => {
  const onStart = vi.fn();
  render(
    <BoardAreaStart
      area="prd"
      bounds={{ x: 100, y: 200, width: 960, height: 640 }}
      onStart={onStart}
    />,
  );
  const region = screen.getByTestId("board-area-start");
  expect(region).toHaveStyle({ left: "100px", top: "200px", width: "960px" });
  fireEvent.click(screen.getByRole("button", { name: "PRD を開く" }));
  expect(onStart).toHaveBeenCalledTimes(1);
});

it("つながっていないときは押せない", () => {
  render(
    <BoardAreaStart
      area="ai"
      bounds={{ x: 0, y: 0, width: 960, height: 640 }}
      disabled
      onStart={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "AI に頼む" })).toBeDisabled();
});

it("AI の区画のボタンは、AI の操作の色で出す", () => {
  render(
    <BoardAreaStart
      area="ai"
      bounds={{ x: 0, y: 0, width: 960, height: 640 }}
      onStart={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "AI に頼む" })).toHaveClass(
    "from-ai",
  );
});

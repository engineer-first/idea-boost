import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardFitAllButton } from "./board-fit-all-button";

const area = { left: 0, top: 120, right: 402, bottom: 700 };
const bounds = { x: 0, y: 0, width: 1200, height: 400 };

describe("BoardFitAllButton", () => {
  it("全体が見えていない（寄っている）間は「全体を表示」を出し、押すと全体を表示する", () => {
    const onFitAll = vi.fn();
    render(
      <BoardFitAllButton
        live={undefined}
        camera={{ zoom: 0.8, x: 8, y: 128 }}
        worldBounds={bounds}
        getArea={() => area}
        onFitAll={onFitAll}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "全体を表示" }));
    expect(onFitAll).toHaveBeenCalledOnce();
  });

  it("全体が見えている間は出さない", () => {
    render(
      <BoardFitAllButton
        live={undefined}
        camera={{ zoom: 0.3, x: 10, y: 200 }}
        worldBounds={bounds}
        getArea={() => area}
        onFitAll={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "全体を表示" }),
    ).not.toBeInTheDocument();
  });

  it("全体が画面の外にあるときも、戻れるように出す", () => {
    render(
      <BoardFitAllButton
        live={undefined}
        camera={{ zoom: 0.8, x: -5000, y: 128 }}
        worldBounds={bounds}
        getArea={() => area}
        onFitAll={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "全体を表示" }),
    ).toBeInTheDocument();
  });
});

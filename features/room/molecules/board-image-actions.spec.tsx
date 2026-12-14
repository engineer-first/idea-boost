import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardImageActions } from "./board-image-actions";

function setup(count: number, canArrange = count >= 2) {
  const handlers = { onArrange: vi.fn(), onOpen: vi.fn(), onDelete: vi.fn() };
  render(
    // 板（フォーカスを受ける面）の中に置く。
    <div tabIndex={-1} data-testid="board">
      <BoardImageActions count={count} canArrange={canArrange} {...handlers} />
    </div>,
  );
  return handlers;
}

describe("選んだ画面の操作の列", () => {
  it("2 枚以上なら横に並べると消すを出し、大きく見るは出さない", () => {
    const handlers = setup(2);
    fireEvent.click(screen.getByRole("button", { name: "横に並べる" }));
    expect(handlers.onArrange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    expect(handlers.onDelete).toHaveBeenCalled();
    // 2 枚選んでいるときは、どれを大きく見るか決まらないので出さない。
    expect(screen.queryByRole("button", { name: "大きく見る" })).toBeNull();
  });

  it("1 枚なら大きく見るを出し、並べるは出さない。アイコンのボタンは名前を見せる", async () => {
    const handlers = setup(1);
    const open = screen.getByRole("button", { name: "大きく見る" });
    fireEvent.pointerMove(open, { pointerType: "mouse" });
    expect(await screen.findByRole("tooltip")).toHaveTextContent("大きく見る");
    fireEvent.click(open);
    expect(handlers.onOpen).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "横に並べる" })).toBeNull();
  });

  it("消した後は板にフォーカスを戻し、続けて元に戻すを使えるようにする", () => {
    setup(1);
    const remove = screen.getByRole("button", { name: "消す" });
    remove.focus();
    fireEvent.click(remove);
    expect(document.activeElement).toBe(screen.getByTestId("board"));
  });
});

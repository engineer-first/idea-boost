import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardImage } from "@/contracts/board-image";
import { buildBoardImage } from "@/contracts/board-image.fixture";
import { BoardImageLayer } from "./board-image-layer";

const photo = buildBoardImage({ x: 100, y: 50 });
const code = buildBoardImage({
  id: "72222222-2222-4222-8222-222222222222",
  seq: 2,
  kind: "code",
  x: 600,
});

function setup(
  options: { selected?: string[]; images?: BoardImage[]; zoom?: number } = {},
) {
  const handlers = {
    onSelect: vi.fn(),
    onMove: vi.fn(),
    onDelete: vi.fn(),
    onArrange: vi.fn(),
    onOpen: vi.fn(),
    onClearSelection: vi.fn(),
  };
  render(
    // 板（フォーカスを受ける面）の中に置く。
    <div tabIndex={-1} data-testid="board">
      <button type="button">板の外</button>
      <BoardImageLayer
        images={options.images ?? [photo, code]}
        srcOf={(id) => `/img/${id}`}
        codeTexts={{ [code.id]: "見出し: ログイン\nボタン: 送る" }}
        selectedIds={new Set(options.selected ?? [])}
        canArrange={(options.selected?.length ?? 0) >= 2}
        getZoom={() => options.zoom ?? 1}
        {...handlers}
      />
    </div>,
  );
  return handlers;
}

describe("板の画面", () => {
  it("置いた順の番号だけを出し、画像とコードの要約を見せる", () => {
    setup();
    const first = screen.getByRole("button", { name: "画面 1" });
    expect(within(first).getByRole("img", { name: "画面 1" })).toHaveAttribute(
      "src",
      `/img/${photo.id}`,
    );
    const second = screen.getByRole("button", { name: "画面 2" });
    expect(second).toHaveTextContent("ボタン: 送る");
  });

  it("押すと選び、Shift で足す。板の外を押すと選びを外す", () => {
    const handlers = setup({ selected: [photo.id] });
    fireEvent.pointerDown(screen.getByRole("button", { name: "画面 2" }), {
      pointerId: 1,
      shiftKey: true,
      clientX: 0,
      clientY: 0,
    });
    expect(handlers.onSelect).toHaveBeenCalledWith(code.id, true);
    fireEvent.pointerDown(screen.getByRole("button", { name: "板の外" }));
    expect(handlers.onClearSelection).toHaveBeenCalled();
  });

  it("引きずると、拡大率で割った量だけ動かして送る", () => {
    const handlers = setup({ zoom: 2 });
    const card = screen.getByRole("button", { name: "画面 1" });
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(handlers.onMove).toHaveBeenCalledWith(photo.id, 150, 70);
  });

  it("押しただけでは動かさない。ダブルクリックで大きく見る", () => {
    const handlers = setup();
    const card = screen.getByRole("button", { name: "画面 1" });
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 11, clientY: 10 });
    expect(handlers.onMove).not.toHaveBeenCalled();
    fireEvent.doubleClick(card);
    expect(handlers.onOpen).toHaveBeenCalledWith(photo.id);
  });

  it("選んでいるときだけ、消す・大きく見る・横に並べるを出す。Delete でも消す", () => {
    const handlers = setup({ selected: [photo.id, code.id] });
    fireEvent.click(screen.getByRole("button", { name: "横に並べる" }));
    expect(handlers.onArrange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    expect(handlers.onDelete).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("button", { name: "画面 1" }), {
      key: "Delete",
    });
    expect(handlers.onDelete).toHaveBeenCalledTimes(2);
    // 2 枚選んでいるときは、どれを大きく見るか決まらないので出さない。
    expect(screen.queryByRole("button", { name: "大きく見る" })).toBeNull();
  });

  it("1 枚だけ選んだら大きく見るを出し、並べるは出さない。選んでいなければ操作を出さない", () => {
    const handlers = setup({ selected: [photo.id] });
    fireEvent.click(screen.getByRole("button", { name: "大きく見る" }));
    expect(handlers.onOpen).toHaveBeenCalledWith(photo.id);
    expect(screen.queryByRole("button", { name: "横に並べる" })).toBeNull();
  });

  it("2 枚以上を選んでいるときに 1 枚を押して離すと、その 1 枚だけを選ぶ", () => {
    const handlers = setup({ selected: [photo.id, code.id] });
    const card = screen.getByRole("button", { name: "画面 2" });
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 0, clientY: 0 });
    expect(handlers.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 0, clientY: 0 });
    expect(handlers.onSelect).toHaveBeenCalledWith(code.id, false);
  });

  it("消した後は板にフォーカスを戻し、続けて元に戻すを使えるようにする", () => {
    setup({ selected: [photo.id] });
    const card = screen.getByRole("button", { name: "画面 1" });
    card.focus();
    fireEvent.keyDown(card, { key: "Delete" });
    expect(document.activeElement).toBe(screen.getByTestId("board"));
    card.focus();
    fireEvent.click(screen.getByRole("button", { name: "消す" }));
    expect(document.activeElement).toBe(screen.getByTestId("board"));
  });
});

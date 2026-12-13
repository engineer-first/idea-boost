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
  options: {
    selected?: string[];
    images?: BoardImage[];
    zoom?: number;
    investmentTotals?: Readonly<Record<string, number>>;
    keepSelectionOnModifier?: boolean;
    htmlWidths?: Record<string, number>;
  } = {},
) {
  const handlers = {
    onSelect: vi.fn(),
    onMove: vi.fn(),
    onDelete: vi.fn(),
    onOpen: vi.fn(),
    onClearSelection: vi.fn(),
    onDraggingChange: vi.fn(),
  };
  render(
    // 板（フォーカスを受ける面）の中に置く。
    <div tabIndex={-1} data-testid="board">
      <button type="button">板の外</button>
      <BoardImageLayer
        images={options.images ?? [photo, code]}
        srcOf={(id) => `/img/${id}`}
        codeTexts={{ [code.id]: "見出し: ログイン\nボタン: 送る" }}
        htmlWidths={options.htmlWidths ?? {}}
        selectedIds={new Set(options.selected ?? [])}
        getZoom={() => options.zoom ?? 1}
        investmentTotals={options.investmentTotals}
        keepSelectionOnModifier={options.keepSelectionOnModifier}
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

  it("画面の HTML は、スクリプトを動かさず同じ origin にもならない sandbox の iframe で描き、板の操作を奪わない", () => {
    const page = buildBoardImage({
      id: "75555555-5555-4555-8555-555555555555",
      seq: 3,
      kind: "code",
      width: 282,
      height: 640,
    });
    setup({ images: [page], htmlWidths: { [page.id]: 390 } });
    const card = screen.getByRole("button", { name: "画面 3" });
    const frame = card.querySelector("iframe");
    expect(frame).not.toBeNull();
    expect(frame).toHaveAttribute("src", `/img/${page.id}`);
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame?.className).toContain("pointer-events-none");
  });

  it("画面の HTML が自分の枠を別のページへ移したら（2 度目の読み込み）、描くのをやめる", () => {
    const page = buildBoardImage({
      id: "75555555-5555-4555-8555-555555555555",
      seq: 3,
      kind: "code",
      width: 282,
      height: 640,
    });
    setup({ images: [page], htmlWidths: { [page.id]: 390 } });
    const card = screen.getByRole("button", { name: "画面 3" });
    const frame = card.querySelector("iframe");
    if (!frame) throw new Error("描いていない");
    fireEvent.load(frame);
    expect(card.querySelector("iframe")).not.toBeNull();
    fireEvent.load(frame);
    expect(card.querySelector("iframe")).toBeNull();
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

  it("範囲選択で拾えるよう画面に選ぶ物の鍵を付け、続きのキャンバスでは Shift・⌘ で外を押しても選びを残す", () => {
    const handlers = setup({
      selected: [photo.id],
      keepSelectionOnModifier: true,
    });
    expect(screen.getByRole("button", { name: "画面 1" })).toHaveAttribute(
      "data-board-pick",
      `image:${photo.id}`,
    );
    const outside = screen.getByRole("button", { name: "板の外" });
    fireEvent.pointerDown(outside, { shiftKey: true });
    fireEvent.pointerDown(outside, { metaKey: true });
    expect(handlers.onClearSelection).not.toHaveBeenCalled();
    fireEvent.pointerDown(outside);
    expect(handlers.onClearSelection).toHaveBeenCalledTimes(1);
  });

  it("引きずると、拡大率で割った量だけ動かして送る", () => {
    const handlers = setup({ zoom: 2 });
    const card = screen.getByRole("button", { name: "画面 1" });
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(card, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(handlers.onMove).toHaveBeenCalledWith(photo.id, 150, 70);
    // 引きずっている間だけ、盤面に操作の列を隠してもらう。
    expect(handlers.onDraggingChange.mock.calls).toEqual([[true], [false]]);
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

  it("Delete で選んでいる画面を消す。操作の列は層に出さない", () => {
    const handlers = setup({ selected: [photo.id, code.id] });
    fireEvent.keyDown(screen.getByRole("button", { name: "画面 1" }), {
      key: "Delete",
    });
    expect(handlers.onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "消す" })).toBeNull();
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
  });

  it("選んでいない画面で Delete を押すと、前に選んだ画面ではなく押した画面を消す", () => {
    const handlers = setup({ selected: [photo.id] });
    fireEvent.keyDown(screen.getByRole("button", { name: "画面 2" }), {
      key: "Delete",
    });
    expect(handlers.onDelete).toHaveBeenCalledWith([code.id]);
  });

  it("引きずっている画面が消えたり層が外れたりしたら、引きずりを終えたと知らせる", () => {
    const onDraggingChange = vi.fn();
    const props = {
      srcOf: (id: string) => `/img/${id}`,
      codeTexts: {},
      selectedIds: new Set<string>(),
      getZoom: () => 1,
      onSelect: vi.fn(),
      onMove: vi.fn(),
      onDelete: vi.fn(),
      onOpen: vi.fn(),
      onClearSelection: vi.fn(),
      onDraggingChange,
    };
    const { rerender, unmount } = render(
      <BoardImageLayer images={[photo, code]} {...props} />,
    );
    const card = screen.getByRole("button", { name: "画面 1" });
    fireEvent.pointerDown(card, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(card, { pointerId: 1, clientX: 50, clientY: 0 });
    expect(onDraggingChange).toHaveBeenLastCalledWith(true);
    rerender(<BoardImageLayer images={[code]} {...props} />);
    expect(onDraggingChange).toHaveBeenLastCalledWith(false);

    onDraggingChange.mockClear();
    const other = screen.getByRole("button", { name: "画面 2" });
    fireEvent.pointerDown(other, { pointerId: 2, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(other, { pointerId: 2, clientX: 50, clientY: 0 });
    unmount();
    expect(onDraggingChange.mock.calls).toEqual([[true], [false]]);
  });

  it("投資を締め切った後は、発表した人が貼った画面に案の合計を出す", () => {
    setup({ investmentTotals: { [photo.id]: 12 } });
    expect(
      screen.getByRole("button", { name: "画面 1、投資の合計 $12" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$12")).toBeInTheDocument();
    // 結びつかない画面には出さない。
    expect(screen.getByRole("button", { name: "画面 2" })).toBeInTheDocument();
  });
});

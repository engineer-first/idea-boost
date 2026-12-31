import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CanvasBounds, CanvasCamera } from "./canvas-camera";
import type { LiveCamera } from "./live-camera";
import { type NoteSearchTarget, useNoteSearch } from "./use-note-search";

const HOME: CanvasCamera = { x: 5, y: 7, zoom: 0.4 };

function note(id: string, text: string, x = 0): NoteSearchTarget {
  return { id, text, bounds: { x, y: 0, width: 200, height: 150 } };
}

// 動かす先へすぐ着く盤面。手で動かしたことにするときは moveByHand を呼ぶ。
function setup(targets: NoteSearchTarget[]) {
  let camera = HOME;
  const listeners = new Set<() => void>();
  const show = (next: CanvasCamera) => {
    camera = next;
    for (const listener of listeners) listener();
  };
  const live: LiveCamera = {
    get: () => camera,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    toDisplayZoom: (zoom) => zoom,
  };
  const onFit = vi.fn((bounds: CanvasBounds) => {
    const next = { x: -bounds.x, y: -bounds.y, zoom: 0.75 };
    show(next);
    return next;
  });
  let flies = false;
  const onMove = vi.fn((next: CanvasCamera) => {
    if (!flies) show(next);
    return true;
  });
  const onActiveChange = vi.fn();
  const onJump = vi.fn();
  const onReveal = vi.fn();
  const initialProps = { open: true, targets, boardKey: "1-3" };
  const view = renderHook(
    (props: typeof initialProps) =>
      useNoteSearch({
        ...props,
        liveCamera: live,
        onFit,
        onMove,
        onActiveChange,
        onJump,
        onReveal,
      }),
    { initialProps },
  );
  return {
    ...view,
    initialProps,
    onFit,
    onMove,
    onJump,
    onReveal,
    onActiveChange,
    camera: () => camera,
    // 元の場所へ戻る動きを、着く前で止めておく。
    flySlowly: () => {
      flies = true;
    },
    arrive: () => act(() => show(HOME)),
    moveByHand: () => act(() => show({ ...camera, x: camera.x + 40 })),
    search: (query: string) => act(() => view.result.current.search(query)),
    step: (direction: 1 | -1) => act(() => view.result.current.step(direction)),
  };
}

const SEATS = [
  note("a", "席が足りない", 1000),
  note("b", "昼が高い", 2000),
  note("c", "席が遠い", 3000),
];

describe("useNoteSearch", () => {
  it("言葉を打つと最初の当たりへ動き、前後へ送ると端で折り返す", () => {
    const board = setup(SEATS);
    board.search("席");
    expect(board.result.current).toMatchObject({
      currentId: "a",
      position: 1,
      count: 2,
    });
    expect(board.camera().x).toBeCloseTo(-1000, -2);
    board.step(1);
    expect(board.result.current.currentId).toBe("c");
    board.step(1);
    expect(board.result.current.currentId).toBe("a");
    board.step(-1);
    expect(board.result.current.currentId).toBe("c");
  });

  it("当たりが無ければ、盤面も発表者へのフォローも動かさない", () => {
    const board = setup(SEATS);
    board.search("ペット");
    expect(board.result.current).toMatchObject({ currentId: null, count: 0 });
    expect(board.camera()).toEqual(HOME);
    expect(board.onJump).not.toHaveBeenCalled();
  });

  it("変換の途中の言葉が当たらなければ、前の当たりを残す", () => {
    const board = setup(SEATS);
    board.search("席");
    act(() => board.result.current.search("席ｇ", true));
    expect(board.result.current.count).toBe(2);
  });

  it("見ている当たりがほかの人に消されても盤面は動かさず、次へ送ると続きの当たりへ動く", () => {
    const board = setup(SEATS);
    board.search("席");
    const seen = board.camera();
    board.rerender({ ...board.initialProps, targets: SEATS.slice(1) });
    expect(board.result.current).toMatchObject({
      currentId: null,
      position: 0,
      count: 1,
    });
    expect(board.camera()).toEqual(seen);
    board.step(1);
    expect(board.result.current.currentId).toBe("c");
  });

  it("当たりがほかの人に動かされても盤面は追わない", () => {
    const board = setup(SEATS);
    board.search("席");
    const seen = board.camera();
    board.rerender({
      ...board.initialProps,
      targets: [note("a", "席が足りない", 9000), ...SEATS.slice(1)],
    });
    expect(board.result.current.currentId).toBe("a");
    expect(board.camera()).toEqual(seen);
  });

  it("たたんだ枝の中の当たりは、開いて場所が決まってから動く", () => {
    const hidden = { id: "a", text: "席が足りない", bounds: null };
    const board = setup([hidden]);
    board.search("席");
    expect(board.onReveal).toHaveBeenCalledWith("a");
    expect(board.camera()).toEqual(HOME);
    board.rerender({ ...board.initialProps, targets: SEATS.slice(0, 1) });
    expect(board.camera().x).toBeCloseTo(-1000, -2);
  });

  it("閉じるとその場に残り、元の場所へ戻すと検索前の位置と倍率に戻って、入口が消える", () => {
    const board = setup(SEATS);
    board.search("席");
    const seen = board.camera();
    board.rerender({ ...board.initialProps, open: false });
    expect(board.camera()).toEqual(seen);
    expect(board.result.current).toMatchObject({ canReturn: true, count: 0 });
    expect(board.onActiveChange).toHaveBeenLastCalledWith(true);
    act(() => board.result.current.returnHome());
    expect(board.camera()).toEqual(HOME);
    expect(board.result.current.canReturn).toBe(false);
    expect(board.onActiveChange).toHaveBeenLastCalledWith(false);
  });

  it("閉じた後に自分で盤面を動かしたら、元の場所の入口を片付ける", () => {
    const board = setup(SEATS);
    board.search("席");
    board.moveByHand();
    board.rerender({ ...board.initialProps, open: false });
    expect(board.result.current.canReturn).toBe(true);
    board.moveByHand();
    expect(board.result.current.canReturn).toBe(false);
    expect(board.onActiveChange).toHaveBeenLastCalledWith(false);
  });

  it("開いている間に自分で盤面を動かしたら知らせ、次の当たりへ送るとまた検索の動きになる", () => {
    const board = setup(SEATS);
    board.search("席");
    board.moveByHand();
    expect(board.onActiveChange).toHaveBeenLastCalledWith(false);
    board.step(1);
    expect(board.onActiveChange).toHaveBeenLastCalledWith(true);
  });

  it("戻る途中で止められたら、元の場所の入口をまた出す", () => {
    vi.useFakeTimers();
    try {
      const board = setup(SEATS);
      board.search("席");
      board.rerender({ ...board.initialProps, open: false });
      board.flySlowly();
      act(() => board.result.current.returnHome());
      expect(board.result.current.canReturn).toBe(false);
      act(() => vi.advanceTimersByTime(1500));
      expect(board.result.current.canReturn).toBe(true);
      // 元の場所へ近づく向きに動かしても、自分で動かしたと数える。
      board.moveByHand();
      expect(board.result.current.canReturn).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("戻る途中で開き直しても、次に探した後の「元の場所」が効く", () => {
    const board = setup(SEATS);
    board.search("席");
    board.rerender({ ...board.initialProps, open: false });
    board.flySlowly();
    act(() => board.result.current.returnHome());
    board.rerender({ ...board.initialProps, open: true });
    board.arrive();
    board.search("席");
    board.rerender({ ...board.initialProps, open: false });
    expect(board.result.current.canReturn).toBe(true);
    act(() => board.result.current.returnHome());
    expect(board.onMove).toHaveBeenLastCalledWith(HOME);
    expect(board.onMove).toHaveBeenCalledTimes(2);
  });

  it("一度も動かずに閉じたら、元の場所の入口を出さない", () => {
    const board = setup(SEATS);
    board.search("ペット");
    board.rerender({ ...board.initialProps, open: false });
    expect(board.result.current.canReturn).toBe(false);
    expect(board.onActiveChange).toHaveBeenLastCalledWith(false);
  });

  it("次のステップへ進んだら、前の盤面の位置へ戻す入口を残さない", () => {
    const board = setup(SEATS);
    board.search("席");
    board.rerender({ ...board.initialProps, open: false });
    board.rerender({ ...board.initialProps, open: false, boardKey: "1-4" });
    expect(board.result.current.canReturn).toBe(false);
  });
});

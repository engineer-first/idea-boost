import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasBounds, CanvasCamera } from "./canvas-camera";
import type { LiveCamera } from "./live-camera";
import { type NoteSearchTarget, useNoteSearch } from "./use-note-search";

const HOME: CanvasCamera = { x: 5, y: 7, zoom: 0.4 };

function note(id: string, text: string, x = 0): NoteSearchTarget {
  return { id, text, bounds: { x, y: 0, width: 200, height: 150 } };
}

// 動かす先へすぐ着く盤面。手で動かしたことにするときは moveByHand を呼ぶ。
function setup(
  targets: NoteSearchTarget[],
  onFindNear?: (query: string) => Promise<readonly string[]>,
) {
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
  const initialProps = {
    open: true,
    targets,
    boardKey: "1-3",
    followsPresenter: false,
  };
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
        onFindNear,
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

describe("意味の近い付箋", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // 返事を手で返す。頼んだ言葉は findNear の呼び出しで見る。
  function setupNear() {
    const answers: ((ids: readonly string[]) => void)[] = [];
    const findNear = vi.fn(
      (_query: string) =>
        new Promise<readonly string[]>((resolve) => answers.push(resolve)),
    );
    const board = setup(SEATS, findNear);
    return {
      ...board,
      findNear,
      stopTyping: () => act(() => vi.advanceTimersByTimeAsync(500)),
      answer: (index: number, ids: string[]) =>
        act(async () => answers[index](ids)),
    };
  }

  it("言葉で当たるときは頼まない", async () => {
    const board = setupNear();
    board.search("席");
    await board.stopTyping();
    expect(board.findNear).not.toHaveBeenCalled();
    expect(board.result.current).toMatchObject({ near: false, seeking: false });
  });

  it("当たらなければ打つ手が止まってから 1 回だけ頼み、近い順に出して最初の付箋へ動く", async () => {
    const board = setupNear();
    board.search("いす");
    await act(() => vi.advanceTimersByTimeAsync(400));
    board.search("椅子が無い");
    expect(board.result.current).toMatchObject({ seeking: true, count: 0 });
    await board.stopTyping();
    expect(board.findNear.mock.calls).toEqual([["椅子が無い"]]);
    expect(board.camera()).toEqual(HOME);

    await board.answer(0, ["c", "a"]);
    expect(board.result.current).toMatchObject({
      near: true,
      seeking: false,
      currentId: "c",
      position: 1,
      count: 2,
    });
    expect(board.camera().x).toBeCloseTo(-3000, -2);
    board.step(1);
    expect(board.result.current.currentId).toBe("a");

    board.rerender({ ...board.initialProps, open: false });
    expect(board.result.current).toMatchObject({
      near: false,
      canReturn: true,
    });
    act(() => board.result.current.returnHome());
    expect(board.camera()).toEqual(HOME);
  });

  it("変換の途中・消した後は頼まず、変換を始めたら前の頼みの結果も使わない", async () => {
    const board = setupNear();
    act(() => board.result.current.search("いｓ", true));
    board.search("");
    await board.stopTyping();
    expect(board.findNear).not.toHaveBeenCalled();
    board.search("椅子");
    await board.stopTyping();
    act(() => board.result.current.search("椅子ｇ", true));
    await board.answer(0, ["a"]);
    // 答えが出ていないので、「なし」にせず待っている印のままにする。
    expect(board.result.current).toMatchObject({ count: 0, seeking: true });
    expect(board.camera()).toEqual(HOME);
    board.search("椅子が無い");
    await board.stopTyping();
    await board.answer(1, []);
    expect(board.result.current).toMatchObject({ count: 0, seeking: false });
  });

  it("待つ間に発表者を追って盤面が動いても、近い付箋へ動く", async () => {
    const board = setupNear();
    board.rerender({ ...board.initialProps, followsPresenter: true });
    board.search("椅子");
    await board.stopTyping();
    board.moveByHand();
    await board.answer(0, ["a"]);
    expect(board.result.current.currentId).toBe("a");
    expect(board.camera().x).toBeCloseTo(-1000, -2);
  });

  it("頼む前に言葉の当たる付箋が足されたら、頼まない", async () => {
    const board = setupNear();
    board.search("椅子");
    board.rerender({
      ...board.initialProps,
      targets: [...SEATS, note("d", "椅子が無い", 4000)],
    });
    await board.stopTyping();
    expect(board.findNear).not.toHaveBeenCalled();
    expect(board.result.current).toMatchObject({ seeking: false, count: 1 });
  });

  it("別の言葉を打った後と閉じた後に届いた結果は使わない", async () => {
    const board = setupNear();
    board.search("椅子");
    await board.stopTyping();
    board.search("昼");
    await board.answer(0, ["a"]);
    expect(board.result.current).toMatchObject({ currentId: "b", count: 1 });
    board.search("椅子");
    await board.stopTyping();
    const seen = board.camera();
    board.rerender({ ...board.initialProps, open: false });
    await board.answer(1, ["a"]);
    expect(board.result.current).toMatchObject({ count: 0, seeking: false });
    expect(board.camera()).toEqual(seen);
  });

  it("待つ間に自分で盤面を動かしたら、結果だけを出して盤面は動かさない", async () => {
    const board = setupNear();
    board.search("椅子");
    await board.stopTyping();
    board.moveByHand();
    const seen = board.camera();
    await board.answer(0, ["a"]);
    expect(board.result.current).toMatchObject({ position: 0, count: 1 });
    expect(board.camera()).toEqual(seen);
    board.step(1);
    expect(board.result.current.currentId).toBe("a");
  });

  it("見つからなければ、言葉の検索の 0 件と同じにする", async () => {
    const board = setupNear();
    board.search("ペット");
    await board.stopTyping();
    // 手元に見えていない付箋の id は使わない。
    await board.answer(0, ["unknown"]);
    expect(board.result.current).toMatchObject({
      near: false,
      seeking: false,
      currentId: null,
      count: 0,
    });
    expect(board.camera()).toEqual(HOME);
    expect(board.onJump).not.toHaveBeenCalled();
  });

  it("出している間に言葉の当たる付箋が足されたら、言葉の当たりを出す", async () => {
    const board = setupNear();
    board.search("椅子");
    await board.stopTyping();
    await board.answer(0, ["a"]);
    const seen = board.camera();
    board.rerender({
      ...board.initialProps,
      targets: [...SEATS, note("d", "椅子が無い", 4000)],
    });
    expect(board.result.current).toMatchObject({ near: false, count: 1 });
    expect(board.camera()).toEqual(seen);
  });
});

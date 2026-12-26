import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSmoothPreviews,
  type MovePreviewPositions,
  type MovePreviewStore,
} from "./use-peer-note-moves";

const at = (x: number) => ({ x, y: 0 });

function testStore(own: string[] = []) {
  let positions: MovePreviewPositions = new Map();
  const listeners = new Set<() => void>();
  const store: MovePreviewStore = {
    get: () => positions,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isOwn: (noteId) => own.includes(noteId),
  };
  const set = (next: Record<string, number>) => {
    positions = new Map(Object.entries(next).map(([id, x]) => [id, at(x)]));
    for (const listener of listeners) listener();
  };
  return { store, set };
}

function setup(options: { own?: string[]; carry?: boolean } = {}) {
  const { store, set } = testStore(options.own);
  const smooth = createSmoothPreviews(store, () => options.carry ?? true);
  const confirm = (next: Record<string, number>) =>
    smooth.confirm(Object.entries(next).map(([id, x]) => ({ id, x, y: 0 })));
  confirm({ a: 0, b: 0, mine: 0 });
  const listener = vi.fn();
  smooth.subscribe(listener);
  const stop = smooth.start();
  const x = (id: string) => smooth.get().positions.get(id)?.x;
  return { smooth, set, confirm, listener, stop, x };
}
const frames = (count: number) => {
  for (let i = 0; i < count; i += 1) vi.advanceTimersToNextFrame();
};

describe("ほかの人が動かす付箋の、盤面に見せる位置", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 時計が 0 のままだと、最初のコマの時刻と区別が付かない。
    vi.advanceTimersByTime(1000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ほかの人の位置が 1 コマに何度届いても、次のコマで 1 回だけ知らせる", () => {
    const { set, listener } = setup();
    set({ a: 0, b: 0 });
    listener.mockClear();

    set({ a: 10, b: 0 });
    set({ a: 10, b: 10 });
    set({ a: 20, b: 10 });
    expect(listener).not.toHaveBeenCalled();

    vi.advanceTimersToNextFrame();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("掴まれた付箋は、今ある場所から動き始め、届いた位置に着く", () => {
    const { smooth, set, x } = setup();
    set({ a: 100 });
    expect(x("a")).toBe(0);
    expect([...smooth.get().peerMovingIds]).toEqual(["a"]);

    frames(1);
    expect(x("a")).toBeGreaterThan(0);
    expect(x("a")).toBeLessThan(100);
    frames(5);
    expect(x("a")).toBe(100);
  });

  it("離されて確定した付箋は、確定の位置へ飛ばずに着き、着いたら手を離す", () => {
    const { smooth, set, confirm, x } = setup();
    set({ a: 100 });
    frames(2);
    const before = x("a") ?? 0;

    confirm({ a: 140, b: 0, mine: 0 });
    set({});
    expect(x("a")).toBe(before);
    frames(1);
    expect(x("a")).toBeGreaterThan(before);
    expect(x("a")).toBeLessThan(140);

    frames(10);
    expect(x("a")).toBeUndefined();
    expect(smooth.get().peerMovingIds.size).toBe(0);
  });

  it("取り消された移動は運ばず、確定の位置に任せる", () => {
    const { set, listener, x } = setup();
    set({ a: 100 });
    frames(2);
    listener.mockClear();
    set({});
    expect(listener).toHaveBeenCalledTimes(1);
    expect(x("a")).toBeUndefined();
  });

  it("離した付箋が着く前に別の移動が確定したら、そちらに任せる", () => {
    const { set, confirm, x } = setup();
    set({ a: 100 });
    confirm({ a: 100, b: 0, mine: 0 });
    set({});
    frames(1);
    confirm({ a: -300, b: 0, mine: 0 });
    expect(x("a")).toBeUndefined();
  });

  it("離した後に別の所へ移った付箋をまた掴むと、今ある場所から動き始める", () => {
    const { set, confirm, x } = setup();
    set({ a: 100 });
    frames(2);
    confirm({ a: 140, b: 0, mine: 0 });
    set({});
    frames(10);
    confirm({ a: -300, b: 0, mine: 0 });

    set({ a: -300 });
    frames(1);
    expect(x("a")).toBe(-300);
  });

  it("自動で並べる部屋では、離された付箋を運ばない", () => {
    const { set, confirm, x } = setup({ carry: false });
    set({ a: 100 });
    frames(2);
    confirm({ a: 140, b: 0, mine: 0 });
    set({});
    expect(x("a")).toBeUndefined();
  });

  it("本人が動かしている付箋は、つながずにすぐ知らせる", () => {
    const { set, listener, smooth, x } = setup({ own: ["mine"] });
    set({ mine: 0, a: 0 });
    listener.mockClear();

    set({ mine: 10, a: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(x("mine")).toBe(10);
    expect(smooth.get().peerMovingIds.has("mine")).toBe(false);
  });

  it("本人とほかの人が同じコマで動いたら、1 回だけ知らせる", () => {
    const { store, set } = testStore(["mine"]);
    const smooth = createSmoothPreviews(store);
    smooth.confirm([
      { id: "a", x: 0, y: 0 },
      { id: "mine", x: 0, y: 0 },
    ]);
    const stop = smooth.start();
    set({ mine: 0, a: 100 });
    // 本人の動きは、次のコマで知らせる予定で待っている。
    let waiting = true;
    store.flush = () => {
      if (waiting) set({ mine: 50, a: 100 });
      waiting = false;
    };
    const listener = vi.fn();
    smooth.subscribe(listener);

    frames(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(smooth.get().positions.get("mine")?.x).toBe(50);
    expect(smooth.get().positions.get("a")?.x).toBeGreaterThan(0);
    stop();
  });

  it("購読をやめた後は、待っていた知らせも出さない", () => {
    const { set, listener, stop } = setup();
    set({ a: 0 });
    set({ a: 10 });
    listener.mockClear();
    stop();
    frames(3);
    expect(listener).not.toHaveBeenCalled();
  });
});

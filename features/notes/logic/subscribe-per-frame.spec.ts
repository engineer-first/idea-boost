import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type MovePreviewPositions,
  type MovePreviewStore,
  subscribePerFrame,
} from "./use-peer-note-moves";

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
    positions = new Map(
      Object.entries(next).map(([id, x]) => [id, { x, y: 0 }]),
    );
    for (const listener of listeners) listener();
  };
  return { store, set };
}

describe("subscribePerFrame", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ほかの人の位置が 1 コマに何度届いても、次のコマで 1 回だけ知らせる", () => {
    const { store, set } = testStore();
    set({ a: 0, b: 0 });
    const listener = vi.fn();
    subscribePerFrame(store, listener);

    set({ a: 10, b: 0 });
    set({ a: 10, b: 10 });
    set({ a: 20, b: 10 });
    expect(listener).not.toHaveBeenCalled();

    vi.advanceTimersToNextFrame();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get().get("a")).toEqual({ x: 20, y: 0 });
  });

  it("動き始めと終わりはすぐ知らせ、待っていた知らせを重ねない", () => {
    const { store, set } = testStore();
    const listener = vi.fn();
    subscribePerFrame(store, listener);

    set({ a: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
    set({ a: 10 });
    set({});
    expect(listener).toHaveBeenCalledTimes(2);

    vi.advanceTimersToNextFrame();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("本人が動かしている付箋はすぐ知らせる", () => {
    const { store, set } = testStore(["mine"]);
    set({ mine: 0, a: 0 });
    const listener = vi.fn();
    subscribePerFrame(store, listener);

    set({ mine: 10, a: 0 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("購読をやめた後は、待っていた知らせも出さない", () => {
    const { store, set } = testStore();
    set({ a: 0 });
    const listener = vi.fn();
    const stop = subscribePerFrame(store, listener);

    set({ a: 10 });
    stop();
    vi.advanceTimersToNextFrame();
    expect(listener).not.toHaveBeenCalled();
  });
});

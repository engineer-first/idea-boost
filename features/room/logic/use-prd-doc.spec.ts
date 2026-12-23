import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { LAZY_MODULE_RETRY_MS } from "./lazy-module";
import {
  PRD_DOC_UNREACHABLE_MS,
  type PrdDocConnection,
  prdDocRuntime,
  usePrdDoc,
} from "./use-prd-doc";

// 部品（yjs と接続）は使うときに読む。ここでは読み終えた後の動きを確かめ、読む前は最後の 3 つで確かめる。
beforeAll(async () => {
  await prdDocRuntime.load();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type Listeners = {
  sync: ((synced: boolean) => void)[];
  status: ((status: "connected" | "connecting" | "disconnected") => void)[];
  closed: ((code: number) => void)[];
};

// WebsocketProvider の代わり。サーバーから届いたことにする操作だけを持つ。
function fakeConnection() {
  const created: {
    doc: Y.Doc;
    connection: PrdDocConnection;
    listeners: Listeners;
    destroyed: boolean;
  }[] = [];
  const connect = (doc: Y.Doc): PrdDocConnection => {
    const listeners: Listeners = { sync: [], status: [], closed: [] };
    const entry = {
      doc,
      listeners,
      destroyed: false,
      connection: {
        awareness: new Awareness(doc),
        onSync: (listener) => listeners.sync.push(listener),
        onStatus: (listener) => listeners.status.push(listener),
        onClosed: (listener) => listeners.closed.push(listener),
        destroy: () => {
          entry.destroyed = true;
        },
      } satisfies PrdDocConnection,
    };
    created.push(entry);
    return entry.connection;
  };
  return { connect, created };
}

it("同期が終わるまでは読み込み中、終わったら書ける。切れたら知らせ、つながり直したら戻る", () => {
  const fake = fakeConnection();
  const { result } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  expect(result.current.status).toBe("connecting");
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  act(() => {
    for (const listener of entry.listeners.sync) listener(true);
  });
  expect(result.current.status).toBe("synced");
  expect(result.current.doc).toBe(entry.doc);
  act(() => {
    for (const listener of entry.listeners.status) listener("disconnected");
  });
  expect(result.current.status).toBe("offline");
  act(() => {
    for (const listener of entry.listeners.status) listener("connected");
    for (const listener of entry.listeners.sync) listener(true);
  });
  expect(result.current.status).toBe("synced");
});

it("サーバーが閉じたら（期限・権限）書けないことを返し、画面を離れたら接続を閉じる", () => {
  const fake = fakeConnection();
  const { result, unmount } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  act(() => {
    for (const listener of entry.listeners.sync) listener(true);
    for (const listener of entry.listeners.closed) listener(4401);
  });
  expect(result.current.status).toBe("closed");
  unmount();
  expect(fake.created.every((item) => item.destroyed)).toBe(true);
});

it("ほかの人のカーソルに、サーバーが付けた付箋の色を当て、いま書いている人として返す", () => {
  const fake = fakeConnection();
  const { result } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  const awareness = entry.connection.awareness;
  act(() => {
    // サーバーから届いた相手の状態（名前と色 ID はサーバーが付ける）。
    awareness.states.set(42, {
      user: { name: "Guest", colorId: "blue" },
      reading: true,
    });
    awareness.meta.set(42, { clock: 1, lastUpdated: Date.now() });
    awareness.emit("change", [
      { added: [42], updated: [], removed: [] },
      "remote",
    ]);
  });
  expect(awareness.getStates().get(42)).toMatchObject({
    user: {
      name: "Guest",
      color: NOTE_COLOR_STYLES.blue.accentColor,
      colorLight: NOTE_COLOR_STYLES.blue.backgroundColor,
    },
  });
  expect(result.current.peers).toEqual([
    { clientId: 42, name: "Guest", colorId: "blue" },
  ]);
});

function remote(
  awareness: Awareness,
  clientId: number,
  state: Record<string, unknown>,
) {
  awareness.states.set(clientId, state);
  awareness.meta.set(clientId, { clock: 1, lastUpdated: Date.now() });
  awareness.emit("change", [
    { added: [clientId], updated: [], removed: [] },
    "remote",
  ]);
}

it("PRD を開いている人と打っている人だけを返し、盤面にいるだけの人（札を見ているだけ）は返さない", () => {
  const fake = fakeConnection();
  const { result } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  const awareness = entry.connection.awareness;
  act(() => {
    remote(awareness, 41, { user: { name: "盤面だけ", colorId: "pink" } });
    remote(awareness, 42, {
      user: { name: "開いた人", colorId: "blue" },
      reading: true,
    });
    remote(awareness, 43, {
      user: { name: "札で打つ人", colorId: "green" },
      cursor: { anchor: null, head: null },
    });
    remote(awareness, 44, {
      user: { name: "閉じた人", colorId: "orange" },
      reading: false,
    });
  });
  expect(result.current.peers.map((peer) => peer.name)).toEqual([
    "開いた人",
    "札で打つ人",
  ]);
});

it("開いているかを自分の状態に載せて配り、開き方が変わっても文書はつなぎ直さない", () => {
  const fake = fakeConnection();
  const { rerender } = renderHook(
    ({ reading }: { reading: boolean }) =>
      usePrdDoc("room-1", { connect: fake.connect, reading }),
    { initialProps: { reading: false } },
  );
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  const awareness = entry.connection.awareness;
  expect(awareness.getLocalState()).toMatchObject({ reading: false });
  rerender({ reading: true });
  expect(awareness.getLocalState()).toMatchObject({ reading: true });
  expect(fake.created).toHaveLength(1);
});

it("横の欄・全画面で打ってから盤面に戻すと、残ったカーソルも外し、閉じた後に名札が残らない", () => {
  const fake = fakeConnection();
  const { rerender } = renderHook(
    ({ reading }: { reading: boolean }) =>
      usePrdDoc("room-1", { connect: fake.connect, reading }),
    { initialProps: { reading: true } },
  );
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  const awareness = entry.connection.awareness;
  // 入力欄は、フォーカスが外れてもカーソルを消さない。
  awareness.setLocalStateField("cursor", { anchor: {}, head: {} });
  rerender({ reading: false });
  expect(awareness.getLocalState()).toMatchObject({
    reading: false,
    cursor: null,
  });
});

it("開き方を渡さないとき（成果の AI と PRD の画面）は、開いている人として配る", () => {
  const fake = fakeConnection();
  renderHook(() => usePrdDoc("room-1", { connect: fake.connect }));
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  expect(entry.connection.awareness.getLocalState()).toMatchObject({
    reading: true,
  });
});

it("部品が届くまでは読み込み中のままつながず、届いたらつなぐ", async () => {
  const runtime = await prdDocRuntime.load();
  vi.spyOn(prdDocRuntime, "loaded").mockReturnValue(null);
  let arrive = (_: typeof runtime) => {};
  vi.spyOn(prdDocRuntime, "load").mockReturnValue(
    new Promise((resolve) => {
      arrive = resolve;
    }),
  );
  const fake = fakeConnection();
  const { result } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  expect(result.current).toMatchObject({ status: "connecting", doc: null });
  expect(fake.created).toHaveLength(0);
  await act(async () => arrive(runtime));
  expect(fake.created).toHaveLength(1);
  expect(result.current.doc).toBe(fake.created[0]?.doc);
});

it("部品を読めないとつながらないと知らせ、間をあけて読み直し、読めたらつなぐ", async () => {
  const runtime = await prdDocRuntime.load();
  vi.useFakeTimers();
  vi.spyOn(prdDocRuntime, "loaded").mockReturnValue(null);
  const load = vi
    .spyOn(prdDocRuntime, "load")
    .mockRejectedValueOnce(new Error("ChunkLoadError"))
    .mockRejectedValueOnce(new Error("ChunkLoadError"))
    .mockResolvedValue(runtime);
  const fake = fakeConnection();
  const { result } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(result.current.status).toBe("unreachable");
  await act(() => vi.advanceTimersByTimeAsync(LAZY_MODULE_RETRY_MS));
  expect(load).toHaveBeenCalledTimes(2);
  expect(result.current.status).toBe("unreachable");
  await act(() => vi.advanceTimersByTimeAsync(LAZY_MODULE_RETRY_MS * 2));
  expect(load).toHaveBeenCalledTimes(3);
  const [entry] = fake.created;
  if (!entry) throw new Error("つないでいません");
  act(() => {
    for (const listener of entry.listeners.sync) listener(true);
  });
  expect(result.current.status).toBe("synced");
});

it("部品がしばらく届かないとつながらないと知らせ、画面を離れたら後から届いてもつながない", async () => {
  const runtime = await prdDocRuntime.load();
  vi.useFakeTimers();
  vi.spyOn(prdDocRuntime, "loaded").mockReturnValue(null);
  let arrive = (_: typeof runtime) => {};
  vi.spyOn(prdDocRuntime, "load").mockReturnValue(
    new Promise((resolve) => {
      arrive = resolve;
    }),
  );
  const fake = fakeConnection();
  const { result, unmount } = renderHook(() =>
    usePrdDoc("room-1", { connect: fake.connect }),
  );
  await act(() => vi.advanceTimersByTimeAsync(PRD_DOC_UNREACHABLE_MS));
  expect(result.current.status).toBe("unreachable");
  unmount();
  await act(async () => arrive(runtime));
  expect(fake.created).toHaveLength(0);
});

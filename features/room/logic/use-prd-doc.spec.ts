import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { type PrdDocConnection, usePrdDoc } from "./use-prd-doc";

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
    awareness.states.set(42, { user: { name: "Guest", colorId: "blue" } });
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

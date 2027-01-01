// room-client の契約:
// - ClientMessage を JSON で送信し、受信を ServerMessage として parse して通知する
// - 予期しない切断では指数バックオフで自動再接続する（再接続後は snapshot が
//   届いて状態が復元されるのが RoomDO 側の契約）
// - close() 後は再接続しない
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRoomClient,
  discardEarlyRoomSockets,
  openRoomSocketEarly,
  renameEarlyRoomSocket,
} from "@/lib/room-client/room-client";

type Listener = (event: {
  data?: unknown;
  code?: number;
  reason?: string;
}) => void;

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  readyState = 0; // CONNECTING
  sent: string[] = [];
  private listeners = new Map<string, Listener[]>();

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((item) => item !== listener),
    );
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3; // CLOSED
    this.emit("close", { code: 1000 });
  }

  // --- テスト用のシミュレーション ---
  simulateOpen(): void {
    this.readyState = 1; // OPEN
    this.emit("open", {});
  }

  simulateMessage(data: string): void {
    this.emit("message", { data });
  }

  simulateUnexpectedClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 1006 });
  }

  simulateAuthRequiredClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4002, reason: "authentication required" });
  }

  simulateLeftRoomClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4000, reason: "left the room" });
  }

  simulateRemovedClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4000, reason: "removed from the room" });
  }

  simulateDisbandedClose(): void {
    this.readyState = 3;
    this.emit("close", { code: 4001, reason: "room disbanded" });
  }

  private emit(
    type: string,
    event: { data?: unknown; code?: number; reason?: string },
  ): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

function latestSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error("no socket created");
  return socket;
}

const factory = (url: string) => new FakeWebSocket(url) as unknown as WebSocket;

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(1);
});

afterEach(() => {
  discardEarlyRoomSockets();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createRoomClient", () => {
  it("指定した URL へ接続する", () => {
    const client = createRoomClient({
      url: "ws://test/api/rooms/x/ws",
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(latestSocket().url).toBe("ws://test/api/rooms/x/ws");
    client.close();
  });

  it("接続後に送った ClientMessage が JSON で送信される", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();

    client.send({ type: "note:create" });

    expect(latestSocket().sent).toEqual([
      JSON.stringify({ type: "note:create" }),
    ]);
    client.close();
  });

  it("未接続のうちは send しても例外にならず、送信もされない", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });

    expect(() => client.send({ type: "note:create" })).not.toThrow();
    expect(latestSocket().sent).toEqual([]);
    client.close();
  });

  it("受信したサーバーメッセージが parse されてコールバックへ届く", () => {
    const received: unknown[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: (message) => received.push(message),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();

    latestSocket().simulateMessage(
      JSON.stringify({
        type: "note:deleted",
        noteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    );

    expect(received).toEqual([
      {
        type: "note:deleted",
        noteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
    ]);
    client.close();
  });

  it("名前付きカーソルを受信し、再接続時に古い位置を再送しない", () => {
    const received: unknown[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: (message) => received.push(message),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();
    client.send({ type: "cursor:update", x: 10, y: 20 });
    latestSocket().simulateMessage(
      JSON.stringify({
        type: "cursor:updated",
        cursor: {
          userId: "22222222-2222-4222-8222-222222222222",
          name: "Taro",
          color: "green",
          x: 30,
          y: 40,
          draggingNoteId: null,
        },
      }),
    );
    expect(received).toEqual([
      expect.objectContaining({ type: "cursor:updated" }),
    ]);

    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(1_000);
    latestSocket().simulateOpen();
    expect(latestSocket().sent).toEqual([]);
    client.close();
  });

  it("スキーマに合わない受信データはコールバックに渡さない", () => {
    const received: unknown[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: (message) => received.push(message),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();

    latestSocket().simulateMessage("garbage");
    latestSocket().simulateMessage(JSON.stringify({ type: "unknown" }));
    latestSocket().simulateMessage(
      JSON.stringify({
        type: "reaction:received",
        id: "11111111-1111-4111-8111-111111111111",
        senderId: "22222222-2222-4222-8222-222222222222",
        kind: "future-reaction",
        phaseRevision: 3,
      }),
    );

    expect(received).toEqual([]);
    latestSocket().simulateMessage(
      JSON.stringify({
        type: "note:deleted",
        noteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      }),
    );
    expect(received).toEqual([
      {
        type: "note:deleted",
        noteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      },
    ]);
    client.close();
  });

  it("予期しない切断のあと、時間経過で自動的に再接続する", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();
    expect(FakeWebSocket.instances).toHaveLength(1);

    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(1000);

    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("個人退出の close（code 4000）では再接続せず ended を通知する", () => {
    const statuses: string[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      onStatusChange: (s) => statuses.push(s),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();
    latestSocket().simulateLeftRoomClose();
    vi.advanceTimersByTime(10_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses).toContain("ended");
    expect(statuses).not.toContain("closed");
    client.close();
  });

  it("ほかの参加者に外された close では再接続せず removed を通知する", () => {
    const statuses: string[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      onStatusChange: (s) => statuses.push(s),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();
    latestSocket().simulateRemovedClose();
    vi.advanceTimersByTime(10_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses).toContain("removed");
    expect(statuses).not.toContain("ended");
    expect(statuses).not.toContain("closed");
    client.close();
  });

  it("解散の close（code 4001）では再接続せず disbanded を通知する", () => {
    const statuses: string[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      onStatusChange: (s) => statuses.push(s),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();
    latestSocket().simulateDisbandedClose();
    vi.advanceTimersByTime(10_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses).toContain("ended");
    expect(statuses).not.toContain("closed");
    client.close();
  });

  it("再接続の間隔は指数的に伸びる", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });

    // 1回目の切断 → 1秒後に再接続
    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(999);
    expect(FakeWebSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(2);

    // 2回目の切断 → 2秒後に再接続
    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(1999);
    expect(FakeWebSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeWebSocket.instances).toHaveLength(3);

    client.close();
  });

  it("接続が確立するとバックオフはリセットされる", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });

    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(1000);
    latestSocket().simulateOpen();

    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(3);

    client.close();
  });

  it("接続ライフサイクルを onStatusChange で通知する", () => {
    // UI が「接続中 / 接続済み / 切断（再接続待ち）」を表示するための通知。
    const statuses: string[] = [];
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
      onStatusChange: (status) => statuses.push(status),
    });
    expect(statuses).toEqual(["connecting"]);

    latestSocket().simulateOpen();
    expect(statuses).toEqual(["connecting", "open"]);

    latestSocket().simulateUnexpectedClose();
    expect(statuses).toEqual(["connecting", "open", "closed"]);

    // 再接続の試行開始も connecting として通知される。
    vi.advanceTimersByTime(1000);
    expect(statuses).toEqual(["connecting", "open", "closed", "connecting"]);

    client.close();
  });

  it("close() 後は再接続しない", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();

    client.close();
    vi.advanceTimersByTime(60_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("再接続待ちの間に close() すると再接続はキャンセルされる", () => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
    });
    latestSocket().simulateUnexpectedClose();

    client.close();
    vi.advanceTimersByTime(60_000);

    expect(FakeWebSocket.instances).toHaveLength(1);
  });
});

it("jitterを注入でき、指数待ち時間の半分から上限までに分散する", () => {
  const client = createRoomClient({
    url: "ws://test",
    onMessage: () => {},
    webSocketFactory: factory,
    random: () => 0,
  });
  latestSocket().simulateUnexpectedClose();
  vi.advanceTimersByTime(499);
  expect(FakeWebSocket.instances).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(FakeWebSocket.instances).toHaveLength(2);
  client.close();
});
it("offline中の接続とtimerを止め、onlineで一度だけ再開しcloseでlistenerを解除する", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  const client = createRoomClient({
    url: "ws://test",
    onMessage: () => {},
    webSocketFactory: factory,
  });
  expect(FakeWebSocket.instances).toHaveLength(0);
  vi.advanceTimersByTime(60000);
  expect(FakeWebSocket.instances).toHaveLength(0);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  window.dispatchEvent(new Event("online"));
  window.dispatchEvent(new Event("online"));
  expect(FakeWebSocket.instances).toHaveLength(1);
  client.close();
  window.dispatchEvent(new Event("online"));
  expect(FakeWebSocket.instances).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([0, 1])(
  "jitter %sの連続失敗でも待ち時間は8秒以内に収まる",
  (random) => {
    const client = createRoomClient({
      url: "ws://test",
      onMessage: () => {},
      webSocketFactory: factory,
      random: () => random,
    });
    for (const ceiling of [1000, 2000, 4000, 8000, 8000, 8000]) {
      const count = FakeWebSocket.instances.length;
      latestSocket().simulateUnexpectedClose();
      const delay = ceiling * (0.5 + random * 0.5);
      vi.advanceTimersByTime(delay - 1);
      expect(FakeWebSocket.instances).toHaveLength(count);
      vi.advanceTimersByTime(1);
      expect(FakeWebSocket.instances).toHaveLength(count + 1);
    }
    client.close();
    expect(vi.getTimerCount()).toBe(0);
  },
);
it("offlineで既存socketを閉じ、古いopen/message/closeは配送せずonlineで新接続だけを使う", () => {
  const messages = vi.fn();
  const statuses = vi.fn();
  const client = createRoomClient({
    url: "ws://test",
    onMessage: messages,
    onStatusChange: statuses,
    webSocketFactory: factory,
  });
  const stale = latestSocket();
  stale.simulateOpen();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  window.dispatchEvent(new Event("offline"));
  expect(stale.readyState).toBe(3);
  const count = statuses.mock.calls.length;
  stale.simulateOpen();
  stale.simulateUnexpectedClose();
  stale.simulateMessage(
    JSON.stringify({
      type: "note:deleted",
      noteId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    }),
  );
  expect(statuses).toHaveBeenCalledTimes(count);
  expect(messages).not.toHaveBeenCalled();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  window.dispatchEvent(new Event("online"));
  expect(FakeWebSocket.instances).toHaveLength(2);
  client.close();
  expect(vi.getTimerCount()).toBe(0);
});

it("認証期限のcloseは再接続・送信を止め、auth-requiredを通知する", () => {
  vi.useFakeTimers();
  const status = vi.fn();
  const client = createRoomClient({
    url: "ws://test",
    onMessage: vi.fn(),
    onStatusChange: status,
    webSocketFactory: (url) => new FakeWebSocket(url) as unknown as WebSocket,
  });
  const ws = FakeWebSocket.instances.at(-1);
  if (!ws) throw new Error("socket missing");
  ws.simulateOpen();
  ws.simulateAuthRequiredClose();
  expect(status).toHaveBeenLastCalledWith("auth-required");
  expect(client.send({ type: "cursor:leave" })).toBe(false);
  const count = FakeWebSocket.instances.length;
  vi.runAllTimers();
  expect(FakeWebSocket.instances).toHaveLength(count);
  client.close();
  vi.useRealTimers();
});

// 画面を移る前に張り始めた接続を、移った先の画面が引き継ぐ（握手と画面の描画を並べる）。
describe("先に張った接続の引き継ぎ", () => {
  const url = "ws://test/api/rooms/early/ws";
  const deleted = (id: string) => ({
    type: "note:deleted",
    noteId: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${id}`,
  });

  it("新しく張らずに引き継ぎ、待つ間に届いた知らせを順に渡してから open を続ける", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));
    early.simulateMessage(JSON.stringify(deleted("2")));

    const received: unknown[] = [];
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => received.push(message),
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    vi.advanceTimersByTime(0);

    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses).toEqual(["connecting", "open"]);
    expect(received).toEqual([deleted("1"), deleted("2")]);

    early.simulateMessage(JSON.stringify(deleted("3")));
    expect(received).toEqual([deleted("1"), deleted("2"), deleted("3")]);
    client.send({ type: "note:create" });
    expect(early.sent).toEqual([JSON.stringify({ type: "note:create" })]);
    client.close();
  });

  // 画面の mount の途中で状態が届くと、後から走る初期化に上書きされる。ふつうの接続と同じく後で渡す。
  it("引き継いだその場では知らせを渡さず、次の順番で渡す", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));

    const received: unknown[] = [];
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => received.push(message),
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    expect(statuses).toEqual(["connecting"]);
    expect(received).toEqual([]);

    vi.advanceTimersByTime(0);
    expect(statuses).toEqual(["connecting", "open"]);
    expect(received).toEqual([deleted("1")]);
    client.close();
  });

  it("引き継いでから渡すまでの間に届いた知らせも、順を保って渡す", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));

    const received: unknown[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => received.push(message),
      webSocketFactory: factory,
    });
    early.simulateMessage(JSON.stringify(deleted("2")));
    expect(received).toEqual([]);

    vi.advanceTimersByTime(0);
    expect(received).toEqual([deleted("1"), deleted("2")]);
    client.close();
  });

  it("握手の途中で引き継いだら、開いたときに open を知らせる", () => {
    openRoomSocketEarly(url, factory);
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: () => {},
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    vi.advanceTimersByTime(0);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(statuses).toEqual(["connecting"]);
    latestSocket().simulateOpen();
    expect(statuses).toEqual(["connecting", "open"]);
    client.close();
  });

  it("引き継いでから渡すまでの間に開いたら、open を 1 回だけ知らせる", () => {
    openRoomSocketEarly(url, factory);
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: () => {},
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    latestSocket().simulateOpen();
    expect(statuses).toEqual(["connecting"]);
    vi.advanceTimersByTime(0);
    expect(statuses).toEqual(["connecting", "open"]);
    client.close();
  });

  it("引き継いだ接続が切れたら、ふつうに張り直す", () => {
    openRoomSocketEarly(url, factory);
    latestSocket().simulateOpen();
    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    vi.advanceTimersByTime(0);
    latestSocket().simulateUnexpectedClose();
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("引き継いでから渡すまでの間に切れたら、届いていた分は渡さず、切れたと知らせて張り直す", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));

    const received: unknown[] = [];
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => received.push(message),
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    early.simulateUnexpectedClose();
    vi.advanceTimersByTime(0);
    expect(statuses).toEqual(["connecting", "closed"]);
    expect(received).toEqual([]);

    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("渡す前に close() したら、何も渡さず接続を閉じる", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));

    const received: unknown[] = [];
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => received.push(message),
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    client.close();
    vi.advanceTimersByTime(1000);
    expect(early.readyState).toBe(3);
    expect(statuses).toEqual(["connecting"]);
    expect(received).toEqual([]);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("引き継ぐ前に切れた接続は使わず、新しく張る", () => {
    openRoomSocketEarly(url, factory);
    latestSocket().simulateUnexpectedClose();
    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("別の URL の接続は引き継がない", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    const client = createRoomClient({
      url: "ws://test/api/rooms/other/ws",
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
    // 後始末：引き継がれなかった接続は、時間が来たら閉じる。
    vi.advanceTimersByTime(15_000);
    expect(early.readyState).toBe(3);
  });

  it("引き継がれないまま時間が過ぎたら閉じ、後から来た画面は新しく張る", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    vi.advanceTimersByTime(15_000);
    expect(early.readyState).toBe(3);
    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("同じ URL を続けて先に張っても、接続は 1 本だけ", () => {
    openRoomSocketEarly(url, factory);
    openRoomSocketEarly(url, factory);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  // サーバーの時計との差（タイマーの残り時間）は、届いた時刻で測る。
  it("ためた知らせには届いた時刻を、その後の知らせには今の時刻を添えて渡す", () => {
    vi.setSystemTime(new Date("2026-12-15T10:00:00+09:00"));
    const arrivedAt = Date.now();
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));
    vi.advanceTimersByTime(3_000);

    const received: Array<[unknown, number]> = [];
    const client = createRoomClient({
      url,
      onMessage: (message, receivedAt) => received.push([message, receivedAt]),
      webSocketFactory: factory,
    });
    vi.advanceTimersByTime(0);
    early.simulateMessage(JSON.stringify(deleted("2")));

    expect(received).toEqual([
      [deleted("1"), arrivedAt],
      [deleted("2"), arrivedAt + 3_000],
    ]);
    client.close();
  });

  it("引き継ぐ前にオフラインになったら、その接続は捨てる", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    window.dispatchEvent(new Event("offline"));
    expect(early.readyState).toBe(3);

    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("引き継ぐのは画面が最初に張るときだけ。張り直しは、別の画面のために先に張った接続を使わない", () => {
    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    const own = latestSocket();
    own.simulateOpen();
    // 開始待ちが開いている間に、盤面のための接続を先に張る。
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();

    own.simulateUnexpectedClose();
    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(3);
    expect(early.readyState).toBe(1);
    client.close();
  });

  it("渡す前に入り直しが必要と切れたら、張り直さず auth-required を知らせる", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    const statuses: string[] = [];
    createRoomClient({
      url,
      onMessage: () => {},
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    early.simulateAuthRequiredClose();
    vi.advanceTimersByTime(0);
    expect(statuses).toEqual(["connecting", "auth-required"]);
    vi.advanceTimersByTime(60_000);
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("open の知らせの中で close() されたら、ためた知らせは渡さない", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));
    const received: unknown[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => received.push(message),
      onStatusChange: (status) => {
        if (status === "open") client.close();
      },
      webSocketFactory: factory,
    });
    vi.advanceTimersByTime(0);
    expect(received).toEqual([]);
    expect(early.readyState).toBe(3);
  });

  it("ためた知らせの 1 つで受け手が失敗しても、残りは渡す", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));
    early.simulateMessage(JSON.stringify(deleted("2")));
    const received: unknown[] = [];
    const client = createRoomClient({
      url,
      onMessage: (message) => {
        if (received.push(message) === 1) throw new Error("受け手の失敗");
      },
      webSocketFactory: factory,
    });
    const reported = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.advanceTimersByTime(0);
    expect(received).toEqual([deleted("1"), deleted("2")]);
    expect(reported).toHaveBeenCalledOnce();
    reported.mockRestore();
    client.close();
  });

  it("ためる知らせが多すぎたら、その接続は捨てて、後から来た画面は新しく張る", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    early.simulateOpen();
    for (let index = 0; index <= 1_000; index++)
      early.simulateMessage(JSON.stringify(deleted("1")));
    expect(early.readyState).toBe(3);

    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });

  it("作成と並べて張った接続を、できたルームの接続として引き継ぎ、付け替えた後に切れたら新しく張る", () => {
    const creating = "ws://test/api/room-creations/request/ws";
    openRoomSocketEarly(creating, factory);
    const early = latestSocket();
    renameEarlyRoomSocket(creating, url);
    early.simulateOpen();
    early.simulateMessage(JSON.stringify(deleted("1")));
    // 移る直前に同じルームへ張ろうとしても、2 本目は張らない。
    openRoomSocketEarly(url, factory);
    const received: unknown[] = [];
    const options = {
      url,
      onMessage: (message: unknown) => received.push(message),
      webSocketFactory: factory,
    };
    const client = createRoomClient(options);
    vi.advanceTimersByTime(0);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(received).toEqual([deleted("1")]);
    client.close();

    openRoomSocketEarly(creating, factory);
    const broken = latestSocket();
    renameEarlyRoomSocket(creating, url);
    broken.simulateUnexpectedClose();
    const next = createRoomClient(options);
    expect(latestSocket()).not.toBe(broken);
    next.close();
  });

  it("引き継いだ接続が一度もつながらずに切れたら、待たずにすぐ新しく張り、その後の失敗は間を空ける", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    const statuses: string[] = [];
    const client = createRoomClient({
      url,
      onMessage: () => {},
      onStatusChange: (status) => statuses.push(status),
      webSocketFactory: factory,
    });
    vi.advanceTimersByTime(0);
    early.simulateUnexpectedClose();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(statuses).toEqual(["connecting", "connecting"]);
    latestSocket().simulateUnexpectedClose();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(statuses.at(-1)).toBe("closed");
    client.close();
  });

  it("付け替える先にもう接続があれば、作成と並べて張ったほうを閉じる", () => {
    const creating = "ws://test/api/room-creations/request/ws";
    openRoomSocketEarly(url, factory);
    const kept = latestSocket();
    openRoomSocketEarly(creating, factory);
    const extra = latestSocket();
    renameEarlyRoomSocket(creating, url);
    expect(extra.readyState).toBe(3);
    expect(kept.readyState).toBe(0);
  });

  it("URL を指定して捨てると、その接続だけを閉じる", () => {
    const other = "ws://test/api/rooms/other/ws";
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    openRoomSocketEarly(other, factory);
    const kept = latestSocket();
    discardEarlyRoomSockets(url);
    expect(early.readyState).toBe(3);
    expect(kept.readyState).toBe(0);
  });

  it("捨てると、引き継がれていない接続を閉じ、後から来た画面は新しく張る", () => {
    openRoomSocketEarly(url, factory);
    const early = latestSocket();
    discardEarlyRoomSockets();
    expect(early.readyState).toBe(3);
    const client = createRoomClient({
      url,
      onMessage: () => {},
      webSocketFactory: factory,
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    client.close();
  });
});

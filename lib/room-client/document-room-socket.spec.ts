import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { documentRoomSocketScript } from "./document-room-socket";
import { createRoomClient, discardEarlyRoomSockets } from "./room-client";
import { roomWebSocketUrl } from "./ws-url";

const ROOM = "33333333-3333-4333-8333-333333333333";
const sockets: FakeSocket[] = [];
class FakeSocket extends EventTarget {
  readyState = 0;
  constructor(readonly url: string) {
    super();
    sockets.push(this);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event("open"));
  }
  receive(message: unknown) {
    this.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(message) }),
    );
  }
}
const deleted = (id: number) => ({
  type: "note:deleted",
  noteId: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${id}`,
});
// HTML に入った script と同じく、window の上で動かす。
const run = (script: string) => new Function(script)();

beforeEach(() => {
  sockets.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
});
afterEach(() => {
  discardEarlyRoomSockets();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("HTML の script が張るルームの接続", () => {
  it("画面のクライアントが同じ接続を引き継ぎ、先に届いた知らせから順に受け取る", () => {
    run(documentRoomSocketScript(ROOM));
    sockets[0]?.open();
    sockets[0]?.receive(deleted(1));
    const received: unknown[] = [];
    const client = createRoomClient({
      url: roomWebSocketUrl(ROOM),
      onMessage: (message) => received.push(message),
    });
    vi.advanceTimersByTime(0);
    sockets[0]?.receive(deleted(2));
    expect(sockets).toHaveLength(1);
    expect(received).toEqual([deleted(1), deleted(2)]);
    // 引き継いだ後は、script の期限で閉じない。
    vi.advanceTimersByTime(60_000);
    expect(sockets[0]?.readyState).toBe(1);
    client.close();
  });

  it("接続先は、画面が使う URL と同じになる", () => {
    for (const base of ["", "http://localhost:8787", "https://api.test"]) {
      run(documentRoomSocketScript(ROOM, base));
      expect(sockets.at(-1)?.url).toBe(
        roomWebSocketUrl(ROOM, { base, origin: window.location.origin }),
      );
    }
  });

  it("別のルームの画面には渡さない", () => {
    run(documentRoomSocketScript(ROOM));
    const other = roomWebSocketUrl("44444444-4444-4444-8444-444444444444");
    const client = createRoomClient({ url: other, onMessage: () => {} });
    expect(sockets.map(({ url }) => url)).toEqual([
      roomWebSocketUrl(ROOM),
      other,
    ]);
    client.close();
  });

  it("引き継がれないまま時間が過ぎたら閉じる", () => {
    run(documentRoomSocketScript(ROOM));
    vi.advanceTimersByTime(15_000);
    expect(sockets[0]?.readyState).toBe(3);
    expect(window.__roomSocket).toBeUndefined();
  });

  it("オフラインになったら閉じ、画面に引き継がせない", () => {
    run(documentRoomSocketScript(ROOM));
    window.dispatchEvent(new Event("offline"));
    expect(sockets[0]?.readyState).toBe(3);
    expect(window.__roomSocket).toBeUndefined();
  });

  it("知らせをためすぎたら閉じる", () => {
    run(documentRoomSocketScript(ROOM));
    for (let i = 0; i <= 1_000; i++) sockets[0]?.receive(deleted(1));
    expect(sockets[0]?.readyState).toBe(3);
    expect(window.__roomSocket).toBeUndefined();
  });

  it("本人が替わるときの破棄で閉じる", () => {
    run(documentRoomSocketScript(ROOM));
    discardEarlyRoomSockets();
    expect(sockets[0]?.readyState).toBe(3);
  });

  it("引き継ぐ前に切れていたら、画面が張り直す", () => {
    run(documentRoomSocketScript(ROOM));
    sockets[0]?.close();
    const client = createRoomClient({
      url: roomWebSocketUrl(ROOM),
      onMessage: () => {},
    });
    expect(sockets).toHaveLength(2);
    client.close();
  });

  it("値から script を閉じられない", () => {
    expect(documentRoomSocketScript("</script><b>")).not.toContain("<");
  });
});

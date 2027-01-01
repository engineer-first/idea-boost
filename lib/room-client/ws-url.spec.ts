import { describe, expect, it } from "vitest";
import {
  PRD_DOC_ROOM_NAME,
  prdDocServerUrl,
  roomCreationWebSocketUrl,
  roomWebSocketUrl,
} from "@/lib/room-client/ws-url";

const ROOM_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("roomWebSocketUrl", () => {
  it("http のベースURLは ws に変換される", () => {
    expect(roomWebSocketUrl(ROOM_ID, { base: "http://localhost:8787" })).toBe(
      `ws://localhost:8787/api/rooms/${ROOM_ID}/ws`,
    );
  });

  it("https のベースURLは wss に変換される", () => {
    expect(roomWebSocketUrl(ROOM_ID, { base: "https://api.example.com" })).toBe(
      `wss://api.example.com/api/rooms/${ROOM_ID}/ws`,
    );
  });

  it("ws:// のベースURLはそのまま使われる", () => {
    expect(roomWebSocketUrl(ROOM_ID, { base: "ws://localhost:8787" })).toBe(
      `ws://localhost:8787/api/rooms/${ROOM_ID}/ws`,
    );
  });

  it("ベースURL未設定なら現在のオリジン（同一オリジン配備）を使う", () => {
    expect(
      roomWebSocketUrl(ROOM_ID, {
        base: "",
        origin: "https://idea-boost.example",
      }),
    ).toBe(`wss://idea-boost.example/api/rooms/${ROOM_ID}/ws`);
  });
});

describe("roomCreationWebSocketUrl", () => {
  it("作成要求の ID で、作っている最中のルームへの接続先を返す", () => {
    expect(
      roomCreationWebSocketUrl(ROOM_ID, { base: "https://api.example.com" }),
    ).toBe(`wss://api.example.com/api/room-creations/${ROOM_ID}/ws`);
  });
});

describe("prdDocServerUrl", () => {
  it("成果の PRD の接続の頭を返し、y-websocket が部屋名を足すと /prd/ws になる", () => {
    const head = prdDocServerUrl(ROOM_ID, { base: "https://api.example.com" });
    expect(head).toBe(
      `wss://api.example.com/api/completed-rooms/${ROOM_ID}/prd`,
    );
    expect(`${head}/${PRD_DOC_ROOM_NAME}`).toBe(
      `wss://api.example.com/api/completed-rooms/${ROOM_ID}/prd/ws`,
    );
  });

  it("ベースURL未設定なら現在のオリジンを使う", () => {
    expect(
      prdDocServerUrl(ROOM_ID, { base: "", origin: "http://localhost:3000" }),
    ).toBe(`ws://localhost:3000/api/completed-rooms/${ROOM_ID}/prd`);
  });
});

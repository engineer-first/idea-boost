// 触れる画面案の直しを、届くまで手元に重ね、断られたら今の形に戻し、自分の操作だけを元に戻す。
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { applyTouchOps, readTouchText } from "@/contracts/touch-screen-ops";
import { useTouchScreens } from "./use-touch-screens";

const cardId = "61111111-1111-4111-8111-111111111111";
function setup(connected = true) {
  const sent: Extract<ClientMessage, { type: "touch-screen:edit" }>[] = [];
  const send = vi.fn((message: ClientMessage) => {
    if (message.type === "touch-screen:edit") sent.push(message);
    return true;
  });
  const { result } = renderHook(() => useTouchScreens({ connected, send }));
  const receive = (message: unknown) =>
    act(() => {
      result.current.applyMessage(message as ServerMessage);
    });
  receive({
    type: "snapshot",
    touchScreens: [{ cardId, revision: 0, pages: touchPagesFixture() }],
  });
  const controls = () => {
    const found = result.current.controlsOf(cardId);
    if (!found) throw new Error("画面案がありません");
    return found;
  };
  const text = (key: string) => readTouchText(controls().pages, key);
  /** サーバーが全部の操作を順に当てて配った形。 */
  const confirm = (revision: number, operationId?: string) => {
    const pages = sent.reduce(
      (now, message) => applyTouchOps(now, message.ops)?.pages ?? now,
      touchPagesFixture(),
    );
    receive({
      type: "touch-screen:updated",
      operationId,
      screen: { cardId, revision, pages },
    });
  };
  return { sent, send, receive, controls, text, confirm };
}

describe("触れる画面案の直し", () => {
  it("送った直しは届く前から見え、断られたら今の形に戻り、元に戻す物にも残らない", () => {
    const { sent, receive, controls } = setup();
    act(() => void controls().edit([{ op: "remove", partId: "c1" }]));
    expect(controls().pages[0]?.parts).toHaveLength(3);
    expect(controls().canUndo).toBe(true);
    receive({
      type: "error",
      code: "content-conflict",
      message: "",
      operationId: sent[0]?.operationId,
    });
    expect(controls().pages[0]?.parts).toHaveLength(4);
    expect(controls().canUndo).toBe(false);
  });

  it("書いている間の送信は、元に戻すと 1 回で書く前の文に戻る", () => {
    const { controls, text } = setup();
    act(() => {
      controls().write("h1", "今");
      controls().write("h1", "今の気分");
      controls().finishWriting("h1", "今日の気分は？", "今の気分");
    });
    expect(text("h1")).toBe("今の気分");
    act(() => controls().undo());
    expect(text("h1")).toBe("今日の気分は？");
    expect(controls().canUndo).toBe(false);
  });

  it("自分の後にほかの人が直した文は元に戻さず、その前の自分の操作を戻す", () => {
    const { controls, text, receive } = setup();
    act(() => {
      controls().edit([{ op: "set", key: "b1", text: "行こう" }]);
      controls().edit([{ op: "set", key: "h1", text: "私の文" }]);
    });
    const pages = applyTouchOps(touchPagesFixture(), [
      { op: "set", key: "b1", text: "行こう" },
      { op: "set", key: "h1", text: "ほかの人の文" },
    ])?.pages;
    receive({
      type: "snapshot",
      touchScreens: [{ cardId, revision: 3, pages }],
    });
    act(() => controls().undo());
    expect(text("h1")).toBe("ほかの人の文");
    expect(text("b1")).toBe("みんなに見せて、歩き出そう。");
  });

  it("遅れて届いた古い形で、新しい形を戻さない", () => {
    const { controls, text, confirm, receive, sent } = setup();
    act(() => void controls().edit([{ op: "set", key: "h1", text: "新しい" }]));
    confirm(2, sent[0]?.operationId);
    receive({
      type: "touch-screen:updated",
      screen: { cardId, revision: 1, pages: touchPagesFixture() },
    });
    expect(text("h1")).toBe("新しい");
  });

  it("つながっていない間は送らず、画面も変えない", () => {
    const { controls, send, text } = setup(false);
    act(() => {
      expect(controls().write("h1", "送れない")).toBe(false);
    });
    expect(send).not.toHaveBeenCalled();
    expect(text("h1")).toBe("今日の気分は？");
  });
});

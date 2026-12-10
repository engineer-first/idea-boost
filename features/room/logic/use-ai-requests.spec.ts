import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiRequest, AiRequestsState } from "@/contracts/ai-requests";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useAiRequests } from "./use-ai-requests";

const ID = "66666666-6666-4666-8666-666666666666";

function stitch(overrides: Partial<AiRequest> = {}): AiRequest {
  return {
    kind: "stitch-prompt",
    id: ID,
    status: "waiting",
    message: "もっと短く",
    before: "前の文",
    after: null,
    reply: null,
    createdAt: 1,
    ...overrides,
  } as AiRequest;
}

function snapshot(aiRequests?: AiRequestsState): ServerMessage {
  return { type: "snapshot", aiRequests } as unknown as ServerMessage;
}

function setup() {
  const send = vi.fn((_message: ClientMessage) => true);
  const onAnswered = vi.fn();
  const hook = renderHook(() =>
    useAiRequests({ connected: true, send, onAnswered }),
  );
  return { send, onAnswered, hook };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("自分の AI への依頼の状態", () => {
  it("続きのルームのフリーボードでなければ（スナップショットに無ければ）使えない", () => {
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(snapshot());
    });
    expect(hook.result.current.available).toBe(false);
  });

  it("待ち受けの残りの長さが過ぎたら「つながっていない」に戻る", () => {
    const { hook } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ requests: [], listeningForMs: 30_000 }),
      );
    });
    expect(hook.result.current.available).toBe(true);
    expect(hook.result.current.listening).toBe(true);
    act(() => {
      vi.advanceTimersByTime(30_001);
    });
    expect(hook.result.current.listening).toBe(false);
  });

  it("頼むと今の下書きを添えて送り、届いた依頼の状態を出す", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ requests: [], listeningForMs: 60_000 }),
      );
    });
    act(() => {
      hook.result.current.ask({
        kind: "stitch-prompt",
        message: "もっと短く",
        draft: "前の文",
      });
    });
    expect(send).toHaveBeenCalledWith({
      type: "ai-request:create",
      request: {
        kind: "stitch-prompt",
        message: "もっと短く",
        draft: "前の文",
      },
    });
    act(() => {
      hook.result.current.applyMessage({
        type: "ai-requests:updated",
        state: { requests: [stitch()], listeningForMs: 60_000 },
      });
    });
    expect(hook.result.current.requests).toEqual([stitch()]);
    expect(hook.result.current.pending("stitch-prompt")).toEqual(stitch());
  });

  it("答えが届いたときだけ一度知らせ、入り直しで同じ答えを知らせ直さない", () => {
    const { hook, onAnswered } = setup();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ requests: [stitch()], listeningForMs: 60_000 }),
      );
    });
    const answered = stitch({
      status: "answered",
      after: "整えた文",
      reply: "短くしました",
    });
    act(() => {
      hook.result.current.applyMessage({
        type: "ai-requests:updated",
        state: { requests: [answered], listeningForMs: 60_000 },
      });
    });
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(onAnswered).toHaveBeenCalledWith(answered);
    expect(hook.result.current.pending("stitch-prompt")).toBeNull();
    act(() => {
      hook.result.current.applyMessage(
        snapshot({ requests: [answered], listeningForMs: 60_000 }),
      );
    });
    expect(onAnswered).toHaveBeenCalledTimes(1);
  });

  it("やめると取り消しを送る", () => {
    const { hook, send } = setup();
    act(() => {
      hook.result.current.cancel(ID);
    });
    expect(send).toHaveBeenCalledWith({ type: "ai-request:cancel", id: ID });
  });
});

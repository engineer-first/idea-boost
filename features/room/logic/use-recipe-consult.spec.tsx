import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeConsultState } from "@/contracts/recipe-consult";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useRecipeConsult } from "./use-recipe-consult";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

function snapshot(recipeConsult?: RecipeConsultState): ServerMessage {
  return {
    type: "snapshot",
    notes: [],
    members: [],
    phase: { kind: "lobby" },
    phaseRevision: 0,
    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: 0,
    ...(recipeConsult === undefined ? {} : { recipeConsult }),
  };
}

const consultation = {
  scene: "授業",
  cards: [{ recipeId: "quick" as const, reason: "1コマで", axisLabels: null }],
};

function setup() {
  const send = vi.fn((_message: ClientMessage) => true);
  const hook = renderHook(() =>
    useRecipeConsult({ connected: true, blocked: false, send }),
  );
  return { send, ...hook };
}

beforeEach(() => {
  vi.useRealTimers();
  captureAnalyticsEvent.mockClear();
});

describe("開始待ちで AI に流れを相談する", () => {
  it("相談を扱えないサーバーや AI を使えない環境では欄を出さない", () => {
    const { result } = setup();
    act(() => {
      result.current.applyMessage(snapshot());
    });
    expect(result.current.state).toBeNull();
  });

  it("場面を送って返事を待ち、全員に届いた結果を出す", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(
        snapshot({ remaining: 2, consultations: [] }),
      );
    });
    act(() => result.current.consult("  授業 "));
    const sent = send.mock.calls[0][0];
    expect(sent).toMatchObject({ type: "room:recipe-consult", scene: "授業" });
    expect(result.current.pending).toBe(true);
    expect(result.current.disabled).toBe(true);
    act(() => {
      result.current.applyMessage({
        type: "room:recipe-consulted",
        recipeConsult: { remaining: 1, consultations: [consultation] },
        operationId: "operationId" in sent ? String(sent.operationId) : "",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.state).toEqual({
      remaining: 1,
      consultations: [consultation],
    });
    // 押した回数と成功を数える。場面の文は送らない。
    expect(captureAnalyticsEvent.mock.calls).toEqual([
      ["ai_requested", { feature: "recipe-consult" }],
      ["ai_finished", { feature: "recipe-consult", result: "success" }],
    ]);
  });

  it("ほかの人の相談の結果も出し、自分の返事待ちは続ける", () => {
    const { result } = setup();
    act(() => {
      result.current.applyMessage(
        snapshot({ remaining: 2, consultations: [] }),
      );
    });
    act(() => result.current.consult("授業"));
    act(() => {
      result.current.applyMessage({
        type: "room:recipe-consulted",
        recipeConsult: { remaining: 1, consultations: [consultation] },
        operationId: "99999999-9999-4999-8999-999999999999",
      });
    });
    expect(result.current.state?.consultations).toHaveLength(1);
    expect(result.current.pending).toBe(true);
  });

  it("断られたり 30 秒返事が来なかったりしたら、見本から選ぶよう知らせる", () => {
    vi.useFakeTimers();
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(
        snapshot({ remaining: 2, consultations: [] }),
      );
    });
    act(() => result.current.consult("授業"));
    const sent = send.mock.calls[0][0];
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "x",
        operationId: "operationId" in sent ? String(sent.operationId) : "",
      });
    });
    expect(result.current.failed).toBe(true);
    expect(result.current.pending).toBe(false);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "recipe-consult",
      result: "failed",
      reason: "rejected",
    });

    act(() => result.current.consult("授業"));
    act(() => vi.advanceTimersByTime(30_000));
    expect(result.current.failed).toBe(true);
    expect(result.current.pending).toBe(false);
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "recipe-consult",
      result: "failed",
      reason: "timeout",
    });
  });

  it("失敗の知らせの直後に届いた自分の相談の残り回数は、失敗のまま回数だけ更新する", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(
        snapshot({ remaining: 2, consultations: [] }),
      );
    });
    act(() => result.current.consult("授業"));
    const sent = send.mock.calls[0][0];
    const operationId = "operationId" in sent ? String(sent.operationId) : "";
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "x",
        operationId,
      });
      result.current.applyMessage({
        type: "room:recipe-consulted",
        recipeConsult: { remaining: 1, consultations: [] },
        operationId,
      });
    });
    expect(result.current.failed).toBe(true);
    expect(result.current.state?.remaining).toBe(1);
  });

  it("残りが 0 回なら相談できない", () => {
    const { result, send } = setup();
    act(() => {
      result.current.applyMessage(
        snapshot({ remaining: 0, consultations: [] }),
      );
    });
    expect(result.current.disabled).toBe(true);
    act(() => result.current.consult("授業"));
    expect(send).not.toHaveBeenCalled();
  });
});

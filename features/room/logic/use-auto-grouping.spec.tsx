import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RoomPhase } from "@/contracts/phase";
import type {
  ClientMessage,
  ProtocolGroup,
  ProtocolNote,
} from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { useAutoGrouping } from "./use-auto-grouping";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const STEP_1_3: RoomPhase = { kind: "step", phase: 1, step: 3 };
const STEP_1_4: RoomPhase = { kind: "step", phase: 1, step: 4 };
const notes = ["a", "b", "c"].map((id) =>
  buildNote({ id, content: `付箋 ${id}`, visibility: "shared" }),
);

function setup(
  initial: {
    phase?: RoomPhase;
    notes?: ProtocolNote[];
    connected?: boolean;
    groups?: ProtocolGroup[];
  } = {},
) {
  const send = vi.fn<(message: ClientMessage) => boolean | undefined>();
  let counter = 0;
  const hook = renderHook(
    (props) =>
      useAutoGrouping({
        send,
        createId: () => `op-${++counter}`,
        phaseRevision: 7,
        groups: initial.groups ?? [],
        ...props,
      }),
    {
      initialProps: {
        phase: initial.phase ?? STEP_1_3,
        notes: initial.notes ?? notes,
        connected: initial.connected ?? true,
      },
    },
  );
  return { ...hook, send };
}

describe("AI でグループ分けのボタン", () => {
  it("1-3 に来て接続していれば、準備の要求を1回だけ送る", () => {
    const { send, rerender } = setup({ connected: false });
    expect(send).not.toHaveBeenCalled();
    rerender({ phase: STEP_1_3, notes, connected: true });
    rerender({ phase: STEP_1_3, notes: [...notes], connected: true });
    expect(send.mock.calls).toEqual([[{ type: "group:auto:prepare" }]]);
  });

  it("並べ替えて問いのフェーズに置いたグループ化でも、準備を頼み、ボタンを出す", () => {
    const { send, result } = setup({
      phase: {
        kind: "step",
        phase: 2,
        step: 3,
        stepKind: "group",
        stepId: "xg2",
      },
    });
    expect(result.current.visible).toBe(true);
    expect(send.mock.calls).toEqual([[{ type: "group:auto:prepare" }]]);
  });

  it("つなぎ直したら準備の要求を送り直す（計算はサーバーが重ねない）", () => {
    const { send, rerender } = setup();
    rerender({ phase: STEP_1_3, notes, connected: false });
    rerender({ phase: STEP_1_3, notes, connected: true });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("1-3 以外や、文のある共有付箋が3枚未満なら出さず、要求も送らない", () => {
    const other = setup({ phase: STEP_1_4 });
    expect(other.result.current.visible).toBe(false);
    expect(other.send).not.toHaveBeenCalled();
    const few = setup({ notes: notes.slice(0, 2) });
    expect(few.result.current.visible).toBe(false);
    expect(few.send).not.toHaveBeenCalled();
  });

  it("サーバーの状態をボタンに出す", () => {
    const { result } = setup();
    expect(result.current.status).toBe("idle");
    act(() => {
      result.current.applyMessage({
        type: "group:auto:state",
        status: "computing",
      });
    });
    expect(result.current.status).toBe("computing");
    act(() => {
      result.current.applyMessage({
        type: "group:auto:state",
        status: "unavailable",
        reason: "disabled",
      });
    });
    expect(result.current.status).toBe("unavailable");
    expect(result.current.disabled).toBe(true);
  });

  it("押すと当てはめを送り、結果が届くまで二重に送らない", () => {
    const { result, send } = setup();
    send.mockClear();
    act(() => result.current.apply());
    act(() => result.current.apply());
    expect(send.mock.calls).toEqual([
      [
        {
          type: "group:auto:apply",
          operationId: "op-1",
          expectedPhaseRevision: 7,
        },
      ],
    ]);
    expect(result.current.pending).toBe(true);
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "accepted",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.failure).toBeNull();
  });

  it("自分の当てはめが通ったときだけ、全体を表示する合図を進める", () => {
    const { result } = setup();
    expect(result.current.appliedCount).toBe(0);
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "someone-else",
        status: "accepted",
      });
    });
    expect(result.current.appliedCount).toBe(0);
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "accepted",
      });
    });
    expect(result.current.appliedCount).toBe(1);
  });

  it("断られたときは、全体を表示する合図を進めない", () => {
    const { result } = setup();
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "rejected",
        reason: "だめ",
      });
    });
    expect(result.current.appliedCount).toBe(0);
  });

  it("断られたら理由を返し、もう一度押せる", () => {
    const { result } = setup();
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-1",
        status: "rejected",
        reason: "AI でグループに分けられませんでした。",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.failure).toEqual({
      operationId: "op-1",
      message: "AI でグループに分けられませんでした。",
    });
    expect(result.current.disabled).toBe(false);
  });

  it("操作の前に断られた（error）ときも、待ちを解いて理由を返す", () => {
    const { result } = setup();
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "今はこの操作を行えません。",
        operationId: "op-1",
      });
    });
    expect(result.current.pending).toBe(false);
    expect(result.current.failure?.message).toBe("今はこの操作を行えません。");
  });

  it("押すと案を頼んでカードを開き、届いた案を付箋の文と一緒に出す。付箋はまだ動かさない", () => {
    const { result, send } = setup();
    send.mockClear();
    act(() => result.current.preview());
    act(() => result.current.preview());
    expect(send.mock.calls).toEqual([
      [
        {
          type: "group:auto:preview",
          operationId: "op-1",
          expectedPhaseRevision: 7,
        },
      ],
    ]);
    expect(result.current.open).toBe(true);
    expect(result.current.previewing).toBe(true);
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [
          { name: "まとめ", noteIds: ["a", "c", "unknown"] },
          // 今の画面で 1 枚しか残らないグループは、当てはめでも作られないので出さない。
          { name: "ひとつ", noteIds: ["b", "gone"] },
        ],
      });
    });
    expect(result.current.previewing).toBe(false);
    expect(result.current.proposal).toEqual({
      groups: [
        {
          name: "まとめ",
          notes: [
            { id: "a", content: "付箋 a" },
            { id: "c", content: "付箋 c" },
          ],
        },
      ],
    });
    expect(result.current.pending).toBe(false);
  });

  it("ほかの操作 ID の案は使わない", () => {
    const { result } = setup();
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "someone-else",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    expect(result.current.proposal).toBeNull();
  });

  it("案を出せないときは理由をカードに出す", () => {
    const { result } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [],
        reason: "failed",
      });
    });
    expect(result.current.proposal).toBeNull();
    expect(result.current.proposalError).toBe("failed");
  });

  it("「これにする」が通ったらカードを閉じる", () => {
    const { result } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-2",
        status: "accepted",
      });
    });
    expect(result.current.open).toBe(false);
  });

  it("「これにする」が断られたら、古い案のカードを閉じて消す（開き直すと頼み直す）", () => {
    const { result, send } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    act(() => result.current.apply());
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-2",
        status: "rejected",
        reason: "付箋が変わったため、案と合いません。",
      });
    });
    expect(result.current.open).toBe(false);
    expect(result.current.proposal).toBeNull();
    send.mockClear();
    act(() => result.current.preview());
    expect(send.mock.calls[0][0].type).toBe("group:auto:preview");
  });

  it("閉じても、開き直せば同じ案をもう一度頼める", () => {
    const { result, send } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    act(() => result.current.close());
    expect(result.current.open).toBe(false);
    send.mockClear();
    act(() => result.current.preview());
    expect(result.current.open).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("案の要求が前段で断られたら（error）、待ちを解いて理由を出し、もう一度頼める", () => {
    const { result, send } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "今はこの操作を行えません。",
        operationId: "op-1",
      });
    });
    expect(result.current.previewing).toBe(false);
    expect(result.current.proposalError).toBe("not-now");
    send.mockClear();
    act(() => result.current.preview());
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("つなぎ直し（snapshot）ではカードを閉じ、遅れて届いた古い案は使わない", () => {
    const { result } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({ type: "snapshot" } as never);
    });
    expect(result.current.open).toBe(false);
    expect(result.current.previewing).toBe(false);
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    expect(result.current.proposal).toBeNull();
  });

  it("付箋が減ってボタンが消えたら、カードも閉じる", () => {
    const { result, rerender } = setup();
    act(() => result.current.preview());
    rerender({ phase: STEP_1_3, notes: notes.slice(0, 2), connected: true });
    expect(result.current.open).toBe(false);
  });

  it("1-3 を離れたらカードを閉じる", () => {
    const { result, rerender } = setup();
    act(() => result.current.preview());
    rerender({ phase: STEP_1_4, notes, connected: true });
    expect(result.current.open).toBe(false);
    expect(result.current.previewing).toBe(false);
  });

  it("送れなかったら押せる状態に戻す", () => {
    const { result, send } = setup();
    send.mockReturnValue(false);
    act(() => result.current.apply());
    expect(result.current.pending).toBe(false);
  });
});

describe("useAutoGrouping の計測", () => {
  it("案を開く・「これにする」を押した回数と、成功・失敗を種類だけで数える", () => {
    captureAnalyticsEvent.mockClear();
    const { result } = setup();
    act(() => result.current.preview());
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_requested", {
      feature: "grouping-preview",
    });
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "grouping-preview",
      result: "success",
    });
    act(() => result.current.apply());
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_requested", {
      feature: "grouping-apply",
    });
    act(() => {
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "op-2",
        status: "rejected",
        reason: "付箋が変わったため、案と合いません。",
      });
    });
    // 断られた理由の文は送らない。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "grouping-apply",
      result: "failed",
    });
  });

  it("案を出せなかったときは、理由の種類を添えて失敗を数える", () => {
    captureAnalyticsEvent.mockClear();
    const { result } = setup();
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [],
        reason: "failed",
      });
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "grouping-preview",
      result: "failed",
      reason: "failed",
    });
  });
  it("送れなかった・返事を待つ間につなぎ直したときも、失敗として数える", () => {
    captureAnalyticsEvent.mockClear();
    const { result, send } = setup();
    send.mockReturnValueOnce(false);
    act(() => result.current.preview());
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "grouping-preview",
      result: "failed",
      reason: "not-sent",
    });
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "snapshot",
        phaseRevision: 7,
        notes,
        members: [],
        phase: STEP_1_3,
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 0,
      });
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_finished", {
      feature: "grouping-preview",
      result: "failed",
      reason: "disconnected",
    });
  });
});

describe("返事を待つ間に離れたときの計測", () => {
  const failed = (feature: string, reason: string) => [
    "ai_finished",
    { feature, result: "failed", reason },
  ];
  it("待つ間に画面を閉じた（外れた）ら closed で失敗を数え、2 度は数えない", () => {
    captureAnalyticsEvent.mockClear();
    const { result, unmount } = setup();
    act(() => result.current.preview());
    act(() => result.current.apply());
    unmount();
    const finished = captureAnalyticsEvent.mock.calls.filter(
      ([event]) => event === "ai_finished",
    );
    expect(finished).toEqual([
      failed("grouping-preview", "closed"),
      failed("grouping-apply", "closed"),
    ]);
  });

  it("待つ間にタブを閉じた（pagehide）ら closed で数え、後から返事が来ても数え直さない", () => {
    captureAnalyticsEvent.mockClear();
    const { result, unmount } = setup();
    act(() => result.current.preview());
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    unmount();
    const finished = captureAnalyticsEvent.mock.calls.filter(
      ([event]) => event === "ai_finished",
    );
    expect(finished).toEqual([failed("grouping-preview", "closed")]);
  });

  it("待つ間にステップが進んだら left で数える", () => {
    captureAnalyticsEvent.mockClear();
    const { result, rerender } = setup();
    act(() => result.current.preview());
    rerender({ phase: STEP_1_4, notes, connected: true });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      ...failed("grouping-preview", "left"),
    );
  });

  it("待つ間に分け方を変えて頼み直したら、前の頼みを replaced で数える", () => {
    captureAnalyticsEvent.mockClear();
    const fourNotes = ["a", "b", "c", "d"].map((id) =>
      buildNote({ id, content: `付箋 ${id}`, visibility: "shared" }),
    );
    const { result } = setup({ phase: { kind: "free" }, notes: fourNotes });
    act(() => result.current.preview());
    act(() => result.current.changeStyle("broad"));
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      ...failed("grouping-preview", "replaced"),
    );
  });
});

describe("フリーボードの AI でグループ分け", () => {
  const FREE: RoomPhase = { kind: "free" };
  const four = ["a", "b", "c", "d"].map((id) =>
    buildNote({ id, content: `付箋 ${id}`, visibility: "shared" }),
  );
  const group = (noteIds: string[]): ProtocolGroup => ({
    id: "g",
    name: "手のグループ",
    noteIds,
    createdAt: "2026-12-09T00:00:00.000Z",
    updatedAt: "2026-12-09T00:00:00.000Z",
  });

  it("入っただけでは準備の要求を送らない（押したときに初めて計算する）", () => {
    const { result, send } = setup({ phase: FREE, notes: four });
    expect(result.current.visible).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it("手で作ったグループの付箋は数えず、残りが3枚未満なら出さない", () => {
    const { result } = setup({
      phase: FREE,
      notes: four,
      groups: [group(["a", "b"])],
    });
    expect(result.current.visible).toBe(false);
  });

  it("分け方を変えるとその分け方の案を頼み、「これにする」も同じ分け方で送る", () => {
    captureAnalyticsEvent.mockClear();
    const { result, send } = setup({ phase: FREE, notes: four });
    expect(result.current.style).toBe("similar");
    act(() => result.current.preview());
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-1",
        groups: [{ name: "まとめ", noteIds: ["a", "b"] }],
      });
    });
    act(() => result.current.changeStyle("broad"));
    expect(result.current.style).toBe("broad");
    expect(send.mock.calls.at(-1)?.[0]).toEqual({
      type: "group:auto:preview",
      operationId: "op-2",
      expectedPhaseRevision: 7,
      style: "broad",
    });
    // 頼み直している間は、前の分け方の案を出さない。
    expect(result.current.proposal).toBeNull();
    act(() => {
      result.current.applyMessage({
        type: "group:auto:proposal",
        operationId: "op-2",
        style: "broad",
        groups: [{ name: "全部", noteIds: ["a", "b", "c", "d"] }],
      });
    });
    expect(result.current.proposal?.groups.map((g) => g.name)).toEqual([
      "全部",
    ]);
    act(() => result.current.apply());
    expect(send.mock.calls.at(-1)?.[0]).toEqual({
      type: "group:auto:apply",
      operationId: "op-3",
      expectedPhaseRevision: 7,
      style: "broad",
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_requested", {
      feature: "grouping-preview",
      board: "free",
      style: "broad",
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("ai_requested", {
      feature: "grouping-apply",
      board: "free",
      style: "broad",
    });
  });
});

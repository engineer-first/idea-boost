import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MoveReceipt } from "@/contracts/room-protocol";
import { buildGroup, buildNote } from "@/contracts/room-protocol.fixture";
import { useMoveHistory } from "./use-move-history";

const receipt = (id: string, from: number, to: number): MoveReceipt => ({
  operationId: id,
  phaseRevision: 1,
  coordinateSpace: "canvas",
  before: [
    {
      noteId: "note",
      positionRevision: from,
      visibilityRevision: 0,
      x: from,
      y: 0,
    },
  ],
  after: [
    {
      noteId: "note",
      positionRevision: to,
      visibilityRevision: 0,
      x: to,
      y: 0,
    },
  ],
  groupsBefore: [],
  groupsAfter: [],
  groupRevisionBefore: 0,
  groupRevisionAfter: 0,
  mapRevision: 0,
  affected: [{ noteId: "note", positionRevision: to, visibilityRevision: 0 }],
  changed: from !== to,
});
function setup(now?: () => number) {
  const send = vi.fn();
  const hook = renderHook(() =>
    useMoveHistory({
      send,
      connected: true,
      blocked: false,
      createId: () => "inverse",
      now,
    }),
  );
  const accept = (r: MoveReceipt) =>
    act(() => {
      hook.result.current.observeOutgoing({
        type: "note:move:start",
        operationId: r.operationId,
        expectedPhaseRevision: 1,
        expectedGroupRevision: 0,
        expectedMapRevision: 0,
        coordinateSpace: "canvas",
        targets: r.before,
      });
      hook.result.current.applyMessage({
        type: "note:move:result",
        operationId: r.operationId,
        status: "accepted",
        receipt: r,
      });
    });
  return { ...hook, send, accept };
}
describe("移動履歴", () => {
  it("自分が付箋を消したら移動の履歴を空にし、次の元に戻すを消した付箋へ譲る", () => {
    const { result, accept } = setup();
    accept(receipt("move", 0, 1));
    expect(result.current.hasUndoEntry).toBe(true);
    act(() => {
      result.current.observeOutgoing({ type: "note:delete", noteId: "other" });
      result.current.applyMessage({ type: "note:deleted", noteId: "other" });
    });
    expect(result.current.hasUndoEntry).toBe(false);
  });
  it.each(["undo", "redo"] as const)(
    "%sの未送信が確定したらpendingを解除し同じ履歴を再試行できる",
    (direction) => {
      const { result, send, accept } = setup();
      accept(receipt("move", 0, 1));
      if (direction === "redo") {
        act(() => result.current.undo());
        act(() =>
          result.current.applyMessage({
            type: "note:move:result",
            operationId: "inverse",
            status: "accepted",
            receipt: receipt("inverse", 1, 2),
          }),
        );
      }
      send.mockClear();
      send.mockReturnValueOnce(false);
      act(() => result.current[direction]());
      const unsent = send.mock.calls[0][0];
      expect(result.current.pending).toBe(false);
      expect(result.current[`${direction}State`].disabled).toBe(false);
      act(() => result.current[direction]());
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][0]).toMatchObject({
        sourceOperationId: unsent.sourceOperationId,
        expectedTargets: unsent.expectedTargets,
      });
      expect(result.current.pending).toBe(true);
    },
  );
  it("本人の成功移動だけを記録し、pending連打と拒否時の別履歴実行を防ぐ", () => {
    const { result, send, accept } = setup();
    accept(receipt("first", 0, 1));
    accept(receipt("second", 1, 2));
    act(() => {
      result.current.undo();
      result.current.undo();
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(true);
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "inverse",
        status: "rejected",
        reason: "競合",
      }),
    );
    act(() => result.current.undo());
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.undoState.reason).toBe("競合");
  });
  it("remote receipt/zero deltaは記録せず、snapshotは本人履歴を終了する", () => {
    const { result, accept } = setup();
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "remote",
        status: "accepted",
        receipt: receipt("remote", 0, 1),
      }),
    );
    expect(result.current.undoState.disabled).toBe(true);
    accept(receipt("zero", 0, 0));
    expect(result.current.undoState.disabled).toBe(true);
    accept(receipt("move", 0, 1));
    act(() => result.current.clear());
    expect(result.current.undoState.disabled).toBe(true);
  });
  // 履歴が無い理由（まだ動かしていない・ステップや接続が変わった）は、押せない見た目で足りる。
  // ツールチップに説明を足さない（2026-12-03 オーナーの指摘）。
  it("戻せる履歴が無いときは、押せないだけで理由の説明を返さない", () => {
    const { result, accept } = setup();
    expect(result.current.undoState).toMatchObject({
      disabled: true,
      reason: "",
    });
    accept(receipt("move", 0, 1));
    act(() =>
      result.current.applyMessage({
        type: "phase:updated",
      } as Parameters<typeof result.current.applyMessage>[0]),
    );
    expect(result.current.undoState).toMatchObject({
      disabled: true,
      reason: "",
    });
    expect(result.current.redoState).toMatchObject({
      disabled: true,
      reason: "",
    });
  });
});

it("本人batch直後も可視性版変更を見逃さず履歴を無効化する", () => {
  const { result, accept } = setup();
  const saved = receipt("move", 0, 1);
  act(() =>
    result.current.observeOutgoing({
      type: "note:move:start",
      operationId: "move",
      expectedPhaseRevision: 1,
      expectedGroupRevision: 0,
      expectedMapRevision: 0,
      coordinateSpace: "canvas",
      targets: saved.before,
    }),
  );
  act(() =>
    result.current.applyMessage({
      type: "notes:moved",
      operationId: "move",
      notes: [
        buildNote({ id: "note", positionRevision: 1, visibilityRevision: 0 }),
      ],
      groups: [],
      groupRevision: 0,
    }),
  );
  accept(saved);
  act(() =>
    result.current.applyMessage({
      type: "note:updated",
      note: buildNote({
        id: "note",
        positionRevision: 1,
        visibilityRevision: 1,
        visibility: "private",
      }),
    }),
  );
  expect(result.current.undoState.disabled).toBe(true);
});
it("関連groupの変更だけで履歴を無効化する", () => {
  const { result, accept } = setup();
  const saved = receipt("move", 0, 1);
  saved.groupsBefore = [buildGroup()];
  saved.groupsAfter = [buildGroup()];
  accept(saved);
  act(() =>
    result.current.applyMessage({
      type: "group:updated",
      group: buildGroup({ id: "unrelated", name: "別名" }),
      groupRevision: 1,
    }),
  );
  expect(result.current.undoState.disabled).toBe(false);
  act(() =>
    result.current.applyMessage({
      type: "group:updated",
      group: buildGroup({ name: "他者変更" }),
      groupRevision: 2,
    }),
  );
  expect(result.current.undoState.disabled).toBe(true);
});
it("二段Undo/Redoは本人inverse receiptだけで期待版とcursorを追随する", () => {
  const { result, send, accept } = setup();
  accept(receipt("one", 0, 1));
  accept(receipt("two", 1, 2));
  const inverse = (from: number, to: number, x: number) => {
    const r = receipt("inverse", from, to);
    r.after[0].x = x;
    return r;
  };
  act(() => result.current.undo());
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "accepted",
      receipt: inverse(2, 3, 1),
    }),
  );
  act(() => result.current.undo());
  expect(send.mock.calls[1][0]).toMatchObject({
    sourceOperationId: "one",
    expectedTargets: [{ positionRevision: 3 }],
  });
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "accepted",
      receipt: inverse(3, 4, 0),
    }),
  );
  expect(result.current.undoState.disabled).toBe(true);
  act(() => result.current.redo());
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "accepted",
      receipt: inverse(4, 5, 1),
    }),
  );
  act(() => result.current.redo());
  expect(send.mock.calls[3][0]).toMatchObject({
    sourceOperationId: "inverse",
    expectedTargets: [{ positionRevision: 5 }],
  });
});
it("本人の二回目move batchとnote echoで古い履歴を競合扱いしない", () => {
  const { result, accept } = setup();
  accept(receipt("first", 0, 1));
  const saved = receipt("second", 1, 2);
  act(() =>
    result.current.observeOutgoing({
      type: "note:move:start",
      operationId: "second",
      expectedPhaseRevision: 1,
      expectedGroupRevision: 0,
      expectedMapRevision: 0,
      coordinateSpace: "canvas",
      targets: saved.before,
    }),
  );
  const note = buildNote({
    id: "note",
    positionRevision: 2,
    visibilityRevision: 0,
  });
  act(() => {
    result.current.applyMessage({
      type: "notes:moved",
      operationId: "second",
      notes: [note],
      groups: [],
      groupRevision: 0,
    });
    result.current.applyMessage({ type: "note:updated", note });
  });
  accept(saved);
  act(() => result.current.undo());
  const undo = receipt("inverse", 2, 3);
  undo.after[0].x = 1;
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "accepted",
      receipt: undo,
    }),
  );
  expect(result.current.undoState.disabled).toBe(false);
});
it("結果不明は同じinverseのstatus照会を続けcursorを進めない", () => {
  vi.useFakeTimers();
  const { result, send, accept, unmount } = setup();
  accept(receipt("move", 0, 1));
  act(() => result.current.undo());
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "unknown",
    }),
  );
  expect(result.current.pending).toBe(true);
  expect(result.current.redoState.disabled).toBe(true);
  act(() => vi.advanceTimersByTime(2000));
  expect(send).toHaveBeenLastCalledWith({
    type: "note:move:status",
    operationId: "inverse",
  });
  unmount();
  vi.useRealTimers();
});
it("共有/非共有化と本文・票の成功だけを境界にし拒否要求を残さない", () => {
  const { result, accept } = setup();
  accept(receipt("move", 0, 1));
  act(() => {
    result.current.observeOutgoing({ type: "note:unpublish", noteId: "note" });
    result.current.applyMessage({
      type: "error",
      code: "forbidden",
      message: "拒否",
    });
    result.current.applyMessage({
      type: "note:updated",
      note: buildNote({
        id: "note",
        positionRevision: 1,
        visibilityRevision: 0,
      }),
    });
  });
  expect(result.current.undoState.disabled).toBe(false);
  act(() => {
    result.current.observeOutgoing({
      type: "note:publish",
      noteId: "other",
      x: 0,
      y: 0,
    });
    result.current.applyMessage({
      type: "note:updated",
      note: buildNote({ id: "other", visibility: "shared" }),
    });
  });
  expect(result.current.undoState.disabled).toBe(true);
  accept(receipt("move2", 1, 2));
  act(() => {
    result.current.observeOutgoing({
      type: "note:vote",
      noteId: "note",
      kind: "subjective",
      operationId: "vote",
    });
    result.current.applyMessage({
      type: "error",
      operationId: "vote",
      code: "forbidden",
      message: "拒否",
    });
    result.current.applyMessage({
      type: "note:updated",
      operationId: "vote",
      note: buildNote({
        id: "note",
        positionRevision: 2,
        visibilityRevision: 0,
      }),
    });
  });
  expect(result.current.undoState.disabled).toBe(false);
  act(() => {
    result.current.observeOutgoing({
      type: "note:update-content",
      noteId: "note",
      content: "本文",
      operationId: "content",
      expectedContentRevision: 0,
      expectedPhaseRevision: 1,
    });
    result.current.applyMessage({
      type: "note:content-saved",
      operationId: "content",
      noteId: "note",
      contentRevision: 1,
    });
  });
  expect(result.current.undoState.disabled).toBe(true);
});
it("再接続や対象外成功境界後に遅延move receiptで履歴を復活させない", () => {
  const { result } = setup();
  const saved = receipt("pending", 0, 1);
  act(() =>
    result.current.observeOutgoing({
      type: "note:move:start",
      operationId: "pending",
      expectedPhaseRevision: 1,
      expectedGroupRevision: 0,
      expectedMapRevision: 0,
      coordinateSpace: "canvas",
      targets: saved.before,
    }),
  );
  act(() => result.current.clear());
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "pending",
      status: "accepted",
      receipt: saved,
    }),
  );
  expect(result.current.undoState.disabled).toBe(true);
});
it("工程/再接続境界は結果不明inverseを履歴から外し新しい履歴を妨げない", () => {
  const { result, accept, send } = setup();
  accept(receipt("old", 0, 1));
  act(() => result.current.undo());
  act(() => result.current.clear());
  expect(result.current.pending).toBe(false);
  accept(receipt("new", 1, 2));
  expect(result.current.undoState.disabled).toBe(false);
  const late = receipt("inverse", 1, 3);
  late.after[0].x = 0;
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "accepted",
      receipt: late,
    }),
  );
  expect(result.current.redoState.disabled).toBe(true);
  act(() => result.current.undo());
  expect(send.mock.calls[1][0]).toMatchObject({ sourceOperationId: "new" });
});
it("共有成功note:insertedだけで移動履歴を区切る", () => {
  const { result, accept } = setup();
  accept(receipt("move", 0, 1));
  act(() => {
    result.current.observeOutgoing({
      type: "note:publish",
      noteId: "private",
      x: 10,
      y: 20,
    });
    result.current.applyMessage({
      type: "note:inserted",
      note: buildNote({ id: "private", visibility: "shared" }),
    });
  });
  expect(result.current.undoState.disabled).toBe(true);
});
it.each(["note:publish", "note:unpublish"] as const)(
  "%sは共有結果の確定成功でだけ移動履歴を区切る",
  (type) => {
    const { result, accept } = setup();
    accept(receipt("move", 0, 1));
    act(() => {
      result.current.observeOutgoing({
        type,
        operationId: "share",
        noteId: "other",
        x: 10,
        y: 20,
      });
      result.current.applyMessage({
        type: "note:share:result",
        operationId: "share",
        status: "unknown",
      });
    });
    expect(result.current.undoState.disabled).toBe(false);
    act(() =>
      result.current.applyMessage({
        type: "note:share:result",
        operationId: "another-operation",
        status: "committed",
      }),
    );
    expect(result.current.undoState.disabled).toBe(false);
    act(() =>
      result.current.applyMessage({
        type: "note:share:result",
        operationId: "share",
        status: "committed",
      }),
    );
    expect(result.current.undoState.disabled).toBe(true);
  },
);
it.each(["note:publish", "note:unpublish"] as const)(
  "%sの操作ID付き要求は付箋通知で確定と誤認しない",
  (type) => {
    const { result, accept } = setup();
    accept(receipt("move", 0, 1));
    act(() =>
      result.current.observeOutgoing({
        type,
        operationId: "share",
        noteId: "other",
        x: 10,
        y: 20,
      }),
    );
    for (const operationId of [undefined, "other-share", "share"]) {
      act(() =>
        result.current.applyMessage({
          type: "note:updated",
          operationId,
          note: buildNote({
            id: "other",
            visibility: type === "note:publish" ? "shared" : "private",
          }),
        }),
      );
      expect(result.current.undoState.disabled).toBe(false);
    }
    act(() =>
      result.current.applyMessage({
        type: "note:share:result",
        operationId: "share",
        status: "committed",
      }),
    );
    expect(result.current.undoState.disabled).toBe(true);
  },
);
it.each(["rejected", "expired"] as const)(
  "共有結果%sの後は遅延成功でも移動履歴を区切らない",
  (status) => {
    const { result, accept } = setup();
    accept(receipt("move", 0, 1));
    act(() => {
      result.current.observeOutgoing({
        type: "note:unpublish",
        operationId: "share",
        noteId: "other",
      });
      result.current.applyMessage({
        type: "note:share:result",
        operationId: "share",
        status,
      });
      result.current.applyMessage({
        type: "note:share:result",
        operationId: "share",
        status: "committed",
      });
    });
    expect(result.current.undoState.disabled).toBe(false);
  },
);
it("相関errorだけでは終端にせずstatus unknownで不存在を確認する", () => {
  const { result, accept } = setup();
  accept(receipt("old", 0, 1));
  act(() => result.current.undo());
  act(() =>
    result.current.applyMessage({
      type: "error",
      code: "forbidden",
      operationId: "inverse",
      message: "受理前拒否",
    }),
  );
  expect(result.current.pending).toBe(true);
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "unknown",
    }),
  );
  expect(result.current.pending).toBe(false);
  expect(result.current.undoState.reason).toBe("受理前拒否");
});
it("相関error後も保存済みaccepted receiptなら正しくUndo成功にする", () => {
  const { result, accept } = setup();
  accept(receipt("old", 0, 1));
  act(() => result.current.undo());
  act(() =>
    result.current.applyMessage({
      type: "error",
      code: "forbidden",
      operationId: "inverse",
      message: "再要求の拒否",
    }),
  );
  const saved = receipt("inverse", 1, 2);
  saved.after[0].x = 0;
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: "inverse",
      status: "accepted",
      receipt: saved,
    }),
  );
  expect(result.current.pending).toBe(false);
  expect(result.current.redoState.disabled).toBe(false);
});

it("相関した本文保存のunknownは履歴を残し、確定acceptedだけで境界にする", () => {
  const { result, accept } = setup();
  accept(receipt("move", 0, 1));
  act(() =>
    result.current.observeOutgoing({
      type: "note:update-content",
      noteId: "note",
      content: "本文",
      operationId: "content",
      expectedContentRevision: 0,
      expectedPhaseRevision: 1,
    }),
  );
  act(() =>
    result.current.applyMessage({
      type: "note:content-status-result",
      operationId: "content",
      status: "unknown",
    }),
  );
  expect(result.current.undoState.disabled).toBe(false);
  act(() =>
    result.current.applyMessage({
      type: "note:content-status-result",
      operationId: "content",
      status: "accepted",
      noteId: "note",
      contentRevision: 1,
    }),
  );
  expect(result.current.undoState.disabled).toBe(true);
});

describe("AI でグループ分けの当てはめ", () => {
  it("自分が押した当てはめは移動と同じ履歴に入り、元に戻すで逆操作を送る", () => {
    const { result, send } = setup();
    act(() => {
      result.current.observeOutgoing({
        type: "group:auto:apply",
        operationId: "auto",
        expectedPhaseRevision: 1,
      });
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "auto",
        status: "accepted",
        receipt: receipt("auto", 0, 5),
      });
    });
    expect(result.current.undoState.disabled).toBe(false);
    act(() => result.current.undo());
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "note:move:inverse",
        sourceOperationId: "auto",
      }),
    );
  });

  it("本流の整理で人の手でグループにする・解くのも、同じ履歴に入り元に戻せる", () => {
    const { result, send } = setup();
    act(() => {
      result.current.observeOutgoing({
        type: "group:arrange",
        operationId: "arrange",
        mode: "group",
        noteIds: ["a"],
      });
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "arrange",
        status: "accepted",
        receipt: receipt("arrange", 0, 5),
      });
    });
    expect(result.current.undoState.disabled).toBe(false);
    act(() => result.current.undo());
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "note:move:inverse",
        sourceOperationId: "arrange",
      }),
    );
  });

  it("いちばん新しい戻せる移動の、受け付けた時刻を出す。やり直した移動は、やり直した時刻になる", () => {
    let now = 100;
    const { result, accept } = setup(() => now);
    expect(result.current.undoEntryAt).toBeNull();
    accept(receipt("first", 0, 1));
    now = 200;
    accept(receipt("second", 1, 2));
    expect(result.current.undoEntryAt).toBe(200);
    now = 300;
    act(() => result.current.undo());
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "inverse",
        status: "accepted",
        receipt: receipt("inverse", 2, 1),
      }),
    );
    expect(result.current.undoEntryAt).toBe(100);
    now = 400;
    act(() => result.current.redo());
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: "inverse",
        status: "accepted",
        receipt: receipt("inverse", 1, 2),
      }),
    );
    expect(result.current.undoEntryAt).toBe(400);
  });
});

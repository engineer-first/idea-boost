// useRoomNotes（付箋の状態とプロトコル化・楽観更新ポリシー）の単体テスト。
// ポリシーの検証に集中する:
// - 移動は移動操作として表示へ重ね、RoomDO の結果で確定する
// - 削除は楽観しない（author 以外はサーバーが拒否するため、確定を待つ）
import { act, renderHook } from "@testing-library/react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CANVAS_COORDINATE_LIMIT } from "@/contracts/board";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import type {
  MoveReceipt,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { applyMovePreviewPositions } from "./use-peer-note-moves";
import { useRoomNotes } from "./use-room-notes";

const { captureAnalyticsEvent } = vi.hoisted(() => ({
  captureAnalyticsEvent: vi.fn(),
}));
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

// 盤面に出る付箋。ほかの人の移動の途中位置は、盤面が購読して確定の付箋へ重ねる。
function shownNotes(current: ReturnType<typeof useRoomNotes>) {
  return applyMovePreviewPositions(current.notes, current.movePreviews.get());
}

const NOTE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DRAG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TARGET_NOTE_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const STICKER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const FONT_SIZE_OPERATION_ID = "55555555-5555-4555-8555-555555555555";
const CREATE_OPERATION_ID = "66666666-6666-4666-8666-666666666666";

function snapshotMessage(
  notes: ProtocolNote[] = [buildNote({ id: NOTE_ID })],
): Extract<ServerMessage, { type: "snapshot" }> {
  return {
    type: "snapshot",
    phaseRevision: 0,
    notes,
    members: [],
    phase: buildPhaseStep(1),

    decision: null,
    carryovers: [],
    completedVoterIds: [],
    timer: { status: "idle" },
    serverNow: Date.now(),
  };
}

describe("useRoomNotes", () => {
  const send = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    send.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(createFontSizeOperationId = () => FONT_SIZE_OPERATION_ID) {
    return renderHook(() =>
      useRoomNotes({
        send,
        createVoteOperationId: () => "33333333-3333-4333-8333-333333333333",
        createFontSizeOperationId,
        createVoteStickerId: () => "44444444-4444-4444-8444-444444444444",
        createNoteDragId: () => DRAG_ID,
      }),
    );
  }

  describe("明示的なマイ付箋追加", () => {
    function setupCreation(connected = true) {
      const sendCreation = vi.fn(() => true);
      const resynchronize = vi.fn();
      const hook = renderHook(
        ({ connected: currentConnected }) =>
          useRoomNotes({
            send: sendCreation,
            connected: currentConnected,
            canCreateNote: true,
            createNoteOperationId: () => CREATE_OPERATION_ID,
            onNoteCreationUnknown: resynchronize,
          }),
        { initialProps: { connected } },
      );
      act(() =>
        hook.result.current.applyMessage({
          ...snapshotMessage([]),
          noteCreateProtocolVersion: 1,
        }),
      );
      return { ...hook, sendCreation, resynchronize };
    }

    it("1枚の作成応答を待つ間は重複を送らず、別操作の挿入では待機を解除しない", () => {
      const { result, sendCreation } = setupCreation();
      act(() => {
        expect(result.current.requestAddNote()).toBe(CREATE_OPERATION_ID);
        expect(result.current.requestAddNote()).toBeNull();
      });
      expect(sendCreation).toHaveBeenCalledExactlyOnceWith({
        type: "note:create",
        operationId: CREATE_OPERATION_ID,
      });
      expect(shownNotes(result.current)).toHaveLength(0);
      expect(result.current.noteCreationPending).toBe(true);
      act(() =>
        result.current.applyMessage({
          type: "note:inserted",
          note: buildNote({ id: TARGET_NOTE_ID, visibility: "private" }),
        }),
      );
      expect(result.current.noteCreationPending).toBe(true);
      expect(result.current.noteCreationReceipt).toBeNull();
      act(() =>
        result.current.applyMessage({
          type: "note:inserted",
          operationId: CREATE_OPERATION_ID,
          note: buildNote({ id: NOTE_ID, visibility: "private" }),
        }),
      );
      expect(result.current.noteCreationPending).toBe(false);
      expect(result.current.noteCreationReceipt).toEqual({
        operationId: CREATE_OPERATION_ID,
        noteId: NOTE_ID,
      });
      act(() => result.current.requestAddNote());
      expect(sendCreation).toHaveBeenCalledTimes(2);
    });

    it("問いの文例を含む追加にも操作IDを付け、確定応答をfocus対象にする", () => {
      const { result, sendCreation } = setupCreation();
      const content = "どうしたら、忘れ物を減らせるか？";
      act(() => result.current.requestAddNote(content));
      expect(sendCreation).toHaveBeenCalledWith({
        type: "note:create",
        operationId: CREATE_OPERATION_ID,
        content,
      });
      act(() =>
        result.current.applyMessage({
          type: "note:inserted",
          operationId: CREATE_OPERATION_ID,
          note: buildNote({ id: NOTE_ID, content }),
        }),
      );
      expect(result.current.noteCreationReceipt).toEqual({
        operationId: CREATE_OPERATION_ID,
        noteId: NOTE_ID,
      });
      expect(
        shownNotes(result.current).find((note) => note.id === NOTE_ID)?.content,
      ).toBe(content);
    });

    it("別操作の拒否は作成失敗と扱わず、相関した拒否だけ待機を解除する", () => {
      const { result } = setupCreation();
      act(() => result.current.requestAddNote());
      act(() =>
        result.current.applyMessage({
          type: "error",
          code: "forbidden",
          message: "本文を編集できません。",
          operationId: FONT_SIZE_OPERATION_ID,
        }),
      );
      expect(result.current.noteCreationPending).toBe(true);
      act(() =>
        result.current.applyMessage({
          type: "error",
          code: "forbidden",
          message: "この工程では付箋を追加できません。",
          operationId: CREATE_OPERATION_ID,
        }),
      );
      expect(result.current.noteCreationPending).toBe(false);
      expect(result.current.noteCreationReceipt).toBeNull();
      expect(shownNotes(result.current)).toHaveLength(0);
    });

    it("送信できなかった追加は待機せず、仮の付箋も表示しない", () => {
      const { result, sendCreation } = setupCreation();
      sendCreation.mockReturnValue(false);
      act(() => expect(result.current.requestAddNote()).toBeNull());
      expect(result.current.noteCreationPending).toBe(false);
      expect(shownNotes(result.current)).toHaveLength(0);
    });

    it("応答が消失したら再同期だけ要求し、snapshot確認までは作成を重ねない", () => {
      const { result, sendCreation, resynchronize } = setupCreation();
      act(() => result.current.requestAddNote());
      act(() => vi.advanceTimersByTime(10_000));
      expect(resynchronize).toHaveBeenCalledTimes(1);
      expect(result.current.noteCreationPending).toBe(true);
      act(() => expect(result.current.requestAddNote()).toBeNull());
      expect(sendCreation).toHaveBeenCalledTimes(1);
      act(() =>
        result.current.applyMessage({
          ...snapshotMessage([buildNote({ id: NOTE_ID })]),
          noteCreateProtocolVersion: 1,
        }),
      );
      expect(result.current.noteCreationPending).toBe(false);
      expect(result.current.noteCreationReceipt).toBeNull();
      act(() => vi.advanceTimersByTime(10_000));
      expect(sendCreation).toHaveBeenCalledTimes(1);
    });

    it("作成中に切断しても再送せず、復帰後の古い成功応答はfocus対象にしない", () => {
      const { result, rerender, sendCreation } = setupCreation();
      act(() => result.current.requestAddNote());
      rerender({ connected: false });
      act(() => expect(result.current.requestAddNote()).toBeNull());
      expect(result.current.noteCreationPending).toBe(true);
      rerender({ connected: true });
      act(() =>
        result.current.applyMessage({
          ...snapshotMessage([buildNote({ id: NOTE_ID })]),
          noteCreateProtocolVersion: 1,
        }),
      );
      act(() =>
        result.current.applyMessage({
          type: "note:inserted",
          operationId: CREATE_OPERATION_ID,
          note: buildNote({ id: NOTE_ID }),
        }),
      );
      expect(result.current.noteCreationPending).toBe(false);
      expect(result.current.noteCreationReceipt).toBeNull();
      expect(sendCreation).toHaveBeenCalledTimes(1);
    });

    it("相関応答に未対応のsnapshotからは明示追加を送らない", () => {
      const { result, sendCreation } = setupCreation();
      act(() => result.current.applyMessage(snapshotMessage([])));
      act(() => expect(result.current.requestAddNote()).toBeNull());
      expect(sendCreation).not.toHaveBeenCalled();
      expect(result.current.noteCreationSupported).toBe(false);
    });
  });

  it("peer全件previewは座標だけ表示し取消で最新確定へ戻す", () => {
    const { result } = setup();
    const notes = [
      buildNote({
        id: NOTE_ID,
        x: 100,
        y: 100,
        positionRevision: 0,
        visibilityRevision: 0,
      }),
      buildNote({
        id: TARGET_NOTE_ID,
        x: 200,
        y: 100,
        positionRevision: 0,
        visibilityRevision: 0,
      }),
    ];
    act(() => result.current.applyMessage(snapshotMessage(notes)));
    act(() =>
      result.current.applyMessage({
        type: "notes:move-preview",
        operationId: DRAG_ID,
        userId: FONT_SIZE_OPERATION_ID,
        phaseRevision: 0,
        sequence: 1,
        leaseMs: 15000,
        positions: notes.map((n) => ({
          noteId: n.id,
          x: n.x + 30,
          y: n.y,
          positionRevision: 0,
          visibilityRevision: 0,
        })),
      } as unknown as ServerMessage),
    );
    expect(shownNotes(result.current).map((n) => n.x)).toEqual([130, 230]);
    act(() =>
      result.current.applyMessage({
        type: "notes:move-ended",
        operationId: DRAG_ID,
      } as unknown as ServerMessage),
    );
    expect(shownNotes(result.current).map((n) => n.x)).toEqual([100, 200]);
  });
  it("ほかの人の移動の途中位置を受けても、フックを使う部品を描き直さず、購読した部品へ知らせる", () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useRoomNotes({ send, createNoteDragId: () => DRAG_ID });
    });
    const note = buildNote({
      id: NOTE_ID,
      x: 100,
      y: 100,
      positionRevision: 0,
      visibilityRevision: 0,
    });
    act(() => result.current.applyMessage(snapshotMessage([note])));
    const listener = vi.fn();
    result.current.movePreviews.subscribe(listener);
    const before = renders;
    act(() =>
      result.current.applyMessage({
        type: "notes:move-preview",
        operationId: DRAG_ID,
        userId: FONT_SIZE_OPERATION_ID,
        phaseRevision: 0,
        sequence: 1,
        leaseMs: 15000,
        positions: [
          {
            noteId: NOTE_ID,
            x: 160,
            y: 120,
            positionRevision: 0,
            visibilityRevision: 0,
          },
        ],
      } as unknown as ServerMessage),
    );
    expect(renders).toBe(before);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(result.current.notes[0]).toMatchObject({ x: 100, y: 100 });
    expect(shownNotes(result.current)[0]).toMatchObject({ x: 160, y: 120 });
  });
  it("自分が付箋を動かしている途中は、フックを使う部品を描き直さず、購読した部品へ位置を知らせる", () => {
    vi.useFakeTimers();
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useRoomNotes({ send, createNoteDragId: () => DRAG_ID });
    });
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage([
          buildNote({ id: NOTE_ID, x: 100, y: 100, positionRevision: 0 }),
        ]),
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    const listener = vi.fn();
    result.current.movePreviews.subscribe(listener);
    const before = renders;
    act(() => {
      result.current.moveNote(NOTE_ID, 140, 120);
      vi.advanceTimersByTime(20);
    });
    act(() => {
      result.current.moveNote(NOTE_ID, 180, 150);
      vi.advanceTimersByTime(20);
    });
    expect(renders).toBe(before);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(shownNotes(result.current)[0]).toMatchObject({ x: 180, y: 150 });
    act(() => result.current.endNoteDrag(NOTE_ID, 200, 160));
    expect(result.current.notes[0]).toMatchObject({ x: 200, y: 160 });
    expect(shownNotes(result.current)[0]).toMatchObject({ x: 200, y: 160 });
    vi.useRealTimers();
  });
  it("ほかの人の途中位置がまとめて大量に届いても、途中をたどらず最後の位置をすぐ見せる", () => {
    const { result } = setup();
    const note = buildNote({
      id: NOTE_ID,
      x: 100,
      y: 100,
      positionRevision: 0,
      visibilityRevision: 0,
    });
    act(() => result.current.applyMessage(snapshotMessage([note])));
    // 3 秒ぶん（40ms ごと）の途中位置が、遅れて一度に届いた場合。
    const count = 75;
    act(() => {
      for (let sequence = 1; sequence <= count; sequence += 1)
        result.current.applyMessage({
          type: "notes:move-preview",
          operationId: DRAG_ID,
          userId: FONT_SIZE_OPERATION_ID,
          phaseRevision: 0,
          sequence,
          leaseMs: 15000,
          positions: [
            {
              noteId: NOTE_ID,
              x: 100 + sequence * 20,
              y: 100 + (sequence % 2) * 300,
              positionRevision: 0,
              visibilityRevision: 0,
            },
          ],
        } as unknown as ServerMessage);
    });
    // 受けた件数だけ順に再生する列を持たず、最後の位置だけを指す。
    expect(result.current.movePreviews.get()).toEqual(
      new Map([[NOTE_ID, { x: 100 + count * 20, y: 400 }]]),
    );
    expect(shownNotes(result.current)[0]).toMatchObject({
      x: 100 + count * 20,
      y: 400,
    });
  });
  it("古いpeer previewと終了は新previewや新確定を巻き戻さず本文更新を保つ", () => {
    const { result } = setup();
    const note = buildNote({
      id: NOTE_ID,
      x: 100,
      y: 100,
      positionRevision: 0,
      visibilityRevision: 0,
    });
    const preview = (
      operationId: string,
      sequence: number,
      x: number,
      positionRevision = 0,
    ): ServerMessage => ({
      type: "notes:move-preview",
      operationId,
      userId: FONT_SIZE_OPERATION_ID,
      phaseRevision: 0,
      sequence,
      leaseMs: 15000,
      positions: [
        { noteId: NOTE_ID, x, y: 100, positionRevision, visibilityRevision: 0 },
      ],
    });
    act(() => result.current.applyMessage(snapshotMessage([note])));
    act(() => result.current.applyMessage(preview(DRAG_ID, 2, 140)));
    act(() => result.current.applyMessage(preview(DRAG_ID, 1, 110)));
    expect(shownNotes(result.current)[0].x).toBe(140);
    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: { ...note, content: "new body", contentRevision: 1 },
      }),
    );
    expect(shownNotes(result.current)[0]).toMatchObject({
      x: 140,
      content: "new body",
    });
    act(() => result.current.applyMessage(preview(STICKER_ID, 3, 160)));
    act(() =>
      result.current.applyMessage({
        type: "notes:move-ended",
        operationId: DRAG_ID,
      }),
    );
    act(() => result.current.applyMessage(preview(DRAG_ID, 4, 120)));
    expect(shownNotes(result.current)[0].x).toBe(160);
    act(() =>
      result.current.applyMessage({
        type: "notes:moved",
        operationId: STICKER_ID,
        notes: [{ ...note, x: 180, positionRevision: 1, content: "new body" }],
        groups: [],
        groupRevision: 0,
      }),
    );
    expect(shownNotes(result.current)[0].x).toBe(180);
    act(() =>
      result.current.applyMessage({
        type: "notes:move-ended",
        operationId: STICKER_ID,
      }),
    );
    act(() => result.current.applyMessage(preview(STICKER_ID, 4, 160)));
    act(() =>
      result.current.applyMessage(preview(FONT_SIZE_OPERATION_ID, 5, 200)),
    );
    expect(shownNotes(result.current)[0]).toMatchObject({
      x: 180,
      content: "new body",
    });
  });
  it.each(["expiry", "disconnect", "snapshot", "phase", "member", "adoption"])(
    "peer overlayは%sで全件消える",
    (reason) => {
      const { result } = setup();
      const note = buildNote({
        id: NOTE_ID,
        x: 100,
        y: 100,
        positionRevision: 0,
        visibilityRevision: 0,
      });
      act(() => result.current.applyMessage(snapshotMessage([note])));
      act(() =>
        result.current.applyMessage({
          type: "notes:move-preview",
          operationId: DRAG_ID,
          userId: FONT_SIZE_OPERATION_ID,
          phaseRevision: 0,
          sequence: 1,
          leaseMs: 15000,
          positions: [
            {
              noteId: NOTE_ID,
              x: 150,
              y: 100,
              positionRevision: 0,
              visibilityRevision: 0,
            },
          ],
        }),
      );
      expect(shownNotes(result.current)[0].x).toBe(150);
      act(() => {
        if (reason === "expiry") vi.advanceTimersByTime(15000);
        if (reason === "disconnect") result.current.clearPeerMoves();
        if (reason === "snapshot")
          result.current.applyMessage(snapshotMessage([note]));
        if (reason === "phase")
          result.current.applyMessage({
            type: "phase:updated",
            phase: buildPhaseStep(1, 3),
            phaseRevision: 1,
          });
        if (reason === "member")
          result.current.applyMessage({
            type: "member_left",
            userId: FONT_SIZE_OPERATION_ID,
          });
        if (reason === "adoption")
          result.current.applyMessage({
            type: "decision:updated",
            decision: {
              phase: 1,
              noteId: NOTE_ID,
              decidedBy: FONT_SIZE_OPERATION_ID,
            },
          });
      });
      expect(shownNotes(result.current)[0].x).toBe(100);
    },
  );
  it("peerの一対象がprivateまたは新版なら全件を表示しない", () => {
    const { result } = setup();
    const notes = [
      buildNote({
        id: NOTE_ID,
        x: 100,
        y: 100,
        positionRevision: 0,
        visibilityRevision: 0,
      }),
      buildNote({
        id: TARGET_NOTE_ID,
        visibility: "private",
        positionRevision: 0,
        visibilityRevision: 0,
      }),
    ];
    act(() => result.current.applyMessage(snapshotMessage(notes)));
    act(() =>
      result.current.applyMessage({
        type: "notes:move-preview",
        operationId: DRAG_ID,
        userId: FONT_SIZE_OPERATION_ID,
        phaseRevision: 0,
        sequence: 1,
        leaseMs: 15000,
        positions: notes.map((note) => ({
          noteId: note.id,
          x: 500,
          y: 100,
          positionRevision: 0,
          visibilityRevision: 0,
        })),
      }),
    );
    expect(shownNotes(result.current)[0].x).toBe(100);
  });
  it("端末時計がsnapshot後に進んでもpeer移動は受信からのlease期間表示する", () => {
    const { result } = setup();
    const note = buildNote({
      id: NOTE_ID,
      x: 100,
      y: 100,
      positionRevision: 0,
      visibilityRevision: 0,
    });
    const serverNow = Date.now();
    act(() => result.current.applyMessage(snapshotMessage([note])));
    vi.setSystemTime(serverNow + 60000);
    act(() =>
      result.current.applyMessage({
        type: "notes:move-preview",
        operationId: DRAG_ID,
        userId: FONT_SIZE_OPERATION_ID,
        phaseRevision: 0,
        sequence: 1,
        leaseUntil: serverNow + 15000,
        leaseMs: 15000,
        positions: [
          {
            noteId: NOTE_ID,
            x: 150,
            y: 100,
            positionRevision: 0,
            visibilityRevision: 0,
          },
        ],
      } as unknown as ServerMessage),
    );
    expect(shownNotes(result.current)[0].x).toBe(150);
    act(() => vi.advanceTimersByTime(15000));
    expect(shownNotes(result.current)[0].x).toBe(100);
  });
  it("付箋のコメントは新しい ID を付けて送り、消すときはコメントの ID だけを送る", () => {
    const { result } = setup();
    act(() => result.current.addNoteComment(NOTE_ID, "補足です"));
    expect(send).toHaveBeenLastCalledWith({
      type: "note:comment:add",
      noteId: NOTE_ID,
      commentId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      body: "補足です",
    });
    // 書いた数だけを数え、本文は送らない。
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "note_comment_added",
      {},
    );
    act(() => result.current.deleteNoteComment(STICKER_ID));
    expect(send).toHaveBeenLastCalledWith({
      type: "note:comment:delete",
      commentId: STICKER_ID,
    });
  });

  it("届いた付箋のコメントをそのまま持つ（書き手は届かない）", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));
    const comments = [
      {
        id: STICKER_ID,
        body: "補足です",
        createdAt: "2026-12-15T03:00:00.000Z",
        mine: true as const,
      },
    ];
    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: buildNote({ id: NOTE_ID, comments }),
      }),
    );
    expect(result.current.notes[0]?.comments).toEqual(comments);
  });

  it("snapshotを適用するたびにsnapshotVersionを進める", () => {
    const { result } = setup();
    expect(result.current.snapshotVersion).toBe(0);

    act(() => result.current.applyMessage(snapshotMessage()));
    expect(result.current.snapshotVersion).toBe(1);

    act(() => result.current.applyMessage(snapshotMessage([])));
    expect(result.current.snapshotVersion).toBe(2);
  });

  it("snapshot で notes を全置換する", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));
    expect(shownNotes(result.current)).toHaveLength(1);
    expect(shownNotes(result.current)[0]?.id).toBe(NOTE_ID);
  });

  it("最前面への要求を送り、確定応答までだけ一時最前面を維持する", () => {
    const { result } = setup();
    const selected = buildNote({ id: NOTE_ID, stackOrder: 4 });
    const other = buildNote({ id: TARGET_NOTE_ID, stackOrder: 5 });
    act(() => result.current.applyMessage(snapshotMessage([selected, other])));

    act(() => result.current.bringNoteToFront(NOTE_ID));

    expect(send).toHaveBeenCalledWith({
      type: "note:bring-to-front",
      noteId: NOTE_ID,
    });
    expect(result.current.frontNoteId).toBe(NOTE_ID);

    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: { ...other, stackOrder: 6 },
      }),
    );
    expect(result.current.frontNoteId).toBe(NOTE_ID);

    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: { ...selected, stackOrder: 7 },
      }),
    );
    expect(result.current.frontNoteId).toBeNull();

    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: { ...other, stackOrder: 8 },
      }),
    );
    expect(result.current.frontNoteId).toBeNull();
  });

  it("移動の確定応答までは最前面を維持し、無関係な更新では解除しない", () => {
    const { result } = setup();
    const initial = buildNote({ id: NOTE_ID, x: 100, y: 100, stackOrder: 4 });
    const other = buildNote({ id: TARGET_NOTE_ID, stackOrder: 5 });
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage([initial, other]),
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
      } as ServerMessage),
    );

    act(() => {
      result.current.startNoteDrag(NOTE_ID);
      result.current.moveNote(NOTE_ID, 240, 340);
      result.current.endNoteDrag(NOTE_ID, 240, 340);
    });
    expect(result.current.draggingNoteId).toBeNull();
    expect(result.current.frontNoteId).toBe(NOTE_ID);

    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: { ...other, content: "無関係な更新" },
      }),
    );
    expect(result.current.frontNoteId).toBe(NOTE_ID);

    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: DRAG_ID,
        status: "accepted",
      }),
    );
    expect(result.current.frontNoteId).toBeNull();
  });

  it("changeNoteFontSize は操作ID付きで楽観更新し、拒否時は確定値へ戻す", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => result.current.changeNoteFontSize(NOTE_ID, 24));

    expect(shownNotes(result.current)[0]?.fontSize).toBe(24);
    expect(send).toHaveBeenCalledWith({
      type: "note:update-font-size",
      noteId: NOTE_ID,
      fontSize: 24,
      operationId: FONT_SIZE_OPERATION_ID,
    });

    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
        operationId: FONT_SIZE_OPERATION_ID,
      }),
    );

    expect(shownNotes(result.current)[0]?.fontSize).toBe(14);
  });

  it.each([11, 12.5, 25, Number.POSITIVE_INFINITY])(
    "不正な文字サイズ %s は楽観表示もRoomDOへの送信もしない",
    (fontSize) => {
      const { result } = setup();
      act(() => result.current.applyMessage(snapshotMessage()));

      act(() => result.current.changeNoteFontSize(NOTE_ID, fontSize));

      expect(shownNotes(result.current)[0]?.fontSize).toBe(14);
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("連続した文字サイズ変更は途中応答で巻き戻さず、最後の拒否で確定値へ戻す", () => {
    const operationIds = [
      "55555555-5555-4555-8555-555555555555",
      "66666666-6666-4666-8666-666666666666",
    ];
    const { result } = setup(() => operationIds.shift() ?? "");
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => {
      result.current.changeNoteFontSize(NOTE_ID, 15);
      result.current.changeNoteFontSize(NOTE_ID, 16);
    });

    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    );
    expect(shownNotes(result.current)[0]?.fontSize).toBe(16);

    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "この操作を行う権限がありません。",
        operationId: "66666666-6666-4666-8666-666666666666",
      }),
    );
    expect(shownNotes(result.current)[0]?.fontSize).toBe(14);
  });

  it("連続した文字サイズ変更は先の確定応答より最新の楽観値を優先する", () => {
    const operationIds = [
      "55555555-5555-4555-8555-555555555555",
      "66666666-6666-4666-8666-666666666666",
    ];
    const { result } = setup(() => operationIds.shift() ?? "");
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => {
      result.current.changeNoteFontSize(NOTE_ID, 15);
      result.current.changeNoteFontSize(NOTE_ID, 16);
    });

    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: buildNote({ id: NOTE_ID, fontSize: 15 }),
        operationId: "55555555-5555-4555-8555-555555555555",
      }),
    );
    expect(shownNotes(result.current)[0]?.fontSize).toBe(16);

    act(() =>
      result.current.applyMessage({
        type: "note:updated",
        note: buildNote({ id: NOTE_ID, fontSize: 16 }),
        operationId: "66666666-6666-4666-8666-666666666666",
      }),
    );
    expect(shownNotes(result.current)[0]?.fontSize).toBe(16);
  });

  it("deleteNote は楽観更新せず、note:deleted の確定で消える", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => result.current.deleteNote(NOTE_ID));

    // 送信はするが、ローカルにはまだ残る（「消えたのに戻る」揺れ防止）。
    expect(send).toHaveBeenCalledWith({ type: "note:delete", noteId: NOTE_ID });
    expect(shownNotes(result.current)).toHaveLength(1);

    act(() =>
      result.current.applyMessage({ type: "note:deleted", noteId: NOTE_ID }),
    );
    expect(shownNotes(result.current)).toHaveLength(0);
  });

  it("voteNote は上限内ならドロップ座標へシールを楽観表示して送る", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => result.current.voteNote(NOTE_ID, "subjective", 0.25, 0.75));

    expect(shownNotes(result.current)[0]?.dotVotes.subjective).toMatchObject({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });
    expect(send).toHaveBeenCalledWith({
      type: "note:vote-sticker:add",
      noteId: NOTE_ID,
      stickerId: "44444444-4444-4444-8444-444444444444",
      kind: "subjective",
      x: 0.25,
      y: 0.75,
      operationId: "33333333-3333-4333-8333-333333333333",
    });
    expect(shownNotes(result.current)[0]?.dotVoteStickers).toEqual([
      {
        id: "44444444-4444-4444-8444-444444444444",
        kind: "subjective",
        x: 0.25,
        y: 0.75,
      },
    ]);
  });

  it("投票は確定応答までpendingとして表示し、拒否時には楽観表示を戻す", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => result.current.voteNote(NOTE_ID, "objective"));

    expect(result.current.pendingVoteOperations).toEqual([
      {
        id: "33333333-3333-4333-8333-333333333333",
        noteId: NOTE_ID,
        stickerId: "44444444-4444-4444-8444-444444444444",
        kind: "objective",
        action: "add",
        sticker: {
          id: "44444444-4444-4444-8444-444444444444",
          kind: "objective",
          x: 0.5,
          y: 0.5,
        },
      },
    ]);
    expect(shownNotes(result.current)[0]?.dotVotes.objective.ownCount).toBe(1);

    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "投票上限を超えています。",
        operationId: "33333333-3333-4333-8333-333333333333",
      }),
    );

    expect(result.current.pendingVoteOperations).toEqual([]);
    expect(shownNotes(result.current)[0]?.dotVotes.objective.ownCount).toBe(0);
    expect(shownNotes(result.current)[0]?.dotVoteStickers).toEqual([]);
    expect(result.current.voteFeedback).toEqual({
      state: "failed",
      message: "投票上限を超えています。",
    });
  });

  it("自分のシール削除は残票を楽観的に戻し、操作ID付き拒否でシールと票数を復元する", () => {
    const { result } = setup();
    const voted = buildNote({
      id: NOTE_ID,
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 2, votedByMe: true, ownCount: 1 },
      },
      dotVoteStickers: [{ id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 }],
    });
    act(() => result.current.applyMessage(snapshotMessage([voted])));

    act(() => result.current.removeVoteSticker(STICKER_ID));

    expect(shownNotes(result.current)[0]?.dotVotes.objective).toEqual({
      count: 1,
      votedByMe: false,
      ownCount: 0,
    });
    expect(shownNotes(result.current)[0]?.dotVoteStickers).toEqual([]);
    expect(send).toHaveBeenCalledWith({
      type: "note:vote-sticker:remove",
      stickerId: STICKER_ID,
      operationId: "33333333-3333-4333-8333-333333333333",
    });

    act(() =>
      result.current.applyMessage({
        type: "error",
        code: "forbidden",
        message: "このシールは取り消せません。",
        operationId: "33333333-3333-4333-8333-333333333333",
      }),
    );

    expect(result.current.pendingVoteOperations).toEqual([]);
    expect(shownNotes(result.current)[0]?.dotVotes.objective).toEqual({
      count: 2,
      votedByMe: true,
      ownCount: 1,
    });
    expect(shownNotes(result.current)[0]?.dotVoteStickers).toEqual([
      { id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 },
    ]);
    expect(result.current.voteFeedback).toEqual({
      state: "failed",
      message: "このシールは取り消せません。",
    });
  });

  it.each([
    { action: "add", message: "投票を確定しました。" },
    { action: "remove", message: "投票を1票取り消しました。" },
    { action: "remove-sticker", message: "投票を1票取り消しました。" },
    { action: "move", message: "シールを移動しました。" },
  ] as const)(
    "$action の受理後だけ操作に合った成功状態を示す",
    ({ action, message }) => {
      const { result } = setup();
      const voted = buildNote({
        id: NOTE_ID,
        dotVotes: {
          subjective: { votedByMe: false, ownCount: 0 },
          objective: { votedByMe: true, ownCount: 1 },
        },
        dotVoteStickers: [
          { id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 },
        ],
      });
      act(() =>
        result.current.applyMessage(
          snapshotMessage([voted, buildNote({ id: TARGET_NOTE_ID })]),
        ),
      );
      act(() => {
        if (action === "add")
          result.current.voteNote(TARGET_NOTE_ID, "objective");
        else if (action === "remove")
          result.current.removeNoteVote(NOTE_ID, "objective");
        else if (action === "remove-sticker")
          result.current.removeVoteSticker(STICKER_ID);
        else
          result.current.moveVoteSticker(STICKER_ID, TARGET_NOTE_ID, 0.8, 0.9);
      });
      expect(result.current.pendingVoteOperations).toHaveLength(1);
      expect(result.current.voteFeedback).toBeNull();
      const note = shownNotes(result.current).find(
        ({ id }) =>
          id ===
          (action === "add" || action === "move" ? TARGET_NOTE_ID : NOTE_ID),
      );
      if (!note) throw new Error("操作後の付箋が見つかりません");
      act(() =>
        result.current.applyMessage({
          type: "note:updated",
          note,
          operationId: "33333333-3333-4333-8333-333333333333",
        }),
      );
      expect(result.current.pendingVoteOperations).toEqual([]);
      expect(result.current.voteFeedback).toEqual({
        state: "confirmed",
        message,
      });
    },
  );

  it("投票の上限に達していたら反映も送信もしない", () => {
    const { result } = setup();
    // objective の上限は DOT_VOTE_LIMITS.objective（3）。上限まで消費済みの状態を作る。
    const exhausted = buildNote({
      id: NOTE_ID,
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 3, votedByMe: true, ownCount: 3 },
      },
    });
    act(() => result.current.applyMessage(snapshotMessage([exhausted])));

    act(() => result.current.voteNote(NOTE_ID, "objective"));

    expect(shownNotes(result.current)[0]?.dotVotes.objective.count).toBe(3);
    expect(send).not.toHaveBeenCalled();
  });

  it("自分のシールを別の付箋へ移し、投票総数を保ったまま送信する", () => {
    const { result } = setup();
    const source = buildNote({
      id: NOTE_ID,
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 1, votedByMe: true, ownCount: 1 },
      },
      dotVoteStickers: [{ id: STICKER_ID, kind: "objective", x: 0.2, y: 0.3 }],
    });
    const target = buildNote({ id: TARGET_NOTE_ID });
    act(() => result.current.applyMessage(snapshotMessage([source, target])));

    act(() =>
      result.current.moveVoteSticker(STICKER_ID, TARGET_NOTE_ID, 0.8, 0.9),
    );

    expect(send).toHaveBeenCalledWith({
      type: "note:vote-sticker:move",
      stickerId: STICKER_ID,
      noteId: TARGET_NOTE_ID,
      x: 0.8,
      y: 0.9,
      operationId: "33333333-3333-4333-8333-333333333333",
    });
    expect(shownNotes(result.current)[0]?.dotVoteStickers).toEqual([]);
    expect(shownNotes(result.current)[1]?.dotVoteStickers).toEqual([
      { id: STICKER_ID, kind: "objective", x: 0.8, y: 0.9 },
    ]);
    expect(shownNotes(result.current)[0]?.dotVotes.objective).toEqual({
      count: 0,
      votedByMe: false,
      ownCount: 0,
    });
    expect(shownNotes(result.current)[1]?.dotVotes.objective).toEqual({
      count: 1,
      votedByMe: true,
      ownCount: 1,
    });
    expect(result.current.pendingVoteOperations).toEqual([
      expect.objectContaining({
        stickerId: STICKER_ID,
        action: "move",
        sourceNoteId: NOTE_ID,
      }),
    ]);
  });

  describe("自分の票の数は、返事を待つ操作を除いてサーバーにそろえる", () => {
    const sticker = (n: number): ProtocolNote["dotVoteStickers"][number] => ({
      id: `eeeeeeee-eeee-4eee-8eee-00000000000${n}`,
      kind: "objective",
      x: 0.2 * n,
      y: 0.5,
    });
    const voted = (id: string, ...numbers: number[]) =>
      buildNote({
        id,
        dotVotes: {
          subjective: { votedByMe: false, ownCount: 0 },
          objective: {
            votedByMe: numbers.length > 0,
            ownCount: numbers.length,
          },
        },
        dotVoteStickers: numbers.map(sticker),
      });
    // 同時に複数の操作を待つので、操作ごとに別の ID を付ける。
    function open(notes: ProtocolNote[]) {
      const { result } = renderHook(() => useRoomNotes({ send }));
      const receive = (note: ProtocolNote, operationId?: string) =>
        act(() =>
          result.current.applyMessage({
            type: "note:updated",
            note,
            ...(operationId === undefined ? {} : { operationId }),
          }),
        );
      act(() => result.current.applyMessage(snapshotMessage(notes)));
      const own = () =>
        shownNotes(result.current).map(
          (note) => note.dotVotes.objective.ownCount,
        );
      const operationIds = () =>
        send.mock.calls.map(([message]) => message.operationId as string);
      return { result, receive, own, operationIds };
    }

    it("別の端末で外した・移した票は、この画面でも減り、空いた分をここから貼れる", () => {
      const { result, receive, own } = open([
        voted(NOTE_ID, 1, 2, 3),
        voted(TARGET_NOTE_ID),
      ]);
      receive(voted(NOTE_ID, 2, 3));
      expect(own()).toEqual([2, 0]);
      act(() => result.current.voteNote(TARGET_NOTE_ID, "objective"));
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "note:vote-sticker:add",
          noteId: TARGET_NOTE_ID,
        }),
      );
      expect(own()).toEqual([2, 1]);
    });

    it("1 枚を別の付箋へ移してすぐ残りを外しても、返事がそろえば元の付箋に票が残らない", () => {
      const { result, receive, own, operationIds } = open([
        voted(NOTE_ID, 1, 2),
        voted(TARGET_NOTE_ID),
      ]);
      act(() =>
        result.current.moveVoteSticker(sticker(1).id, TARGET_NOTE_ID, 0.5, 0.5),
      );
      act(() => result.current.removeVoteSticker(sticker(2).id));
      const [move, remove] = operationIds();
      receive(voted(NOTE_ID, 2));
      receive(voted(TARGET_NOTE_ID, 1), move);
      receive(voted(NOTE_ID), remove);
      expect(result.current.pendingVoteOperations).toEqual([]);
      expect(own()).toEqual([0, 1]);
    });

    const reject = (
      result: ReturnType<typeof open>["result"],
      operationId: string | undefined,
    ) =>
      act(() =>
        result.current.applyMessage({
          type: "error",
          code: "forbidden",
          message: "投票できませんでした。",
          operationId,
        }),
      );
    const stickerIds = (result: ReturnType<typeof open>["result"]) =>
      shownNotes(result.current).map((note) =>
        note.dotVoteStickers.map(({ id }) => id),
      );

    it("別の端末で先に外れていたシールは、この画面で外すのを断られても戻さない", () => {
      const { result, receive, own, operationIds } = open([voted(NOTE_ID, 1)]);
      act(() => result.current.removeVoteSticker(sticker(1).id));
      receive(voted(NOTE_ID));
      reject(result, operationIds()[0]);
      expect(own()).toEqual([0]);
      expect(stickerIds(result)).toEqual([[]]);
    });

    it.each([
      ["移した先", voted(TARGET_NOTE_ID)],
      ["元", voted(NOTE_ID, 1)],
    ])(
      "シールを移す間に%sの付箋が更新されても、シールは移した先に見せ、断られたら元へ戻す",
      (_, note) => {
        const { result, receive, own, operationIds } = open([
          voted(NOTE_ID, 1),
          voted(TARGET_NOTE_ID),
        ]);
        act(() =>
          result.current.moveVoteSticker(
            sticker(1).id,
            TARGET_NOTE_ID,
            0.5,
            0.5,
          ),
        );
        receive(note);
        expect(own()).toEqual([0, 1]);
        expect(stickerIds(result)).toEqual([[], [sticker(1).id]]);
        reject(result, operationIds()[0]);
        expect(own()).toEqual([1, 0]);
        expect(stickerIds(result)).toEqual([[sticker(1).id], []]);
      },
    );

    it.each([
      ["移す", TARGET_NOTE_ID],
      ["外す", null],
    ])(
      "この画面で%s間に別の端末がほかの付箋へ移していたら、断られた後はその付箋に見せる",
      (_, target) => {
        const other = "99999999-9999-4999-8999-999999999999";
        const { result, receive, own, operationIds } = open([
          voted(NOTE_ID, 1),
          voted(other),
          voted(TARGET_NOTE_ID),
        ]);
        act(() =>
          target
            ? result.current.moveVoteSticker(sticker(1).id, target, 0.5, 0.5)
            : result.current.removeVoteSticker(sticker(1).id),
        );
        receive(voted(NOTE_ID));
        receive(voted(other, 1));
        reject(result, operationIds()[0]);
        expect(own()).toEqual([0, 1, 0]);
        expect(stickerIds(result)).toEqual([[], [sticker(1).id], []]);
      },
    );

    it("続けて貼った 2 枚は、1 枚目の返事が先に届いても 2 枚のまま見せる", () => {
      const { result, receive, own, operationIds } = open([voted(NOTE_ID)]);
      act(() => result.current.voteNote(NOTE_ID, "objective"));
      act(() => result.current.voteNote(NOTE_ID, "objective"));
      const [first, second] = operationIds();
      receive(voted(NOTE_ID, 1), first);
      expect(own()).toEqual([2]);
      receive(voted(NOTE_ID, 1, 2), second);
      expect(own()).toEqual([2]);
    });
  });

  it("resetNoteVote は自分の票があるときだけ反映・送信する", () => {
    const { result } = setup();
    const voted = buildNote({
      id: NOTE_ID,
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
        objective: { count: 3, votedByMe: true, ownCount: 2 },
      },
    });
    act(() => result.current.applyMessage(snapshotMessage([voted])));

    act(() => result.current.resetNoteVote(NOTE_ID, "objective"));

    expect(shownNotes(result.current)[0]?.dotVotes.objective).toMatchObject({
      count: 1,
      votedByMe: false,
      ownCount: 0,
    });
    expect(send).toHaveBeenCalledWith({
      type: "note:vote-reset",
      noteId: NOTE_ID,
      kind: "objective",
      operationId: "33333333-3333-4333-8333-333333333333",
    });

    send.mockReset();
    act(() => result.current.resetNoteVote(NOTE_ID, "objective"));
    expect(send).not.toHaveBeenCalled();
  });

  it("withdrawLatestVoteOfKind は指定した種類の自分の最新の1票だけを外し、その1枚の取り消しを送る", () => {
    const { result } = setup();
    const first = buildNote({
      id: NOTE_ID,
      dotVotes: {
        subjective: { votedByMe: true, ownCount: 2 },
        objective: { votedByMe: true, ownCount: 1 },
      },
      dotVoteStickers: [
        { id: STICKER_ID, kind: "subjective", x: 0.2, y: 0.3 },
        {
          id: "f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1",
          kind: "subjective",
          x: 0.4,
          y: 0.5,
        },
        {
          id: "f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2",
          kind: "objective",
          x: 0.6,
          y: 0.7,
        },
      ],
    });
    const second = buildNote({
      id: TARGET_NOTE_ID,
      dotVotes: {
        subjective: { votedByMe: true, ownCount: 1 },
        objective: { votedByMe: false, ownCount: 0 },
      },
      dotVoteStickers: [
        {
          id: "f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3",
          kind: "subjective",
          x: 0.5,
          y: 0.5,
        },
      ],
    });
    act(() => result.current.applyMessage(snapshotMessage([first, second])));

    act(() => result.current.withdrawLatestVoteOfKind("subjective"));

    const notesById = new Map(
      shownNotes(result.current).map((note) => [note.id, note]),
    );
    expect(notesById.get(TARGET_NOTE_ID)?.dotVotes.subjective).toMatchObject({
      votedByMe: false,
      ownCount: 0,
    });
    expect(notesById.get(NOTE_ID)?.dotVotes.subjective.ownCount).toBe(2);
    expect(notesById.get(NOTE_ID)?.dotVoteStickers).toHaveLength(3);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "note:vote-sticker:remove",
        stickerId: "f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3",
      }),
    );

    // 続けて押すと、次に新しい1票（同じ付箋の2枚目）が1つだけ戻る。
    send.mockClear();
    act(() => result.current.withdrawLatestVoteOfKind("subjective"));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "note:vote-sticker:remove",
        stickerId: "f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1",
      }),
    );
  });

  it("withdrawLatestVoteOfKind は自分のその種類の票が無ければ何も送らない", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));
    send.mockClear();
    act(() => result.current.withdrawLatestVoteOfKind("objective"));
    expect(send).not.toHaveBeenCalled();
  });

  it("publishNote / unpublishNote はプロトコルメッセージを送る", () => {
    const { result } = setup();
    act(() => result.current.applyMessage(snapshotMessage()));

    act(() => result.current.publishNote(NOTE_ID, 50, 60));
    expect(send).toHaveBeenCalledWith({
      type: "note:publish",
      noteId: NOTE_ID,
      x: 50,
      y: 60,
    });

    act(() => result.current.unpublishNote(NOTE_ID));
    expect(send).toHaveBeenCalledWith({
      type: "note:unpublish",
      noteId: NOTE_ID,
    });
  });
  it("送信関数の変更後も、次の通知で既存付箋を失わない", () => {
    const hook = renderHook(({ send }) => useRoomNotes({ send }), {
      initialProps: { send: vi.fn(() => true) },
    });
    const notes = [
      buildNote({ id: NOTE_ID, visibility: "private" }),
      buildNote({ id: TARGET_NOTE_ID, visibility: "shared" }),
    ];
    act(() => hook.result.current.applyMessage(snapshotMessage(notes)));
    hook.rerender({ send: vi.fn(() => true) });
    act(() =>
      hook.result.current.applyMessage({
        type: "timer:updated",
        timer: { status: "idle" },
        serverNow: Date.now(),
      }),
    );
    expect(shownNotes(hook.result.current)).toEqual(notes);
    act(() => hook.result.current.changeNoteFontSize(NOTE_ID, 24));
    expect(
      shownNotes(hook.result.current).find((note) => note.id === NOTE_ID)
        ?.fontSize,
    ).toBe(24);
  });
});

describe("transaction move", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("3-2の共有付箋を戻すときは移動を取消してから非共有化する", () => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        phase: { kind: "step", phase: 3, step: 2 },
        moveProtocolVersion: 1,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    act(() => result.current.moveNote(NOTE_ID, 80, 70));
    send.mockClear();
    act(() => result.current.unpublishNote(NOTE_ID, 4));
    expect(send.mock.calls.map(([message]) => message)).toEqual([
      { type: "note:move:cancel", operationId: DRAG_ID },
      { type: "note:unpublish", noteId: NOTE_ID, privateIndex: 4 },
    ]);
    expect(result.current.draggingNoteId).toBeNull();
    act(() => vi.advanceTimersByTime(2_000));
    expect(send).toHaveBeenCalledTimes(2);
  });
  it("3-2の共有付箋の移動開始はマップ座標を指定する", () => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        phase: { kind: "step", phase: 3, step: 2 },
        moveProtocolVersion: 1,
      } as ServerMessage),
    );

    act(() => result.current.startNoteDrag(NOTE_ID));

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "note:move:start",
        coordinateSpace: "map",
      }),
    );
  });
  it("分類の版通知で別の付箋のpreviewを取り消さず次の移動には最新の版を使う", () => {
    const send = vi.fn();
    const { result } = renderHook(() => useRoomNotes({ send }));
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        moveProtocolVersion: 1,
        groupRevision: 2,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    act(() => result.current.moveNote(NOTE_ID, 130, 100));
    act(() =>
      result.current.applyMessage({
        type: "group:revision",
        groupRevision: 3,
      }),
    );
    expect(result.current.draggingNoteId).toBe(NOTE_ID);
    expect(send).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "note:move:cancel" }),
    );
    act(() => result.current.cancelNoteDrag(NOTE_ID));
    act(() => result.current.startNoteDrag(NOTE_ID));
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      type: "note:move:start",
      expectedGroupRevision: 3,
    });
  });
  it("start ACKより前に3枚を同じdeltaでpreviewしmap端でも距離を保つ", () => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    const snapshot = snapshotMessage([
      buildNote({ id: NOTE_ID, x: 80, y: 30 }),
      buildNote({ id: TARGET_NOTE_ID, x: 90, y: 50 }),
      buildNote({ id: STICKER_ID, x: 95, y: 60 }),
    ]);
    act(() =>
      result.current.applyMessage({
        ...snapshot,
        phase: { kind: "step", phase: 3, step: 3 },
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
      } as ServerMessage),
    );
    act(() =>
      result.current.startNoteDrag(NOTE_ID, [
        NOTE_ID,
        TARGET_NOTE_ID,
        STICKER_ID,
      ]),
    );
    act(() => result.current.moveNote(NOTE_ID, 100, 50));
    act(() => vi.advanceTimersByTime(20));
    expect(shownNotes(result.current).map((n) => [n.x, n.y])).toEqual([
      [85, 50],
      [95, 70],
      [100, 80],
    ]);
    expect(
      send.mock.calls.some(([message]) => message.type === "note:move:commit"),
    ).toBe(false);
    act(() => result.current.endNoteDrag(NOTE_ID, 100, 50));
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      type: "note:move:commit",
      operationId: DRAG_ID,
      delta: { x: 5, y: 20 },
    });
  });

  it("cancelで最新確定位置へ戻り遅延start ACKでcommitしない", () => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    act(() => result.current.moveNote(NOTE_ID, 150, 140));
    act(() => result.current.cancelNoteDrag());
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: DRAG_ID,
        status: "active",
      } as ServerMessage),
    );
    expect(shownNotes(result.current)[0].x).toBe(100);
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      type: "note:move:cancel",
    });
  });
});

describe("commit結果不明の回復", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("pointerup後の遅延start ACKとerrorでcommitを再送せず照会を継続する", () => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    act(() => result.current.endNoteDrag(NOTE_ID, 150, 140));
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: DRAG_ID,
        status: "active",
      }),
    );
    expect(
      send.mock.calls.filter(
        ([message]) => message.type === "note:move:commit",
      ),
    ).toHaveLength(1);
    send.mockClear();
    for (let i = 0; i < 10; i++)
      act(() =>
        result.current.applyMessage({
          type: "error",
          code: "invalid-message",
          operationId: DRAG_ID,
          message: "応答失敗",
        }),
      );
    expect(result.current.movePending).toBe(true);
    expect(send).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2000));
    expect(send.mock.calls).toHaveLength(1);
    expect(send.mock.calls[0][0]).toMatchObject({ type: "note:move:status" });
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: DRAG_ID,
        status: "unknown",
      }),
    );
    expect(result.current.movePending).toBe(false);
  });
  it("map版変更でpreviewを全取消し次の操作の期待版を更新する", () => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        phase: { kind: "step", phase: 3, step: 3 },
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 1,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    act(() =>
      result.current.applyMessage({
        type: "idea-map:state",
        mapRevision: 2,
        sizeLevel: 2,
        initialized: true,
        isDragging: false,
      }),
    );
    expect(result.current.draggingNoteId).toBe(null);
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      type: "note:move:cancel",
    });
    act(() => result.current.startNoteDrag(NOTE_ID));
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
      type: "note:move:start",
      expectedMapRevision: 2,
    });
  });
});

it("canvas両端の集合previewとcommit deltaを位置域へclampする", () => {
  const send = vi.fn();
  const { result } = renderHook(() =>
    useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
  );
  act(() =>
    result.current.applyMessage({
      ...snapshotMessage([
        buildNote({ id: NOTE_ID, x: -CANVAS_COORDINATE_LIMIT, y: 100 }),
        buildNote({
          id: TARGET_NOTE_ID,
          x: -CANVAS_COORDINATE_LIMIT + 40,
          y: 100,
        }),
      ]),
      moveProtocolVersion: 1,
      groupRevision: 0,
      mapRevision: 0,
    } as ServerMessage),
  );
  act(() => result.current.startNoteDrag(NOTE_ID, [NOTE_ID, TARGET_NOTE_ID]));
  act(() => result.current.endNoteDrag(NOTE_ID, CANVAS_COORDINATE_LIMIT, 100));
  expect(shownNotes(result.current).map((n) => n.x)).toEqual([
    CANVAS_COORDINATE_LIMIT - 40,
    CANVAS_COORDINATE_LIMIT,
  ]);
  expect(send.mock.calls.at(-1)?.[0]).toMatchObject({
    type: "note:move:commit",
    delta: { x: 2 * CANVAS_COORDINATE_LIMIT - 40, y: 0 },
  });
});

it("成功receiptが不可視で伏せられても成功済みのmoveを失敗表示しない", () => {
  const send = vi.fn();
  const { result } = renderHook(() =>
    useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
  );
  act(() =>
    result.current.applyMessage({
      ...snapshotMessage(),
      moveProtocolVersion: 1,
      groupRevision: 0,
      mapRevision: 0,
    } as ServerMessage),
  );
  act(() => result.current.startNoteDrag(NOTE_ID));
  act(() => result.current.endNoteDrag(NOTE_ID, 150, 140));
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: DRAG_ID,
      status: "accepted",
    }),
  );
  expect(result.current.movePending).toBe(false);
  expect(result.current.moveFeedback).toBe(null);
  expect(result.current.lastMoveReceipt).toBe(null);
});

function successfulMoveReceipt(operationId = DRAG_ID): MoveReceipt {
  return {
    operationId,
    phaseRevision: 0,
    coordinateSpace: "canvas",
    changed: true,
    before: [
      {
        noteId: NOTE_ID,
        x: 100,
        y: 120,
        positionRevision: 0,
        visibilityRevision: 0,
      },
    ],
    after: [
      {
        noteId: NOTE_ID,
        x: 150,
        y: 140,
        positionRevision: 1,
        visibilityRevision: 0,
      },
    ],
    groupsBefore: [],
    groupsAfter: [],
    groupRevisionBefore: 0,
    groupRevisionAfter: 0,
    mapRevision: 0,
    affected: [{ noteId: NOTE_ID, positionRevision: 1, visibilityRevision: 0 }],
  };
}
it("成功receiptを伏せた新操作が古い成功receiptを最後の逆操作情報として公開しない", () => {
  const send = vi.fn();
  const ids = [DRAG_ID, FONT_SIZE_OPERATION_ID];
  const { result } = renderHook(() =>
    useRoomNotes({ send, createNoteDragId: () => ids.shift() ?? DRAG_ID }),
  );
  act(() =>
    result.current.applyMessage({
      ...snapshotMessage(),
      moveProtocolVersion: 1,
      groupRevision: 0,
      mapRevision: 0,
    } as ServerMessage),
  );
  act(() => result.current.startNoteDrag(NOTE_ID));
  act(() => result.current.endNoteDrag(NOTE_ID, 150, 140));
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: DRAG_ID,
      status: "accepted",
      receipt: successfulMoveReceipt(),
    }),
  );
  expect(result.current.lastMoveReceipt?.operationId).toBe(DRAG_ID);
  act(() => result.current.startNoteDrag(NOTE_ID));
  act(() => result.current.endNoteDrag(NOTE_ID, 180, 160));
  act(() =>
    result.current.applyMessage({
      type: "note:move:result",
      operationId: FONT_SIZE_OPERATION_ID,
      status: "accepted",
    }),
  );
  expect(result.current.lastMoveReceipt).toBe(null);
  expect(result.current.moveFeedback).toBe(null);
});
it("moveProtocolVersion省略時は複数付箋の移動を開始せず、要求を送信しない", () => {
  const send = vi.fn();
  const { result } = renderHook(() => useRoomNotes({ send }));
  act(() =>
    result.current.applyMessage(
      snapshotMessage([
        buildNote({ id: NOTE_ID }),
        buildNote({ id: TARGET_NOTE_ID }),
      ]),
    ),
  );
  act(() => result.current.startNoteDrag(NOTE_ID, [NOTE_ID, TARGET_NOTE_ID]));
  act(() => result.current.moveNote(NOTE_ID, 150, 140));
  act(() => result.current.endNoteDrag(NOTE_ID, 150, 140));
  expect(send).not.toHaveBeenCalled();
  expect(result.current.draggingNoteId).toBe(null);
  expect(shownNotes(result.current)[0].x).toBe(100);
});
it.each(["position", "visibility", "phase"] as const)(
  "遅延成功receiptで%s新版の盤面を戻さない",
  (kind) => {
    const send = vi.fn();
    const { result } = renderHook(() =>
      useRoomNotes({ send, createNoteDragId: () => DRAG_ID }),
    );
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage(),
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
      } as ServerMessage),
    );
    act(() => result.current.startNoteDrag(NOTE_ID));
    act(() => result.current.endNoteDrag(NOTE_ID, 150, 140));
    const latest = buildNote({
      id: NOTE_ID,
      x: 700,
      y: 800,
      positionRevision: kind === "position" ? 2 : 0,
      visibilityRevision: kind === "visibility" ? 1 : 0,
      visibility: kind === "visibility" ? "private" : "shared",
    });
    act(() =>
      result.current.applyMessage({
        ...snapshotMessage([latest]),
        moveProtocolVersion: 1,
        groupRevision: 0,
        mapRevision: 0,
        phaseRevision: kind === "phase" ? 1 : 0,
        phase: kind === "phase" ? buildPhaseStep(2, 2) : buildPhaseStep(1),
      } as ServerMessage),
    );
    act(() =>
      result.current.applyMessage({
        type: "note:move:result",
        operationId: DRAG_ID,
        status: "accepted",
        receipt: successfulMoveReceipt(),
      }),
    );
    expect(shownNotes(result.current)[0]).toMatchObject({
      x: 700,
      y: 800,
      visibility: latest.visibility,
      positionRevision: latest.positionRevision,
      visibilityRevision: latest.visibilityRevision,
    });
    expect(result.current.movePending).toBe(false);
  },
);

describe("描画と効果の間に届いた通知 (#1545)", () => {
  // 2人が同時に別々の付箋を動かすと、相手の確定（notes:moved）が本人の画面の描画の直後、
  // 効果（useEffect）が走る前に届くことがある。その後に届く通知で、相手の確定を失わない。
  it("描画の後・効果の前に届いた相手の確定を、続く通知で巻き戻さない", () => {
    const mine = buildNote({ id: NOTE_ID, x: 10, y: 10 });
    const theirs = buildNote({ id: TARGET_NOTE_ID, x: 100, y: 100 });
    const moved = (
      note: ProtocolNote,
      x: number,
    ): Extract<ServerMessage, { type: "notes:moved" }> => ({
      type: "notes:moved",
      notes: [{ ...note, x, positionRevision: 1 }],
      groups: [],
      groupRevision: 0,
    });
    const { result, rerender } = renderHook(
      ({ step }: { step: number }) => {
        const notes = useRoomNotes({ send: () => true });
        const { applyMessage } = notes;
        const sent = useRef({ moved: false, revision: false });
        // 描画の確定直後（効果の前）に届いた相手の確定。
        useLayoutEffect(() => {
          if (step !== 1 || sent.current.moved) return;
          sent.current.moved = true;
          applyMessage(moved(theirs, 300));
        }, [applyMessage, step]);
        // 効果の後に届いた別の通知。
        useEffect(() => {
          if (step !== 1 || sent.current.revision) return;
          sent.current.revision = true;
          applyMessage({ type: "group:revision", groupRevision: 0 });
        }, [applyMessage, step]);
        return notes;
      },
      { initialProps: { step: 0 } },
    );
    act(() => result.current.applyMessage(snapshotMessage([mine, theirs])));
    act(() => {
      result.current.applyMessage(moved(mine, 50));
      rerender({ step: 1 });
    });
    const x = (id: string) =>
      shownNotes(result.current).find((note) => note.id === id)?.x;
    expect(x(NOTE_ID)).toBe(50);
    expect(x(TARGET_NOTE_ID)).toBe(300);
  });
});

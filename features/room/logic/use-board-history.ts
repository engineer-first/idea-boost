import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { ClientMessage } from "@/contracts/room-protocol";
import type { useDeleteUndo, useMoveHistory } from "@/features/notes";
import { boardImageUndoFirst } from "./board-image-undo-order";
import type { MoveHistoryControlsState } from "./move-history-controls-state";
import { type HistorySource, pickRedo } from "./shape-history-order";
import type { useBoardImages } from "./use-board-images";
import type { useBoardShapes } from "./use-board-shapes";
import { changesBoard, type useMindMapHistory } from "./use-mind-map-history";

type BoardHistoryInput = {
  moveHistory: ReturnType<typeof useMoveHistory>;
  deleteUndo: Pick<
    ReturnType<typeof useDeleteUndo>,
    "canUndo" | "count" | "latestAt" | "observeOutgoing"
  >;
  /** 最後に消した付箋を戻す。 */
  onUndelete: () => void;
  mindMapHistory: ReturnType<typeof useMindMapHistory>;
  images: Pick<ReturnType<typeof useBoardImages>, "undoAt" | "undo">;
  shapes: Pick<
    ReturnType<typeof useBoardShapes>,
    "undoAt" | "redoAt" | "undo" | "redo"
  >;
  /** 枝の形で付箋を並べている部屋か（マインドマップ）。 */
  autoLayout: boolean;
  isDraggingNote: boolean;
};

const at = (time: number | null) => time ?? Number.NEGATIVE_INFINITY;

/**
 * 「元に戻す」「やり直す」を 1 組のボタンにまとめる。付箋の移動・消した付箋・画面のカード・
 * マインドマップの枝・図形は、それぞれが自分の履歴を持つ。ここは、次に戻す・やり直すのがどれかだけを決める。
 */
export function useBoardHistory({
  moveHistory,
  deleteUndo,
  onUndelete,
  mindMapHistory,
  images,
  shapes,
  autoLayout,
  isDraggingNote,
}: BoardHistoryInput): {
  controls: MoveHistoryControlsState;
  /** 送った操作を、それぞれの履歴に映す。 */
  observeOutgoing: (message: ClientMessage) => void;
} {
  const notifications = useTranslations("app.notifications");
  const mindMapMessages = useTranslations("app.freeBoard.mindMap");
  const imageMessages = useTranslations("app.boardImages");
  const shapeMessages = useTranslations("app.freeBoard.shapes");
  // マインドマップの部屋で、戻した順（マインドマップの操作か、それ以外か）。やり直すは新しい順にたどる。
  // 新しく板を変えたら、やり直せるものは無くなる。
  const [undoSources, setUndoSources] = useState<readonly ("map" | "other")[]>(
    [],
  );
  // 図形・文字とほかの操作を元に戻した順。やり直しはその逆の順に行う。
  const undoOrderRef = useRef<HistorySource[]>([]);
  // ほかの履歴（移動・画面のカード）を戻す・やり直す送信は、新しい操作として数えない。
  const replayingOtherRef = useRef(false);
  const replayingOther = (run: () => unknown) => {
    replayingOtherRef.current = true;
    try {
      return run();
    } finally {
      replayingOtherRef.current = false;
    }
  };
  const observeOutgoing = (message: ClientMessage) => {
    moveHistory.observeOutgoing(message);
    deleteUndo.observeOutgoing(message);
    if (replayingOtherRef.current) return;
    mindMapHistory.observeOutgoing(message);
    if (changesBoard(message))
      setUndoSources((current) => (current.length === 0 ? current : []));
  };

  // 付箋の移動・消した付箋・画面・図形の操作のうち、次に戻る操作の時刻で比べ、新しいほうを先に戻す。
  const noteUndoAt = Math.max(
    at(moveHistory.undoEntryAt),
    at(deleteUndo.latestAt),
  );
  const imageUndoFirst = boardImageUndoFirst({
    imageAt: images.undoAt,
    noteAt: Number.isFinite(noteUndoAt) ? noteUndoAt : null,
  });
  // マインドマップの枝・本文の操作がいちばん新しければ、それを先に戻す。
  const mindMapUndoFirst =
    mindMapHistory.undoAt !== null &&
    mindMapHistory.undoAt > Math.max(noteUndoAt, at(images.undoAt));
  // 図形・文字の操作がいちばん新しければ、それを先に戻す。やり直しは、図形を戻した後にほかを戻して
  // いなければ（ほかにやり直せるものが無いときも）図形を先にやり直す。
  const latestOtherUndoAt = Math.max(
    noteUndoAt,
    at(images.undoAt),
    at(mindMapHistory.undoAt),
  );
  const shapeUndoFirst =
    shapes.undoAt !== null && shapes.undoAt > latestOtherUndoAt;

  // マインドマップの部屋では、戻した順を新しいほうからやり直す。戻した後に板を変えたら、やり直さない。
  const popUndoSource = () => setUndoSources((current) => current.slice(0, -1));
  const redoOther = (): Pick<
    MoveHistoryControlsState,
    "redo" | "onRedo" | "redoName" | "redoDescription"
  > => {
    if (!autoLayout)
      return { redo: moveHistory.redoState, onRedo: moveHistory.redo };
    const source = undoSources.at(-1);
    if (source === "map" && mindMapHistory.canRedo)
      return {
        redo: {
          label: mindMapMessages("redo"),
          reason: null,
          disabled: mindMapHistory.pending,
        },
        onRedo: () => {
          if (mindMapHistory.redo() !== "none") popUndoSource();
        },
        redoName: mindMapMessages("redoName"),
        redoDescription: mindMapMessages("redo"),
      };
    if (source === "other")
      return {
        redo: moveHistory.redoState,
        onRedo: () => {
          popUndoSource();
          replayingOther(moveHistory.redo);
        },
      };
    return {
      redo: { ...moveHistory.redoState, reason: null, disabled: true },
      onRedo: () => {},
    };
  };
  // 元に戻したら、どちらを戻したかを控える（マインドマップの部屋だけ）。図形・文字のやり直しと
  // どちらを先にやり直すかに使うので、戻した順も控える。
  const undoFrom = (source: "map" | "other", run: () => unknown) => () => {
    undoOrderRef.current = [...undoOrderRef.current, "other"];
    const result = source === "map" ? run() : replayingOther(run);
    if (source === "map" && result !== "sent") return;
    if (autoLayout) setUndoSources((current) => [...current, source]);
  };
  const undoOther = (): Pick<
    MoveHistoryControlsState,
    "undo" | "pending" | "onUndo" | "undoName" | "undoDescription"
  > => {
    if (mindMapUndoFirst)
      return {
        undo: {
          label: mindMapMessages("undo"),
          reason: null,
          disabled: false,
        },
        pending: mindMapHistory.pending,
        onUndo: undoFrom("map", mindMapHistory.undo),
        undoName: notifications("undo"),
        undoDescription: mindMapMessages("undo"),
      };
    // 最後の自分の操作が画面のカードなら、元に戻すで画面の操作を戻す。
    if (imageUndoFirst)
      return {
        undo: { label: imageMessages("undo"), reason: null, disabled: false },
        pending: false,
        onUndo: undoFrom("other", images.undo),
        undoName: notifications("undo"),
        undoDescription: imageMessages("undo"),
      };
    // 戻せる移動が無く、消した付箋があれば、元に戻すで消した付箋を戻す。
    if (
      !moveHistory.hasUndoEntry &&
      !moveHistory.pending &&
      !isDraggingNote &&
      deleteUndo.canUndo
    )
      return {
        undo: {
          label: notifications("undeleteNotes", { count: deleteUndo.count }),
          reason: null,
          disabled: false,
        },
        pending: false,
        onUndo: undoFrom("other", onUndelete),
        undoName: notifications("undo"),
        undoDescription: notifications("undeleteDescription"),
      };
    return {
      undo: moveHistory.undoState,
      pending: moveHistory.pending,
      onUndo: undoFrom("other", moveHistory.undo),
    };
  };

  // 図形・文字の操作が次に戻る・やり直す操作なら、元に戻す・やり直すをそれに差し替える。
  const other = { ...undoOther(), ...redoOther() };
  const shapeRedoFirst =
    pickRedo({
      sources: undoOrderRef.current,
      shapeRedoAt: shapes.redoAt,
      latestOtherUndoAt,
      otherCanRedo: !other.redo.disabled,
    }) === "shape";
  // やり直したら、戻した順の控えの最後を除く。
  const popUndoOrder = () => {
    undoOrderRef.current = undoOrderRef.current.slice(0, -1);
  };
  const controls: MoveHistoryControlsState = {
    ...other,
    onRedo: () => {
      popUndoOrder();
      other.onRedo();
    },
    ...(shapeUndoFirst
      ? {
          undo: {
            label: shapeMessages("undo"),
            reason: null,
            disabled: false,
          },
          pending: false,
          onUndo: () => {
            undoOrderRef.current = [...undoOrderRef.current, "shape"];
            shapes.undo();
          },
          undoName: notifications("undo"),
          undoDescription: shapeMessages("undo"),
        }
      : {}),
    ...(shapeRedoFirst
      ? {
          redo: {
            label: shapeMessages("redo"),
            reason: null,
            disabled: false,
          },
          onRedo: () => {
            popUndoOrder();
            shapes.redo();
          },
          redoName: shapeMessages("redoName"),
          redoDescription: shapeMessages("redo"),
        }
      : {}),
  };
  return { controls, observeOutgoing };
}

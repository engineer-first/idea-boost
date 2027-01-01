import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BoardBranch, BoardBranchSide } from "@/contracts/board-branch";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { useRoomNotes } from "@/features/notes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import type { BranchToolAction } from "./free-board-branches";
import type { MindMapDropIntent } from "./mind-map-drop";
import { type PendingGrow, savedGrowNoteIds } from "./pending-grows";
import {
  applyBoardBranchServerMessage,
  applyBoardBranchSideServerMessage,
} from "./room-reducer";
import type { BranchGrowSettled } from "./use-branch-drafts";

// 掴んで離した並べ替えを、届くまで先に並べておく長さ。
const PENDING_BRANCH_MOVE_MS = 3_000;

// 枝を伸ばせなかった文を帯に出す形にする（長い文は 80 字で切る）。
function growFailedContent(contents: readonly string[]): string {
  const joined = contents.filter((content) => content !== "").join("、");
  return joined.length > 80 ? `${joined.slice(0, 80)}…` : joined;
}

const reportBranchTool = (action: BranchToolAction) => {
  void captureAnalyticsEvent("branch_tool_used", { action });
};

/**
 * 付箋をつなぐ枝を、伸ばす・つなぐ・外す・掴んで並べ替える。届くまでの間だけ、この画面の枝を先に変える。
 * 枝の形で並べる部屋では、掴んだ付箋を離したときに、位置を保存するか枝を変えるかもここで決める。
 */
export function useBoardBranchEdits({
  send,
  branches: savedBranches,
  leftBranches: savedLeftBranches,
  layoutOn,
  notes,
  currentUserId,
  onGrowFailed,
}: {
  send: (message: ClientMessage) => unknown;
  branches: BoardBranch[];
  leftBranches: ReadonlySet<string>;
  /** 枝の形で付箋を並べている部屋か（マインドマップ）。 */
  layoutOn: boolean;
  notes: Pick<
    ReturnType<typeof useRoomNotes>,
    "startNoteDrag" | "cancelNoteDrag" | "endNoteDrag"
  >;
  currentUserId: string;
  onGrowFailed: (message: string) => void;
}) {
  const t = useTranslations("app.freeBoard.branch");
  // 子の付箋の置き場所はサーバーが親の右に決める。
  // 枝の先に書いた文は、送った時点で欄から消える。断られたら、その文を添えて知らせる。
  const pendingGrowsRef = useRef(
    new Map<string, PendingGrow & { onSettled?: BranchGrowSettled }>(),
  );
  // この画面に届いた付箋。つなぎ直した板で、返事を待っていた枝の付箋と見分ける。
  const receivedNoteIdsRef = useRef<Set<string>>(new Set());
  const grow = useCallback(
    (
      parentId: string,
      content: string,
      onSettled?: BranchGrowSettled,
      side?: BoardBranchSide,
    ) => {
      const operationId = crypto.randomUUID();
      const sent =
        send({
          type: "branch:grow",
          parentId,
          content,
          operationId,
          ...(side === "left" ? { side } : {}),
        }) !== false;
      if (sent)
        pendingGrowsRef.current.set(operationId, { content, onSettled });
      return sent;
    },
    [send],
  );
  const notifyLost = (contents: readonly string[]) => {
    if (contents.length > 0)
      onGrowFailed(t("growFailed", { content: growFailedContent(contents) }));
  };
  /** 枝の返事を受け取る。枝の断りならここで知らせ、true を返す。 */
  const applyMessage = (message: ServerMessage): boolean => {
    const pendingGrows = pendingGrowsRef.current;
    if (message.type === "note:inserted" && message.operationId !== undefined) {
      const pending = pendingGrows.get(message.operationId);
      pendingGrows.delete(message.operationId);
      pending?.onSettled?.(message.note.id);
    }
    // つなぎ直したら、返事の来ない枝は待たない。付箋になっていれば届いた物として続け、
    // なっていなければ、その文と、下に書いて送れずに捨てた子・孫の文を知らせる。
    if (message.type === "snapshot") {
      const grows = [...pendingGrows.values()];
      pendingGrows.clear();
      const savedIds = savedGrowNoteIds(
        grows,
        message.notes,
        currentUserId,
        receivedNoteIdsRef.current,
      );
      const lost = grows.flatMap((pending, index) =>
        savedIds[index] === null
          ? [pending.content, ...(pending.onSettled?.(null) ?? [])]
          : [],
      );
      notifyLost(lost);
      // snapshot を畳み終わるまでは何も送れない（use-room-connection.ts）。待っていた子・孫を
      // 送れるよう、付箋になっていた枝は畳み終えてから続ける。
      queueMicrotask(() => {
        const unsent = grows.flatMap((pending, index) => {
          const savedId = savedIds[index];
          return savedId === null ? [] : (pending.onSettled?.(savedId) ?? []);
        });
        if (unsent.length > 0) notifyLost([...lost, ...unsent]);
      });
      receivedNoteIdsRef.current = new Set(
        message.notes.map((note) => note.id),
      );
    }
    if (message.type === "note:inserted")
      receivedNoteIdsRef.current.add(message.note.id);
    if (message.type !== "error" || message.operationId === undefined)
      return false;
    const refused = pendingGrows.get(message.operationId);
    if (!refused) return false;
    pendingGrows.delete(message.operationId);
    // 断られた付箋と、その下に書いて送れずに捨てた子・孫の文を、まとめて知らせる。
    notifyLost([refused.content, ...(refused.onSettled?.(null) ?? [])]);
    return true;
  };

  const connect = useCallback(
    (parentId: string, childId: string, side?: BoardBranchSide) =>
      send({
        type: "branch:connect",
        parentId,
        childId,
        ...(side === "left" ? { side } : {}),
      }),
    [send],
  );
  const disconnect = useCallback(
    (childId: string) => send({ type: "branch:disconnect", childId }),
    [send],
  );

  // 掴んで離した並べ替え・つなぎ直しは、届くまでこの画面だけ先に並べる（元の場所へ戻りかけない）。
  // 枝が届いて変わったら（または届かずに時間が過ぎたら）外す。
  const [pendingMove, setPendingMove] = useState<{
    base: BoardBranch[];
    messages: Extract<
      ServerMessage,
      { type: "branch:added" | "branch:reordered" | "branch:sided" }
    >[];
  } | null>(null);
  const branches = useMemo(
    () =>
      pendingMove?.base === savedBranches
        ? pendingMove.messages.reduce(
            applyBoardBranchServerMessage,
            savedBranches,
          )
        : savedBranches,
    [pendingMove, savedBranches],
  );
  // 根の反対側へ運んだ向きも、届くまでこの画面だけ先に変える。
  const leftBranches = useMemo(
    () =>
      pendingMove?.base === savedBranches
        ? pendingMove.messages.reduce(
            applyBoardBranchSideServerMessage,
            savedLeftBranches,
          )
        : savedLeftBranches,
    [pendingMove, savedBranches, savedLeftBranches],
  );
  useEffect(() => {
    if (!pendingMove) return;
    const timer = setTimeout(
      () => setPendingMove(null),
      PENDING_BRANCH_MOVE_MS,
    );
    return () => clearTimeout(timer);
  }, [pendingMove]);

  // 掴んでいる付箋を今離したら何をするか（盤面が線や輪で見せている内容）。
  const dropIntentRef = useRef<MindMapDropIntent | null>(null);
  const setDropIntent = useCallback((intent: MindMapDropIntent | null) => {
    dropIntentRef.current = intent;
  }, []);
  // 並べる部屋で掴んだ付箋を離したとき。子の付箋は置いた位置を保存せず（並びの場所へ戻る）、
  // 盤面が見せていた並べ替え・つなぎ直しを送る。別の付箋へつなぐ根も、つないだ先の並びに入るので保存しない。
  const dropContextRef = useRef({ on: layoutOn, branches: savedBranches });
  useLayoutEffect(() => {
    dropContextRef.current = { on: layoutOn, branches: savedBranches };
  });
  // 並べる部屋で子の付箋を掴んだら、選んでいるほかの付箋は動かさない（離すと子は並びへ戻り、
  // 一緒に動かした根まで取り消さないため）。
  const multiDragRef = useRef(false);
  const startNoteDrag = useCallback(
    (noteId: string, selectedNoteIds?: readonly string[]) => {
      const { on, branches: current } = dropContextRef.current;
      const child = on && current.some((branch) => branch.childId === noteId);
      const targets = child ? [noteId] : selectedNoteIds;
      multiDragRef.current = (targets?.length ?? 1) > 1;
      notes.startNoteDrag(noteId, targets);
    },
    [notes.startNoteDrag],
  );
  const endNoteDrag = useCallback(
    (noteId: string, x: number, y: number) => {
      const drop =
        dropIntentRef.current?.childId === noteId
          ? dropIntentRef.current
          : null;
      dropIntentRef.current = null;
      const { on, branches: current } = dropContextRef.current;
      // つなぐ・並べ替えるを先に送り、ほかの人の画面で一度元の場所へ戻らないようにする。
      if (drop) {
        const beforeChildId =
          drop.kind === "reorder" ? drop.beforeChildId : null;
        // 根の反対側へ運んだ・根の左へつないだときだけ向きを送る。
        const side =
          drop.kind === "reorder"
            ? drop.side
            : current.some((branch) => branch.childId === drop.parentId)
              ? undefined
              : drop.side;
        const sent =
          send({
            type: "branch:connect",
            parentId: drop.parentId,
            childId: drop.childId,
            beforeChildId,
            ...(side ? { side } : {}),
          }) !== false;
        const parentChanged = !current.some(
          (branch) =>
            branch.childId === drop.childId &&
            branch.parentId === drop.parentId,
        );
        if (sent)
          setPendingMove({
            base: current,
            messages: [
              ...(parentChanged
                ? [
                    {
                      type: "branch:added" as const,
                      branch: {
                        parentId: drop.parentId,
                        childId: drop.childId,
                      },
                    },
                  ]
                : []),
              ...(side
                ? [
                    {
                      type: "branch:sided" as const,
                      childId: drop.childId,
                      side,
                    },
                  ]
                : []),
              {
                type: "branch:reordered" as const,
                childId: drop.childId,
                beforeChildId,
              },
            ],
          });
        reportBranchTool(drop.kind === "reorder" ? "reorder" : "connect");
      }
      // 子の付箋は置いた位置を保存しない（並びの場所へ戻る）。1 枚だけ掴んで別の付箋へつなぐ根も、
      // つないだ先の並びに入るので保存しない。複数を一緒に動かしたときは、ほかの付箋の移動を残す。
      const placedByLayout =
        on &&
        (current.some((branch) => branch.childId === noteId) ||
          (drop !== null && !multiDragRef.current));
      if (placedByLayout) notes.cancelNoteDrag(noteId);
      else notes.endNoteDrag(noteId, x, y);
    },
    [notes.cancelNoteDrag, notes.endNoteDrag, send],
  );
  const cancelNoteDrag = useCallback(
    (noteId: string) => {
      dropIntentRef.current = null;
      notes.cancelNoteDrag(noteId);
    },
    [notes.cancelNoteDrag],
  );

  return {
    /** 届く前の並べ替えも映した枝。 */
    branches,
    leftBranches,
    applyMessage,
    noteDrag: {
      onNoteDragStart: startNoteDrag,
      onNoteDragEnd: endNoteDrag,
      onNoteDragCancel: cancelNoteDrag,
    },
    /** 盤面（RoomBoardView）に渡す。 */
    board: {
      branches,
      leftBranches,
      onGrowBranch: grow,
      onConnectBranch: connect,
      onDisconnectBranch: disconnect,
      onMindMapDropIntent: setDropIntent,
      onBranchToolUsed: reportBranchTool,
    },
  };
}

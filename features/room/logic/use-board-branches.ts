"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "@/contracts/board";
import {
  type BoardBranch,
  type BoardBranchSide,
  descendantsOf,
} from "@/contracts/board-branch";
import type { NoteStyle } from "@/contracts/note-style";
import type { Note, NoteBranchKey } from "@/features/notes";
import { branchNavigationTarget } from "./branch-keyboard";
import type { CanvasBounds } from "./canvas-camera";
import {
  type BranchToolAction,
  hiddenByCollapse,
  sidesOf,
} from "./free-board-branches";
import { type MindMapDropIntent, mindMapDropIntent } from "./mind-map-drop";
import {
  applyMindMapLayout,
  boardNoteSize,
  followMovingNotes,
  layoutMindMap,
} from "./mind-map-layout";
import {
  BRANCH_DRAFT_ID,
  type BranchGrowSettled,
  useBranchDrafts,
} from "./use-branch-drafts";

const NO_IDS: ReadonlySet<string> = new Set();
const NO_NOTES: readonly Note[] = [];
const EMPTY_NOTE = { content: "", fontSize: NOTE_DEFAULT_FONT_SIZE };

export type BoardBranches = ReturnType<typeof useBoardBranches>;

// フリーボードの枝。たたむ・枝の先に書きかけを出して書き続ける・自動で並べる部屋で
// 書きかけも足して並べ直し、掴んだ枝を持ち運ぶ、を持つ。どれもこの画面だけのことで、
// 保存した位置は変えない。
export function useBoardBranches({
  available,
  autoLayout,
  canGrow,
  disconnected,
  notes,
  boardNotes,
  branches,
  leftBranches,
  noteStyle,
  selectionIds,
  heldNoteId,
  startNoteId,
  onSelect,
  onGrow,
  onPlaceNotes,
  onRevealBounds,
  onDropIntent,
  onStartHandled,
  onToolUsed,
}: {
  // 枝のあるボードか。
  available: boolean;
  // 枝の形で自動に並べる部屋か（マインドマップ）。
  autoLayout: boolean;
  // いま枝を足せるか。選ぶ道具で、つながっていて、決める・投票の間でないとき。
  canGrow: boolean;
  disconnected: boolean;
  // ほかの人が動かしている途中の位置を重ねた付箋と、重ねる前の付箋。
  notes: Note[];
  boardNotes: Note[];
  branches: readonly BoardBranch[];
  leftBranches: ReadonlySet<string>;
  noteStyle: NoteStyle;
  selectionIds: readonly string[];
  // 自分が掴んでいる付箋。
  heldNoteId: string | null;
  // マインドマップの真ん中の付箋。板に載ったら 1 回だけ、子の書きかけを出す。
  startNoteId: string | null | undefined;
  onSelect: (noteId: string | null) => void;
  onGrow:
    | ((
        parentId: string,
        content: string,
        onSettled: BranchGrowSettled,
        side?: BoardBranchSide,
      ) => boolean)
    | undefined;
  onPlaceNotes:
    | ((placements: { id: string; x: number; y: number }[]) => void)
    | undefined;
  onRevealBounds: ((bounds: CanvasBounds) => void) | undefined;
  onDropIntent: ((intent: MindMapDropIntent | null) => void) | undefined;
  onStartHandled: (() => void) | undefined;
  onToolUsed: ((action: BranchToolAction) => void) | undefined;
}) {
  // たたむのは押した人の画面だけで、ほかの人の板は変えない。
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(NO_IDS);
  const hiddenNoteIds = available
    ? hiddenByCollapse(branches, collapsed)
    : NO_IDS;
  const toggleCollapse = (noteId: string, counted = true) => {
    const collapsing = !collapsed.has(noteId);
    // 隠れる付箋を選んだままにしない（見えないまま動かしたり数えたりしない）。
    if (collapsing) {
      const hiding = new Set(descendantsOf(branches, noteId));
      if (selectionIds.some((id) => hiding.has(id))) onSelect(null);
    }
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
    if (counted) onToolUsed?.(collapsing ? "collapse" : "expand");
  };
  // 子がいなくなった付箋は、たたんだ印を外す（あとで子をつないだときにいきなり隠さない）。
  useEffect(() => {
    setCollapsed((current) => {
      const parents = new Set(branches.map((branch) => branch.parentId));
      const next = new Set([...current].filter((id) => parents.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [branches]);

  const selectByKey = useSelectByKey(selectionIds, onSelect);
  // 自分の書きかけから届いた付箋は、書きかけと入れ替わるだけなので、ふわっと出さない。
  const ownGrownNoteIdsRef = useRef(new Set<string>());
  const shownNotes = available
    ? notes.filter(
        (note) => note.visibility === "shared" && !hiddenNoteIds.has(note.id),
      )
    : NO_NOTES;
  // 自動で並べる部屋の書きかけは、並べた後の場所が決まってから見える所へ寄せる。
  const revealDraftRef = useRef(false);
  // 枝の先の書きかけ。Tab・Enter・端の＋で、その場に書きかけの付箋を出して書き続ける。
  const drafts = useBranchDrafts({
    notes: shownNotes,
    branches,
    left: leftBranches,
    grow: (parentId, content, onSettled, side) => {
      if (!onGrow) return false;
      // 畳んだ枝に足したら、足した付箋が見えるように広げる。
      if (collapsed.has(parentId)) toggleCollapse(parentId, false);
      const sent = onGrow(
        parentId,
        content,
        (childId) => {
          if (childId !== null) ownGrownNoteIdsRef.current.add(childId);
          return onSettled?.(childId) ?? [];
        },
        side,
      );
      if (sent) onToolUsed?.("grow");
      return sent;
    },
    select: selectByKey,
    reveal: (bounds) => {
      if (autoLayout) revealDraftRef.current = true;
      else onRevealBounds?.(bounds);
    },
  });
  const draft = available ? drafts.draft : null;
  const pending = available ? drafts.pending() : [];
  // 板の枝に、この画面だけの枝を足す。足して届いたが枝がまだ届いていない付箋、
  // 確定して送りまだ届かない付箋、書きかけの順。
  const shownBranches: BoardBranch[] = [
    ...branches,
    ...(available ? drafts.arrived() : []),
    ...pending.map((note) => ({ parentId: note.parentRef, childId: note.id })),
    ...(draft ? [{ parentId: draft.parentRef, childId: BRANCH_DRAFT_ID }] : []),
  ];
  const ownBranches = shownBranches.length > branches.length;
  // 根の左へ伸ばした枝の子。届いた分に、この画面だけの書きかけ・届く前の付箋を足す。
  const draftLeft = autoLayout ? drafts.left() : [];
  const left: ReadonlySet<string> =
    draftLeft.length > 0
      ? new Set([...leftBranches, ...draftLeft])
      : leftBranches;
  // 板の付箋はコンテナが並べ終えて渡すが、書きかけ・送ってまだ届かない付箋・たたんだ枝は
  // この画面だけのものなので、ここで足して並べ直す。
  // 掴んでいる途中の位置ではなく掴む前の位置で並べ、掴んだ枝は後で持ち運ぶ。
  const positions =
    autoLayout && (ownBranches || hiddenNoteIds.size > 0)
      ? layoutMindMap(
          [
            ...boardNotes.filter(
              (note) =>
                note.visibility === "shared" && !hiddenNoteIds.has(note.id),
            ),
            ...pending,
            ...(draft
              ? [{ ...EMPTY_NOTE, ...draft, id: BRANCH_DRAFT_ID }]
              : []),
          ].map((note) => toBox(note, noteStyle)),
          shownBranches,
          { last: BRANCH_DRAFT_ID, left },
        )
      : null;
  const laidOutNotes = positions ? applyMindMapLayout(notes, positions) : notes;
  // 掴んでいる（自分・ほかの人が動かしている途中の）付箋。枝につながる付箋なら、子孫も同じだけずらして
  // 枝ごと持ち運ぶ。並べた場所（slots）は掴む前の場所で、離すと並べ替え・つなぎ直し・元へ戻すを決める。
  const branchNoteIds = new Set(
    branches.flatMap((branch) => [branch.parentId, branch.childId]),
  );
  const held = new Map<string, { x: number; y: number }>();
  const slots = new Map<string, { x: number; y: number }>();
  if (autoLayout) {
    const shownById = new Map(notes.map((note) => [note.id, note]));
    for (const note of boardNotes) {
      const slot = positions?.get(note.id) ?? note;
      slots.set(note.id, { x: slot.x, y: slot.y });
      const shown = shownById.get(note.id);
      if (
        shown &&
        branchNoteIds.has(note.id) &&
        (shown.x !== note.x || shown.y !== note.y)
      )
        held.set(note.id, { x: shown.x, y: shown.y });
    }
  }
  const placedNotes =
    held.size > 0
      ? applyMindMapLayout(
          laidOutNotes,
          followMovingNotes(slots, held, branches),
        )
      : laidOutNotes;
  // 自分が掴んでいる付箋を今離したら何をするか（並べ替え・つなぎ直し）。線や輪で先に見せ、離したときにコンテナが送る。
  const dropIntent: MindMapDropIntent | null =
    autoLayout && heldNoteId !== null && held.has(heldNoteId)
      ? mindMapDropIntent({
          boxes: placedNotes
            .filter(
              (note) =>
                note.visibility === "shared" && !hiddenNoteIds.has(note.id),
            )
            .map((note) => toBox(note, noteStyle)),
          slots,
          branches,
          left: leftBranches,
          draggedId: heldNoteId,
        })
      : null;
  const dropIntentKey = dropIntent ? JSON.stringify(dropIntent) : "";
  const dropIntentRef = useRef(dropIntent);
  dropIntentRef.current = dropIntent;
  // 描いた直後に知らせる（次のこまより前に離されても、見えている線と同じことをする）。
  useLayoutEffect(() => {
    onDropIntent?.(dropIntentKey === "" ? null : dropIntentRef.current);
  }, [dropIntentKey, onDropIntent]);
  // 書きかけと、確定して送りまだ板に届いていない付箋の、盤面に描く位置と大きさ。
  const draftBox = draft && {
    ...toBox(
      { ...EMPTY_NOTE, ...(positions?.get(BRANCH_DRAFT_ID) ?? draft) },
      noteStyle,
    ),
    id: BRANCH_DRAFT_ID,
  };
  const pendingNotes = pending.map((note) => {
    const { x, y } = positions?.get(note.id) ?? note;
    return { ...toBox({ ...note, x, y }, noteStyle), content: note.content };
  });
  useLayoutEffect(() => {
    if (!revealDraftRef.current) return;
    revealDraftRef.current = false;
    if (draftBox) {
      const { x, y, width, height } = draftBox;
      onRevealBounds?.({ x, y, width, height });
    }
  });
  // 開いた後に新しく出た付箋（ほかの人が足した・戻した付箋）。マインドマップでは、ふわっと出す。
  // ふわっと出し終えた付箋もここに足し、たたんだ枝を開き直したときに出し直さない。
  const mountedNoteIdsRef = useRef<Set<string> | null>(null);
  if (autoLayout && mountedNoteIdsRef.current === null)
    mountedNoteIdsRef.current = new Set(notes.map((note) => note.id));
  const mountedNoteIds = mountedNoteIdsRef.current;
  const enteringNoteIds: ReadonlySet<string> =
    autoLayout && mountedNoteIds !== null
      ? new Set(
          notes
            .filter(
              (note) =>
                !mountedNoteIds.has(note.id) &&
                !ownGrownNoteIdsRef.current.has(note.id),
            )
            .map((note) => note.id),
        )
      : NO_IDS;
  // 自動で並べる部屋で枝が外れて根になる付箋は、今見えている所に置いてから外す・消す
  // （根は保存した位置に描くので、置かずに外すと前に置かれた所へ飛ぶ）。
  const pinAsRoots = (ids: readonly string[]) => {
    if (!autoLayout || !onPlaceNotes) return;
    const shown = ids.flatMap((id) => {
      const note = placedNotes.find((candidate) => candidate.id === id);
      return note ? [{ id, x: note.x, y: note.y }] : [];
    });
    if (shown.length > 0) onPlaceNotes(shown);
  };
  const pinChildrenOf = (parentIds: readonly string[]) => {
    const removing = new Set(parentIds);
    pinAsRoots(
      branches
        .filter(
          (branch) =>
            removing.has(branch.parentId) && !removing.has(branch.childId),
        )
        .map((branch) => branch.childId),
    );
  };
  // 枝を足せるのは、キー・端の＋・真ん中の付箋のどれでも同じとき。
  const growable = available && canGrow;
  const childIds = new Set(branches.map((branch) => branch.childId));
  const sideOf = sidesOf(branches, autoLayout ? leftBranches : undefined);
  // 付箋の＋を出す側。マインドマップの根は左右の両方に出し、ほかは枝の伸びる側に出す。
  // その側に子があれば、＋は線の結び目の外に置く。
  const growHandlesOf = (
    noteId: string,
  ): { side: BoardBranchSide; hasChildren: boolean }[] => {
    const sides: BoardBranchSide[] = !autoLayout
      ? ["right"]
      : childIds.has(noteId)
        ? [sideOf(noteId)]
        : ["right", "left"];
    return sides.map((side) => ({
      side,
      hasChildren: branches.some(
        (branch) =>
          branch.parentId === noteId && sideOf(branch.childId) === side,
      ),
    }));
  };
  // 選んだ付箋で押した Tab・Enter・矢印。足すか、枝をたどって選び直す。
  const onKey = (noteId: string, key: NoteBranchKey): boolean => {
    if (key === "child" || key === "sibling")
      return growable && drafts.open(key, noteId);
    if (!available) return false;
    const target = branchNavigationTarget(noteId, key, shownNotes, branches);
    if (target === null) return true;
    selectByKey(target);
    const note = shownNotes.find((candidate) => candidate.id === target);
    if (note)
      onRevealBounds?.({
        x: note.x,
        y: note.y,
        width: NOTE_WIDTH,
        height: getNoteHeight(note.content, note.fontSize),
      });
    return true;
  };
  // マインドマップの真ん中の付箋が板に載ったら 1 回だけ扱う。枝を使えるときだけ子の書きかけを出し、
  // どちらでも親に返す。
  // つながる前に載ったときは、つながってから出す（真ん中の付箋は書き始める所なので）。
  // ほかの理由（ペン・投票）で足せないときは待たずに済ませ、後から突然出さない。
  const startToOpen =
    startNoteId != null &&
    notes.some((note) => note.id === startNoteId) &&
    (!available || !disconnected)
      ? startNoteId
      : null;
  const openStart = useEffectEvent((noteId: string) => {
    // 真ん中の付箋は部屋を開いたカメラが見せるので、ここでは寄せない（寄せる動きとぶつけない）。
    if (growable) drafts.open("child", noteId, { reveal: false });
    onStartHandled?.();
  });
  useEffect(() => {
    if (startToOpen !== null) openStart(startToOpen);
  }, [startToOpen]);

  return {
    available,
    autoLayout,
    growable,
    branches,
    leftBranches,
    // 並べた位置・掴んで運んでいる位置に置き換えた付箋。
    notes: placedNotes,
    hiddenNoteIds,
    collapsed,
    toggleCollapse,
    // 隠れている付箋が見えるよう、上にあるたたんだ枝を広げる。
    revealHidden: (noteId: string) =>
      setCollapsed(
        (current) =>
          new Set(
            [...current].filter(
              (id) => !descendantsOf(branches, id).includes(noteId),
            ),
          ),
      ),
    drafts,
    draft,
    draftBox,
    pendingNotes,
    // この画面だけの書きかけ・届く前の付箋も足した枝と、根の左へ伸ばした枝の子。
    shownBranches,
    left,
    dropIntent,
    enteringNoteIds,
    markEntered: (noteId: string) => {
      mountedNoteIdsRef.current?.add(noteId);
    },
    pinAsRoots,
    pinChildrenOf,
    growHandlesOf,
    onKey,
  };
}

function toBox<
  T extends {
    id?: string;
    x: number;
    y: number;
    content: string;
    fontSize: number;
  },
>(note: T, noteStyle: NoteStyle) {
  return {
    id: note.id as T["id"],
    x: note.x,
    y: note.y,
    ...boardNoteSize(note, noteStyle),
  };
}

// キーで選び直した付箋へ、描いた後にフォーカスを移す（付箋のキーを続けて受けるため）。
function useSelectByKey(
  selectionIds: readonly string[],
  onSelect: (noteId: string | null) => void,
): (noteId: string | null) => void {
  const focusNoteRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const noteId = focusNoteRef.current;
    if (noteId === null) return;
    if (!selectionIds.includes(noteId)) {
      // 選び直す前の描画なら待ち、ほかの付箋が選ばれたらやめる。
      if (selectionIds.length > 0) focusNoteRef.current = null;
      return;
    }
    const surface = document.querySelector<HTMLElement>(
      `[data-note-id="${CSS.escape(noteId)}"] [data-canvas-note-surface]`,
    );
    if (!surface) return;
    focusNoteRef.current = null;
    surface.focus({ preventScroll: true });
  });
  return (noteId) => {
    onSelect(noteId);
    focusNoteRef.current = noteId;
  };
}

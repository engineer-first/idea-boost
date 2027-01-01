"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_HEIGHT,
  NOTE_WIDTH,
} from "@/contracts/board";
import type { BoardBranch, BoardBranchSide } from "@/contracts/board-branch";
import { branchDraftFor } from "./branch-keyboard";
import type { CanvasBounds } from "./canvas-camera";

type BranchNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

/**
 * 板に出す前の、枝の先の書きかけ。parentRef は親の付箋（まだ届いていなければ仮の印）。
 * id は開いた回ごとの番号で、親が届いて parentRef が変わっても同じ書きかけのまま扱う。
 */
export type BranchDraft = {
  id: number;
  parentRef: string;
  x: number;
  y: number;
  /** 根の左へ伸ばすときだけ left。 */
  side?: "left";
};

// 盤面が書きかけに使う id（並べるときと線を引くときの目印）。
export const BRANCH_DRAFT_ID = "branch-draft";

/** 届いた付箋の id（断られたら null）を受け、そのせいで送れずに捨てた子・孫の文を返す。 */
export type BranchGrowSettled = (childId: string | null) => string[];

/** 外を押して閉じたときは stay。選択とフォーカスを動かさない（押した先を奪わない）。 */
export type BranchDraftClose = { stay?: boolean };

// 確定して送ったが、まだ板に届いていない付箋。次の書きかけの置き場所と親に使う。
export type BranchDraftPending = BranchNote & {
  parentRef: string;
  side?: "left";
};
type Phantom = BranchDraftPending;

const PENDING_PREFIX = "branch-draft:";

/**
 * 枝の先に付箋を足し続ける書きかけ。Enter で確定して兄弟、Tab で確定して子の書きかけを
 * 返事を待たずに出す（打ち続けた字を落とさない）。子は親が板に届いてから送る。
 * キーで閉じたら最後に足した付箋（無ければ始めた付箋）を選び直す。
 */
export function useBranchDrafts({
  notes,
  branches,
  left,
  grow,
  select,
  reveal,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  /** 根の左へ伸ばした枝の子（届いている分）。 */
  left?: ReadonlySet<string>;
  grow: (
    parentId: string,
    content: string,
    onSettled?: BranchGrowSettled,
    side?: BoardBranchSide,
  ) => boolean;
  select: (noteId: string | null) => void;
  reveal?: (bounds: CanvasBounds) => void;
}) {
  const [draft, setDraft] = useState<BranchDraft | null>(null);
  const draftRef = useRef<BranchDraft | null>(null);
  const phantomsRef = useRef(new Map<string, Phantom>());
  const resolvedRef = useRef(new Map<string, string | null>());
  const waitingRef = useRef(
    new Map<string, { token: string; content: string }[]>(),
  );
  const originRef = useRef<string | null>(null);
  const lastRef = useRef<string | null>(null);
  const selectAfterRef = useRef<string | null>(null);
  // 足して届いた付箋の親。枝が描き直される前でも、兄弟を足す先に使う。
  const arrivedParentsRef = useRef(new Map<string, string>());
  // 足して届いた付箋のうち、根の左へ伸ばしたもの。枝が描かれるまで左に並べる。
  const arrivedLeftRef = useRef(new Set<string>());
  const counterRef = useRef(0);
  const draftCounterRef = useRef(0);
  const latest = useRef({ notes, branches, left, grow, select, reveal });
  latest.current = { notes, branches, left, grow, select, reveal };

  // 届いた知らせは板に描く前に来るので、描かれてから選ぶ（描く前の付箋は選べない）。
  const selectWhenShownRef = useRef<string | null>(null);
  const selectNote = (noteId: string | null) => {
    const { notes, select } = latest.current;
    if (noteId !== null && !notes.some((note) => note.id === noteId)) {
      selectWhenShownRef.current = noteId;
      return;
    }
    selectWhenShownRef.current = null;
    select(noteId);
  };
  useLayoutEffect(() => {
    // 枝が描かれた付箋は、覚えておいた親を捨てる（後で枝を外したら、もう親ではない）。
    for (const branch of branches) {
      arrivedParentsRef.current.delete(branch.childId);
      arrivedLeftRef.current.delete(branch.childId);
    }
    // 板に描かれた付箋は、取っておいた置き場所を捨てる（後で消えても場所を取り続けない）。
    for (const note of notes) phantomsRef.current.delete(note.id);
    const noteId = selectWhenShownRef.current;
    if (noteId === null || !notes.some((note) => note.id === noteId)) return;
    selectWhenShownRef.current = null;
    latest.current.select(noteId);
  });

  const show = (next: BranchDraft | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  /** 選び直しを待つのをやめる（ほかの付箋を選んだとき）。 */
  const forgetSelection = () => {
    selectAfterRef.current = null;
    selectWhenShownRef.current = null;
  };

  // 仮の印を、届いた付箋の id に直す。断られていれば null、まだなら undefined。
  const resolve = (ref: string): string | null | undefined => {
    if (!ref.startsWith(PENDING_PREFIX)) return ref;
    return resolvedRef.current.get(ref);
  };

  const selectResolved = (ref: string | null) => {
    if (ref === null) return selectNote(originRef.current);
    const id = resolve(ref);
    if (id === undefined) {
      selectAfterRef.current = ref;
      return;
    }
    selectNote(id ?? originRef.current);
  };

  const settle = (token: string, childId: string | null): string[] => {
    resolvedRef.current.set(token, childId);
    const phantom = phantomsRef.current.get(token);
    const parentId =
      phantom === undefined ? undefined : resolve(phantom.parentRef);
    phantomsRef.current.delete(token);
    if (childId !== null && typeof parentId === "string") {
      arrivedParentsRef.current.set(childId, parentId);
      if (phantom?.side === "left") arrivedLeftRef.current.add(childId);
      // 板に描かれるまでは、届いた id で置き場所を取っておく。
      if (phantom)
        phantomsRef.current.set(childId, {
          ...phantom,
          id: childId,
          parentRef: parentId,
        });
    }
    const dropped: string[] = [];
    const waiting = waitingRef.current.get(token) ?? [];
    waitingRef.current.delete(token);
    for (const child of waiting) {
      const unsent =
        childId === null
          ? settle(child.token, null)
          : send(child.token, childId, child.content);
      if (unsent !== null) dropped.push(child.content, ...unsent);
    }
    const current = draftRef.current;
    if (current?.parentRef === token) {
      if (childId !== null)
        // 書きかけの親が届いたら、親を付箋の id に直す（親からの線を引けるように）。
        show({ ...current, parentRef: childId });
      else if (phantom)
        // 親が断られても、書いている文は消さない。断られた付箋のあった場所で、その親へ伸ばす。
        // その親も断られていれば、続けてそのまた親へ移る（1 つ上の settle が直す）。
        show({
          id: current.id,
          parentRef: parentId ?? phantom.parentRef,
          x: phantom.x,
          y: phantom.y,
          ...(phantom.side ? { side: phantom.side } : {}),
        });
    }
    if (selectAfterRef.current === token) {
      selectAfterRef.current = null;
      selectNote(childId ?? originRef.current);
    }
    return dropped;
  };

  /** 送れたら null。送れなかったら、そのせいで送れずに捨てた子・孫の文を返す。 */
  const send = (
    token: string,
    parentId: string,
    content: string,
    side?: "left",
  ): string[] | null => {
    const onSettled = (childId: string | null) => settle(token, childId);
    const sent = side
      ? latest.current.grow(parentId, content, onSettled, side)
      : latest.current.grow(parentId, content, onSettled);
    return sent ? null : settle(token, null);
  };

  const open = (
    kind: "child" | "sibling",
    fromRef: string,
    {
      reveal: shouldReveal = true,
      side: wanted,
    }: { reveal?: boolean; side?: BoardBranchSide } = {},
  ): boolean => {
    const { notes, branches, left, select, reveal } = latest.current;
    // 板に描かれた付箋は、取っておいた置き場所を捨てる。
    for (const note of notes) phantomsRef.current.delete(note.id);
    for (const branch of branches)
      arrivedParentsRef.current.delete(branch.childId);
    const phantoms = [...phantomsRef.current.values()];
    // 仮の印の親は、届いていれば付箋の id に直す。
    const parentOf = (ref: string) => resolve(ref) ?? ref;
    const known = [
      ...branches,
      ...[...arrivedParentsRef.current].map(([childId, parentId]) => ({
        parentId,
        childId,
      })),
      ...phantoms.map((p) => ({
        parentId: parentOf(p.parentRef),
        childId: p.id,
      })),
    ];
    const from = parentOf(fromRef);
    // 根のすぐ下へ足すときだけ向きを持つ。兄弟は足した元の枝と同じ向き、子は渡された向き（無ければ右）。
    const fromParent = known.find((branch) => branch.childId === from);
    const targetParent =
      kind === "sibling" && fromParent ? fromParent.parentId : from;
    const toRoot = !known.some((branch) => branch.childId === targetParent);
    const fromLeft =
      phantomsRef.current.get(fromRef)?.side === "left" ||
      arrivedLeftRef.current.has(from) ||
      left?.has(from) === true;
    const side: "left" | undefined =
      toRoot &&
      (wanted ??
        (kind === "sibling" && fromParent && fromLeft ? "left" : "right")) ===
        "left"
        ? "left"
        : undefined;
    const place = branchDraftFor(
      kind,
      from,
      [...notes, ...phantoms],
      known,
      side ?? "right",
    );
    if (!place) return false;
    if (!fromRef.startsWith(PENDING_PREFIX)) {
      originRef.current = fromRef;
      lastRef.current = null;
      selectAfterRef.current = null;
    }
    draftCounterRef.current += 1;
    show({
      id: draftCounterRef.current,
      parentRef: place.parentId,
      x: place.x,
      y: place.y,
      ...(side ? { side } : {}),
    });
    selectWhenShownRef.current = null;
    select(null);
    if (shouldReveal)
      reveal?.({
        x: place.x,
        y: place.y,
        width: NOTE_WIDTH,
        height: NOTE_HEIGHT,
      });
    return true;
  };

  /** 書いた文で確定する。すぐに送れなかったら書きかけを残して false を返す。 */
  const confirm = (
    content: string,
    next: "child" | "sibling" | null,
    { stay = false }: BranchDraftClose = {},
  ): boolean => {
    const current = draftRef.current;
    if (!current) return false;
    const parentId = resolve(current.parentRef);
    counterRef.current += 1;
    const token = `${PENDING_PREFIX}${counterRef.current}`;
    phantomsRef.current.set(token, {
      id: token,
      x: current.x,
      y: current.y,
      content,
      fontSize: NOTE_DEFAULT_FONT_SIZE,
      parentRef: current.parentRef,
      ...(current.side ? { side: current.side } : {}),
    });
    if (parentId === undefined) {
      const waiting = waitingRef.current.get(current.parentRef) ?? [];
      waitingRef.current.set(current.parentRef, [
        ...waiting,
        { token, content },
      ]);
    } else if (
      parentId === null ||
      send(token, parentId, content, current.side) !== null
    ) {
      // 送れなかった（切れている・断られた親）。書いた文を書きかけに残す。
      phantomsRef.current.delete(token);
      resolvedRef.current.delete(token);
      return false;
    }
    lastRef.current = token;
    if (next !== null && open(next, token)) return true;
    show(null);
    if (!stay) selectResolved(token);
    return true;
  };

  const cancel = ({ stay = false }: BranchDraftClose = {}): void => {
    if (!draftRef.current) return;
    show(null);
    if (!stay) selectResolved(lastRef.current);
  };

  /** 送って、まだ板に描かれていない付箋（文と親つき）。並べるときに場所を取っておくのに使う。 */
  const pending = (): readonly Phantom[] => {
    const shown = new Set(latest.current.notes.map((note) => note.id));
    // 親が届いていれば、仮の印を届いた付箋の id に直して返す。
    return [...phantomsRef.current.values()]
      .filter((phantom) => !shown.has(phantom.id))
      .map((phantom) => ({
        ...phantom,
        parentRef: resolve(phantom.parentRef) ?? phantom.parentRef,
      }));
  };

  /**
   * 届いたが、枝がまだ届いていない付箋の枝（付箋と枝は別々に届く）。枝が届くまでもこの枝で並べ、
   * サーバーの置いた場所に一度出してから枝の先へ跳ばないようにする。
   */
  const arrived = (): readonly BoardBranch[] => {
    const { notes, branches } = latest.current;
    const shown = new Set(notes.map((note) => note.id));
    const linked = new Set(branches.map((branch) => branch.childId));
    return [...arrivedParentsRef.current]
      .filter(
        ([childId, parentId]) =>
          shown.has(childId) && shown.has(parentId) && !linked.has(childId),
      )
      .map(([childId, parentId]) => ({ parentId, childId }));
  };

  /**
   * この画面だけで根の左に並べる付箋：左へ伸ばす書きかけ（BRANCH_DRAFT_ID）・送ってまだ届かない付箋・
   * 届いたが枝がまだ届いていない付箋。
   */
  const localLeft = (): string[] => {
    const shown = new Set(latest.current.notes.map((note) => note.id));
    return [
      ...(draftRef.current?.side === "left" ? [BRANCH_DRAFT_ID] : []),
      ...[...phantomsRef.current.values()]
        .filter((phantom) => phantom.side === "left" && !shown.has(phantom.id))
        .map((phantom) => phantom.id),
      ...[...arrivedLeftRef.current].filter((id) => shown.has(id)),
    ];
  };

  return {
    draft,
    open,
    confirm,
    cancel,
    forgetSelection,
    pending,
    arrived,
    left: localLeft,
  };
}

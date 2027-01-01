"use client";

import { ListMinus, ListPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

// 付箋1枚の表示用コンポーネント。データ層には一切依存せず、位置(x, y)や
// 本文はすべてpropsで受け取り、変化はコールバックpropsで親へ通知するだけの
// コンポーネントにする。状態の保持・永続化・リアルタイム配信は呼び出し側の責務。
//
// 選択集合は親、本文編集は付箋が所有する。clickはpointerupで確定し、
// drag・Shift・工程コマンドと単一対象の編集を分ける。
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import {
  DRAG_THRESHOLD_PX,
  getNoteHeight,
  RELEASE_WAIT_MS,
} from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import type { DotVoteKind } from "@/contracts/room-protocol";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import {
  type DotVotePhase,
  type DotVoteRemaining,
  DotVoteSticker,
  dotVoteStickerName,
  VOTE_BADGE_STAMP_SHIFT,
  type VoteDisplayMode,
} from "@/features/dot-vote";
import { cn } from "@/lib/utils";
import { bubbleNoteSize } from "../logic/bubble-note-size";
import {
  DECISION_STAMP_TEXT_SPACE,
  type DecidedNotePlacement,
} from "../logic/decided-note-placement";
import { playNoteArrival } from "../logic/note-arrival";
import { searchRanges } from "../logic/note-search";
import type { Note } from "../logic/notes-reducer";
import { type DecideHintKind, StickyNote } from "./sticky-note";

/** 枝の板で、選んだ付箋のキーを板へ渡す。子・兄弟を足す、矢印で付箋を移る。 */
// 枝の板で、選んだ付箋が受けるキー（Tab は子、Enter は兄弟を足し、矢印で枝をたどる）。
const BRANCH_KEY_SHORTCUTS = "Tab Enter ArrowUp ArrowDown ArrowLeft ArrowRight";

export type NoteBranchKey =
  "child" | "sibling" | "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

// 票の札の置き方。札はどの付箋でも右下に貼る。shift は、ほかの札やはんこを避けて下の辺に沿って
// 左へずらす幅（px）、drop は左に空きが無いときに下へ送る幅（px）、raised は隣の付箋に掛かるので
// 縁取って前に出すか。
export type VoteBadgePlacement = {
  shift: number;
  drop?: number;
  raised: boolean;
};

// 札は付箋の右下の角から横へ 8px はみ出し、縦は内側へ 8px（本文の余白）だけ入れて残りを外へ出す
// （高さ 28px なので外へ 20px。vote-badge.ts の voteBadgeRect）。
const VOTE_BADGE_POSITION_CLASS = "-right-2 -bottom-5";

// 隣の付箋に掛かるときは、白で縁取って隣の文字から浮かせる。
const VOTE_BADGE_RAISED_CLASS =
  "[filter:drop-shadow(0_0_1.5px_var(--background))_drop-shadow(0_0_1.5px_var(--background))_drop-shadow(0_2px_4px_rgb(15_23_42/0.3))]";

function SearchMarks({
  text,
  terms,
}: {
  text: string;
  terms: readonly string[];
}) {
  const ranges = searchRanges(text, terms) ?? [];
  return (
    <>
      {ranges.map(({ start, end }, index) => (
        <Fragment key={start}>
          {text.slice(ranges[index - 1]?.end ?? 0, start)}
          <mark className="rounded-[3px] bg-background/85 text-transparent">
            {text.slice(start, end)}
          </mark>
        </Fragment>
      ))}
      {text.slice(ranges.at(-1)?.end ?? 0)}
    </>
  );
}

export type NoteCardProps = {
  note: Note;
  // 自分自身が現在ドラッグ中かどうか。trueの間は影を深くして「持ち上げた」見た目にする。
  isOwnDrag: boolean;
  isSelected: boolean;
  editingDisabled?: boolean;
  /**
   * 板に出した付箋を、その付箋の中で直すか。true のとき、選んだ付箋は打ち始めを待ち、
   * Enter で確定・Escape で取り消しにする。マイ付箋は従来どおり Enter で改行・Escape で確定。
   */
  editsInPlace?: boolean;
  /**
   * 枝の板で、選んだ付箋の Tab（子を足す）・Enter（兄弟を足す）・矢印（付箋を移る）を板へ渡す。
   * 書いている途中の Enter・Tab は、確定してから渡す。板が扱ったら true を返す。
   */
  onBranchKey?: (noteId: string, key: NoteBranchKey) => boolean;
  maxDisplayHeight?: number;
  /**
   * 本文の文字の大きさ（ボード上の px）。渡すと付箋の枠の高さは変えずに本文だけを
   * この大きさで表示し、入りきらない本文は行の途中で切らずに「…」で省く。
   */
  bodyFontSize?: number;
  /** 盤面の付箋の形。ふきだし型は本文の長さで幅が変わる。 */
  noteStyle?: NoteStyle;
  /** 検索で当たった言葉。本文の当たった所の後ろを明るくする。 */
  searchTerms?: readonly string[];
  interactionTool?: "select" | "hand" | "pen" | "text" | "shape";
  isMultiSelected?: boolean;
  isDecided?: boolean;
  /** 採用したときに広げる起点とはんこの角。盤面が周りの付箋・グループ名を避けて選ぶ。 */
  decisionPlacement?: DecidedNotePlacement;
  /**
   * 票の札を左へずらす幅と、隣に掛かるので縁取って前に出すか。札はいつも右下に貼り、盤面が
   * 周りの札・はんこ・付箋を見て決める。渡さなければずらさない（決定のはんこが右下なら、はんこの左へずらす）。
   */
  voteBadgePlacement?: VoteBadgePlacement;
  /**
   * 票の札を描く置き場。盤面がどの付箋より前の層に用意し、付箋の重なり順が変わっても札を隠さない。
   * 渡さなければ付箋の中に描く。
   */
  voteBadgeLayer?: HTMLElement;
  /** 渡すと、決定済み付箋のはんこから確定を取り消せる。 */
  onClearDecision?: () => void;
  isAdoptionFocused?: boolean;
  /** 付箋に重なる採用の当たり判定へポインターが乗っている。除外ボタンを出す。 */
  isAdoptionTargetHovered?: boolean;
  /** 持っているシールを今離せば票が入る付箋。紙を浮かせて、重なった付箋と見分ける。 */
  isVoteTarget?: boolean;
  /** 自分が今押せば決定できる付箋に、はんこのカーソルを示す（出し方は DecideHintKind）。 */
  decideHint?: DecideHintKind | null;
  // WebSocket未接続時（connecting/closed）に親から渡す。true の間は選択・
  // ドラッグ・編集開始・削除を無効化する。room-client.send() は未openだと
  // メッセージを黙って破棄するため、UI操作自体を止めないと「入力したのに
  // サーバーへ届かず再接続後の snapshot で消える」体験になってしまう。
  disabled?: boolean;
  canEditNote: boolean;
  canDeleteNote: boolean;
  // 共有の付箋も Delete・Backspace で消せる板（フリーボード）か。ほかの板は非公開の付箋だけを消す。
  deletesSharedNote?: boolean;
  // 2 枚以上選んでいるときの Delete・Backspace で、選んだ付箋をまとめて消す。消せないときは渡さない。
  onDeleteSelection?: () => void;
  canMoveNote: boolean;
  canExcludeNote?: boolean;
  /** 除外・戻すの札を付箋の横に出さない。スマホ縦の指では、長押しのシートで行う。 */
  hidesCandidateAction?: boolean;
  canRestoreNote?: boolean;
  candidatePending?: boolean;
  onSelect: (
    noteId: string,
    intent?: { shiftKey?: boolean; bringToFront?: boolean },
  ) => void;
  onDragStart: (
    noteId: string,
    event: React.PointerEvent<HTMLElement>,
    origin?: { clientX: number; clientY: number },
  ) => void;
  onContentChange: (noteId: string, content: string) => void;
  draftValue?: string;
  onDraftChange?: (noteId: string, content: string) => void;
  onDraftCompositionStart?: (noteId: string) => void;
  onDraftCompositionEnd?: (noteId: string, content: string) => void;
  /** 編集が終わった（確定・取り消し・編集できなくなった）。確定は onContentChange で別に届く。 */
  onEditingEnd?: (noteId: string) => void;
  onDelete: (noteId: string) => void;
  onExclude?: (noteId: string) => void;
  onRestore?: (noteId: string) => void;
  /**
   * 候補の操作（除外・戻す）をマウス・タッチで済ませた、またはボタンの上の Esc で畳んだ。
   * 盤面はその付箋の選択を外し、ボタンに残ったフォーカスを盤面へ戻す。
   */
  onCandidateActionDismiss?: (noteId: string) => void;
  vote: {
    // シールの名前はフェーズで変わる（課題・問いは「いいね」、アイデアは「需要ありそう」）。
    phase: DotVotePhase;
    displayMode: VoteDisplayMode;
    selectedKind: DotVoteKind | null;
    voteRemaining: DotVoteRemaining;
    canVote: boolean;
    pendingOperations: ReadonlyArray<{
      noteId: string;
      kind: DotVoteKind;
      stickerId?: string;
    }>;
    /** キーボードで貼るとき。noteHeightPx は表示中の付箋の高さで、置き場所を下の余白に決めるのに使う。 */
    onVote: (noteId: string, kind: DotVoteKind, noteHeightPx: number) => void;
    onVoteRemove: (noteId: string, kind: DotVoteKind) => void;
    onStickerRemove?: (stickerId: string) => void;
    onStickerDragStart?: (
      stickerId: string,
      kind: DotVoteKind,
      event: React.PointerEvent<HTMLButtonElement>,
    ) => void;
  };
  className?: string;
  style?: React.CSSProperties;
  autoFocusEditor?: boolean;
  onAutoFocusEditorComplete?: () => void;
};

type PointerOrigin = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  // pointerdown 時点で選択済みだったか。これが true の「移動なしクリック」を
  // 編集開始の合図にする。
  wasSelected: boolean;
  didDrag: boolean;
  shiftKey: boolean;
};

type CandidateActionPlacement = "top" | "bottom";

type FloatingPosition = {
  left: number;
  top: number;
  placement: CandidateActionPlacement;
};

type CandidateOverlayLayout = {
  action: FloatingPosition;
  anchor: {
    height: number;
    left: number;
    top: number;
    width: number;
  };
  menu: FloatingPosition;
};

type CandidateTouchActionOwner = {
  hide: () => void;
  noteId: string;
};

const CANDIDATE_ACTION_WIDTH_PX = 80;
const CANDIDATE_ACTION_HEIGHT_PX = 44;
const CANDIDATE_MENU_WIDTH_PX = 160;
const CANDIDATE_MENU_HEIGHT_PX = 50;
const VIEWPORT_EDGE_MARGIN_PX = 8;
const ACTION_HIDE_DELAY_MS = 120;
// ポインターで操作を出している付箋は同時に1枚だけ。別の付箋へ乗ったら
// 前の付箋の表示を待たずに畳み、新しい付箋が即座に引き継ぐ。
const candidatePointerActionOwners = new WeakMap<
  Document,
  { noteId: string; hide: () => void }
>();
const candidateTouchActionOwners = new WeakMap<
  Document,
  CandidateTouchActionOwner
>();
const TABBABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const NOTE_LABEL_CONTENT_MAX_CHARS = 20;

// 読み上げの名前に添える本文。改行と連続する空白を1つにまとめ、長ければ先頭だけにする。
function summarizeNoteContentForLabel(content: string): string | null {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized === "") return null;
  const chars = Array.from(normalized);
  if (chars.length <= NOTE_LABEL_CONTENT_MAX_CHARS) return normalized;
  return `${chars.slice(0, NOTE_LABEL_CONTENT_MAX_CHARS - 1).join("")}…`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function getFloatingPosition(
  anchor: DOMRect,
  viewport: { height: number; width: number },
  floating: { height: number; width: number },
): FloatingPosition {
  const canFitBelow =
    anchor.bottom + floating.height <=
    viewport.height - VIEWPORT_EDGE_MARGIN_PX;
  const placement: CandidateActionPlacement = canFitBelow ? "bottom" : "top";
  const preferredTop =
    placement === "bottom" ? anchor.bottom : anchor.top - floating.height;

  return {
    left: clamp(
      anchor.left,
      VIEWPORT_EDGE_MARGIN_PX,
      viewport.width - floating.width - VIEWPORT_EDGE_MARGIN_PX,
    ),
    top: clamp(
      preferredTop,
      VIEWPORT_EDGE_MARGIN_PX,
      viewport.height - floating.height - VIEWPORT_EDGE_MARGIN_PX,
    ),
    placement,
  };
}

/**
 * 候補の操作（除外・戻す）を付箋の外の最前面へ出す。付箋の位置は、操作が見えている間（tracking）
 * だけ測って追従する（画面の大きさ・スクロール・付箋の大きさ）。見えていない間は透明で押せないので
 * 位置を測らない。決定のステップへ切り替わったとき、付箋の数だけ測って全部をもう一度描き直さないため。
 * 位置の状態はこの層だけが持ち、測り直して描き直すのもこの層だけにする。
 */
function CandidateOverlayPortal({
  anchorRef,
  tracking,
  children,
}: {
  anchorRef: RefObject<HTMLDivElement | null>;
  tracking: boolean;
  children: (layout: CandidateOverlayLayout | null) => ReactNode;
}): ReactNode {
  const [layout, setLayout] = useState<CandidateOverlayLayout | null>(null);
  const update = useCallback(() => {
    const anchor = anchorRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const viewport = {
      height: window.innerHeight,
      width: window.innerWidth,
    };
    const nextLayout: CandidateOverlayLayout = {
      action: getFloatingPosition(anchor, viewport, {
        height: CANDIDATE_ACTION_HEIGHT_PX,
        width: CANDIDATE_ACTION_WIDTH_PX,
      }),
      anchor: {
        height: anchor.height,
        left: anchor.left,
        top: anchor.top,
        width: anchor.width,
      },
      menu: getFloatingPosition(anchor, viewport, {
        height: CANDIDATE_MENU_HEIGHT_PX,
        width: CANDIDATE_MENU_WIDTH_PX,
      }),
    };
    setLayout((current) =>
      isSameCandidateOverlayLayout(current, nextLayout) ? current : nextLayout,
    );
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!tracking) return;
    update();
    const anchor = anchorRef.current;
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (anchor) observer?.observe(anchor);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer?.disconnect();
    };
  }, [anchorRef, tracking, update]);

  useLayoutEffect(() => {
    if (tracking) update();
  });

  if (typeof document === "undefined") return null;
  return createPortal(children(layout), document.body);
}

function isSameCandidateOverlayLayout(
  left: CandidateOverlayLayout | null,
  right: CandidateOverlayLayout,
): boolean {
  return (
    left?.action.left === right.action.left &&
    left.action.top === right.action.top &&
    left.action.placement === right.action.placement &&
    left.menu.left === right.menu.left &&
    left.menu.top === right.menu.top &&
    left.menu.placement === right.menu.placement &&
    left.anchor.left === right.anchor.left &&
    left.anchor.top === right.anchor.top &&
    left.anchor.width === right.anchor.width &&
    left.anchor.height === right.anchor.height
  );
}

function isPrintableCharacterKey(
  event: React.KeyboardEvent<HTMLElement>,
): boolean {
  return (
    event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
  );
}

function getNextTabbableElement(current: HTMLElement): HTMLElement | null {
  const candidates = Array.from(
    current.ownerDocument.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR),
  ).filter(
    (candidate) =>
      !candidate.hasAttribute("data-candidate-action") &&
      candidate.getAttribute("tabindex") !== "-1" &&
      candidate.getAttribute("aria-hidden") !== "true" &&
      candidate.closest("[hidden], [inert]") === null,
  );
  const currentIndex = candidates.indexOf(current);
  return currentIndex < 0 ? null : (candidates[currentIndex + 1] ?? null);
}

export function NoteCard({
  note,
  isOwnDrag,
  isSelected,
  editingDisabled = false,
  maxDisplayHeight = Number.POSITIVE_INFINITY,
  bodyFontSize,
  noteStyle = "sticky",
  searchTerms,
  interactionTool = "select",
  isMultiSelected = false,
  isDecided = false,
  decisionPlacement,
  voteBadgePlacement,
  voteBadgeLayer,
  onClearDecision,
  isAdoptionFocused = false,
  isAdoptionTargetHovered = false,
  isVoteTarget = false,
  decideHint = null,
  disabled = false,
  canEditNote,
  editsInPlace = false,
  onBranchKey,
  canDeleteNote,
  deletesSharedNote = false,
  onDeleteSelection,
  canMoveNote,
  canExcludeNote = false,
  hidesCandidateAction = false,
  canRestoreNote = false,
  candidatePending = false,
  onSelect,
  onDragStart,
  onContentChange,
  draftValue,
  onDraftChange,
  onDraftCompositionStart,
  onDraftCompositionEnd,
  onEditingEnd,
  onDelete,
  onExclude,
  onRestore,
  onCandidateActionDismiss,
  vote,
  className,
  style,
  autoFocusEditor = false,
  onAutoFocusEditorComplete,
}: NoteCardProps) {
  const locale = useLocale();
  const t = useTranslations("app.boardStickyNote");
  const [localContent, setLocalContent] = useState(draftValue ?? note.content);
  const [isEditing, setIsEditing] = useState(false);
  // 編集を終えてから、blur で本文を親へ渡し終えるまでも true。この間は親の古い本文を映さない。
  const [isContentHeld, setIsContentHeld] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
  const [isTouchActionVisible, setIsTouchActionVisible] = useState(false);
  const [isPointerActionVisible, setIsPointerActionVisible] = useState(false);
  const [isFocusActionVisible, setIsFocusActionVisible] = useState(false);
  const wasEditingRef = useRef(false);
  // 編集を始めたときの本文。Escape で取り消すと、ここへ戻す。
  const editStartContentRef = useRef<string | null>(null);
  // Escape で取り消した直後の blur では、本文を確定しない。
  const cancelEditRef = useRef(false);
  const pointerOriginRef = useRef<PointerOrigin | null>(null);
  const editingPressRef = useRef<Pick<
    PointerOrigin,
    "pointerId" | "startClientX" | "startClientY"
  > | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  // 押している間の沈み。:active は指では付かない（盤面はタッチの既定動作を止めている）ので、押下で付ける。
  // 浮くのも自分が受けた合図だけで決める。isOwnDrag は、離した後も重なり順の返事が届くまで真のまま残る。
  const [grip, setGrip] = useState<"pressed" | "held" | null>(null);
  const [grabOrigin, setGrabOrigin] = useState<string>();
  useEffect(() => {
    if (grip === null) return;
    // 盤面は、スマホの長押しでシートを開いた後の離す合図を付箋へ渡さない。window で先に受ける。
    const release = () => setGrip(null);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    return () => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
    };
  }, [grip]);
  // 通信が切れるなどで親が掴みを外したら、指が付いたままでも浮かせない。
  const isHeld = grip === "held" && isOwnDrag && !disabled;
  useLayoutEffect(() => {
    if (noteRef.current) playNoteArrival(note.id, noteRef.current);
  }, [note.id]);
  const surfaceRef = useRef<HTMLButtonElement>(null);
  const candidateActionRef = useRef<HTMLButtonElement>(null);
  const menuItemRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const compositionActiveRef = useRef(false);
  const blurDuringCompositionRef = useRef(false);
  const compositionSaveTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  useEffect(() => {
    // 操作停止とunmountで、IMEのblur後に予約した保存も取り消す。
    const cancel = () => {
      if (compositionSaveTimeoutRef.current !== null)
        clearTimeout(compositionSaveTimeoutRef.current);
      compositionSaveTimeoutRef.current = null;
    };
    if (disabled) cancel();
    return cancel;
  }, [disabled]);
  const pointerOwnerDocumentRef = useRef<Document | null>(null);
  const touchOwnerDocumentRef = useRef<Document | null>(null);
  const pointerHideTimeoutRef = useRef<number | null>(null);
  const focusHideTimeoutRef = useRef<number | null>(null);
  // 操作を済ませたときポインターが付箋の上に残っていた。乗り直すまで、乗った合図では出さない。
  const pointerShowSuppressedRef = useRef(false);
  // 操作を済ませた後に付箋へ戻すフォーカスでは、ボタンを出さない。
  const silentSurfaceFocusRef = useRef(false);
  const canCandidateAction =
    !isMultiSelected && (note.excluded ? canRestoreNote : canExcludeNote);
  const candidateActionLabel = t(
    note.excluded ? "restoreAction" : "excludeAction",
  );
  // 浮遊ボタンは付箋の数だけ支援技術に並ぶため、名前に本文の先頭を添えて区別する。
  // メニューは開いた付箋の1つだけなので、見える文言のままにする。
  const candidateActionButtonLabel = t(
    note.excluded ? "restoreActionFor" : "excludeActionFor",
    { content: summarizeNoteContentForLabel(note.content) ?? t("noContent") },
  );
  const candidateActionText = t(note.excluded ? "restore" : "exclude");
  const isCandidateActionVisible =
    !hidesCandidateAction &&
    !isOwnDrag &&
    (isSelected ||
      isTouchActionVisible ||
      isPointerActionVisible ||
      isFocusActionVisible);

  const cancelPointerActionHide = useCallback(() => {
    if (pointerHideTimeoutRef.current === null) return;
    window.clearTimeout(pointerHideTimeoutRef.current);
    pointerHideTimeoutRef.current = null;
  }, []);

  const hidePointerAction = useCallback(() => {
    cancelPointerActionHide();
    setIsPointerActionVisible(false);
  }, [cancelPointerActionHide]);

  const claimPointerAction = useCallback((): boolean => {
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return false;
    const currentOwner = candidatePointerActionOwners.get(ownerDocument);
    if (currentOwner !== undefined && currentOwner.noteId !== note.id) {
      currentOwner.hide();
    }
    candidatePointerActionOwners.set(ownerDocument, {
      noteId: note.id,
      hide: hidePointerAction,
    });
    pointerOwnerDocumentRef.current = ownerDocument;
    return true;
  }, [hidePointerAction, note.id]);

  const releasePointerAction = useCallback(() => {
    const ownerDocument =
      pointerOwnerDocumentRef.current ?? noteRef.current?.ownerDocument;
    if (
      ownerDocument &&
      candidatePointerActionOwners.get(ownerDocument)?.noteId === note.id
    ) {
      candidatePointerActionOwners.delete(ownerDocument);
    }
    pointerOwnerDocumentRef.current = null;
  }, [note.id]);

  const hideTouchAction = useCallback(() => {
    setIsTouchActionVisible(false);
  }, []);

  const releaseTouchAction = useCallback(() => {
    const ownerDocument =
      touchOwnerDocumentRef.current ?? noteRef.current?.ownerDocument;
    if (
      ownerDocument &&
      candidateTouchActionOwners.get(ownerDocument)?.noteId === note.id
    ) {
      candidateTouchActionOwners.delete(ownerDocument);
    }
    touchOwnerDocumentRef.current = null;
  }, [note.id]);

  const showTouchAction = useCallback(() => {
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return;
    const currentOwner = candidateTouchActionOwners.get(ownerDocument);
    if (currentOwner?.noteId !== note.id) currentOwner?.hide();
    candidateTouchActionOwners.set(ownerDocument, {
      hide: hideTouchAction,
      noteId: note.id,
    });
    touchOwnerDocumentRef.current = ownerDocument;
    setIsTouchActionVisible(true);
  }, [hideTouchAction, note.id]);

  const schedulePointerActionShow = useCallback(() => {
    if (pointerShowSuppressedRef.current) return;
    cancelPointerActionHide();
    claimPointerAction();
    setIsPointerActionVisible(true);
  }, [cancelPointerActionHide, claimPointerAction]);

  const schedulePointerActionHide = useCallback(() => {
    cancelPointerActionHide();
    pointerHideTimeoutRef.current = window.setTimeout(() => {
      setIsPointerActionVisible(false);
      releasePointerAction();
      pointerHideTimeoutRef.current = null;
    }, ACTION_HIDE_DELAY_MS);
  }, [cancelPointerActionHide, releasePointerAction]);

  const wasAdoptionTargetHoveredRef = useRef(false);
  const isPointerOverCandidateActionRef = useRef(false);
  useEffect(() => {
    const wasHovered = wasAdoptionTargetHoveredRef.current;
    wasAdoptionTargetHoveredRef.current = isAdoptionTargetHovered;
    if (isAdoptionTargetHovered) schedulePointerActionShow();
    else if (wasHovered) {
      pointerShowSuppressedRef.current = false;
      // 当たり判定から除外ボタンへ移ったときは、ボタン側の hover を優先して消さない。
      if (!isPointerOverCandidateActionRef.current) schedulePointerActionHide();
    }
  }, [
    isAdoptionTargetHovered,
    schedulePointerActionShow,
    schedulePointerActionHide,
  ]);

  useEffect(() => {
    if (!isFocusActionVisible) return;
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return;
    // 前面順のDOM移動でblurが届かない場合も、実際の次のfocusに追従する。
    const handleFocusIn = (event: FocusEvent) => {
      if (
        event.target !== surfaceRef.current &&
        event.target !== candidateActionRef.current
      )
        setIsFocusActionVisible(false);
    };
    ownerDocument.addEventListener("focusin", handleFocusIn);
    return () => ownerDocument.removeEventListener("focusin", handleFocusIn);
  }, [isFocusActionVisible]);

  // タッチやフォーカスで出したボタンは、付箋とボタンの外を押したら隠す。
  // タッチでは、ほかを押してもフォーカスが動かない端末がある。
  useEffect(() => {
    if (!isTouchActionVisible && !isFocusActionVisible) return;
    const ownerDocument = noteRef.current?.ownerDocument;
    if (!ownerDocument) return;
    const hideOnOutsidePress = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        (noteRef.current?.contains(target) ||
          target.closest("[data-candidate-action], [data-candidate-menu]"))
      )
        return;
      setIsFocusActionVisible(false);
      hideTouchAction();
      releaseTouchAction();
    };
    ownerDocument.addEventListener("pointerdown", hideOnOutsidePress, true);
    return () =>
      ownerDocument.removeEventListener(
        "pointerdown",
        hideOnOutsidePress,
        true,
      );
  }, [
    hideTouchAction,
    isFocusActionVisible,
    isTouchActionVisible,
    releaseTouchAction,
  ]);

  const cancelFocusActionHide = useCallback(() => {
    if (focusHideTimeoutRef.current === null) return;
    window.clearTimeout(focusHideTimeoutRef.current);
    focusHideTimeoutRef.current = null;
  }, []);

  const scheduleFocusActionHide = useCallback(() => {
    cancelFocusActionHide();
    focusHideTimeoutRef.current = window.setTimeout(() => {
      const activeElement = document.activeElement;
      if (
        activeElement !== surfaceRef.current &&
        activeElement !== candidateActionRef.current
      ) {
        setIsFocusActionVisible(false);
      }
      focusHideTimeoutRef.current = null;
    }, 0);
  }, [cancelFocusActionHide]);

  useEffect(() => {
    if (!isEditing) onEditingEnd?.(note.id);
  }, [isEditing, note.id, onEditingEnd]);

  // 編集に入ったときの本文を控える（Escape の取り消しで戻す先）。打った字は親の下書きに
  // 渡るので、控えるのは最初の 1 回だけにする。
  useEffect(() => {
    if (!isEditing) {
      editStartContentRef.current = null;
      return;
    }
    if (editStartContentRef.current === null)
      editStartContentRef.current = draftValue ?? note.content;
  }, [isEditing, draftValue, note.content]);

  // 他ユーザーの編集がWebSocket（RoomDO）経由で届いたら反映する。
  // ただし自分が編集モードの間は上書きしない
  // （タイピング中に他人の更新で巻き戻るのを防ぐ）。
  useEffect(() => {
    if (!isEditing && !isContentHeld) {
      setLocalContent(draftValue ?? note.content);
    }
  }, [note.content, draftValue, isEditing, isContentHeld]);

  // 選択が外れたら編集モードも終了する（選択は編集の前提状態）。
  useEffect(() => {
    if (!isSelected || isMultiSelected) {
      setIsEditing(false);
    }
  }, [isSelected, isMultiSelected]);

  // 結果ステップへ切り替わりeditingDisabledになったら、編集中でも
  // 未送信の下書きを送らずに編集を強制終了する（disabledと同じ二重の安全策）。
  useEffect(() => {
    if (editingDisabled && isEditing) {
      setIsEditing(false);
      setLocalContent(note.content);
    }
  }, [editingDisabled, isEditing, note.content]);

  useEffect(() => {
    if (!canEditNote && isEditing) {
      setIsEditing(false);
      setLocalContent(note.content);
    }
  }, [canEditNote, isEditing, note.content]);

  useEffect(() => {
    if (isActionMenuOpen) menuItemRef.current?.focus();
  }, [isActionMenuOpen]);

  useEffect(() => {
    if (canCandidateAction) return;
    // ボタンごと外れると pointerleave が届かないので、ボタン上の印もここで外す。
    isPointerOverCandidateActionRef.current = false;
    cancelPointerActionHide();
    setIsPointerActionVisible(false);
    releasePointerAction();
  }, [canCandidateAction, cancelPointerActionHide, releasePointerAction]);

  useEffect(() => {
    if (note.excluded || canCandidateAction) return;
    hideTouchAction();
    releaseTouchAction();
  }, [canCandidateAction, hideTouchAction, note.excluded, releaseTouchAction]);

  useEffect(
    () => () => {
      cancelPointerActionHide();
      cancelFocusActionHide();
      releasePointerAction();
      releaseTouchAction();
    },
    [
      cancelFocusActionHide,
      cancelPointerActionHide,
      releasePointerAction,
      releaseTouchAction,
    ],
  );

  useEffect(() => {
    if (
      autoFocusEditor &&
      !isMultiSelected &&
      interactionTool === "select" &&
      isSelected &&
      canEditNote &&
      !editingDisabled &&
      !disabled
    ) {
      setIsEditing(true);
      onAutoFocusEditorComplete?.();
    }
  }, [
    autoFocusEditor,
    interactionTool,
    isMultiSelected,
    canEditNote,
    disabled,
    editingDisabled,
    isSelected,
    onAutoFocusEditorComplete,
  ]);

  const pendingVoteStickerIds = new Set(
    vote.pendingOperations
      .filter(({ stickerId }) => stickerId !== undefined)
      .map(({ stickerId }) => stickerId)
      .filter((stickerId): stickerId is string => stickerId !== undefined),
  );
  const pendingVoteKinds = vote.pendingOperations
    .filter(
      ({ noteId, stickerId }) => noteId === note.id && stickerId === undefined,
    )
    .map(({ kind }) => kind);
  const selectedStampKind =
    interactionTool === "select" &&
    !isMultiSelected &&
    vote.displayMode === "voting" &&
    vote.canVote &&
    vote.selectedKind !== null &&
    vote.voteRemaining[vote.selectedKind] > 0
      ? vote.selectedKind
      : null;

  // タッチで選んだ付箋は欄へフォーカスを移さない（iPad でソフトウェアキーボードが出るため）。
  const lastPointerTypeRef = useRef<string | null>(null);
  // Tab で欄から出るときは、表面の onFocus で欄へ引き戻さない。
  const leavingKeyTargetRef = useRef(false);
  function focusKeyTarget() {
    const textarea = textareaRef.current;
    if (
      !textarea ||
      lastPointerTypeRef.current === "touch" ||
      document.activeElement !== surfaceRef.current
    )
      return;
    textarea.focus({ preventScroll: true });
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }

  // 1 枚だけ選んで直せる付箋は、本文の欄を見えない入力先として先に待たせる。
  // 日本語入力は文字を受けられる欄の上でしか変換を始めないので、打ち始めの 1 文字目から
  // 変換を取りこぼさないよう、選んだ時点で欄にフォーカスを置く（見た目は選んだ付箋のまま）。
  const isKeyTargetArmed =
    editsInPlace &&
    isSelected &&
    !isMultiSelected &&
    !isEditing &&
    canEditNote &&
    !editingDisabled &&
    !disabled &&
    !note.excluded &&
    interactionTool === "select" &&
    selectedStampKind === null;
  // 待ち始めたら欄へ、待たなくなった（選択を外した・直せなくなった）のに欄に残っていたら表面へ。
  // 欄に残ると、盤面の Cmd+Z・Space のパン・Delete が文字の欄あてとして外される。
  const moveKeyTargetFocus = useEffectEvent((armed: boolean) => {
    if (armed) focusKeyTarget();
    else if (!isEditing && document.activeElement === textareaRef.current)
      surfaceRef.current?.focus({ preventScroll: true });
  });
  useEffect(() => {
    moveKeyTargetFocus(isKeyTargetArmed);
    const textarea = textareaRef.current;
    if (!textarea || !isKeyTargetArmed) return;
    // 待っている間は、ブラウザの取り消し・修飾キー付きの削除・空白だけの入力で
    // 本文を変えない（日本語入力がオンの Space は全角の空白として届く）。
    function blockEdits(event: InputEvent) {
      if (
        event.inputType.startsWith("history") ||
        event.inputType.startsWith("delete") ||
        (event.inputType === "insertText" && /^\s+$/u.test(event.data ?? ""))
      )
        event.preventDefault();
    }
    textarea.addEventListener("beforeinput", blockEdits);
    return () => textarea.removeEventListener("beforeinput", blockEdits);
  }, [isKeyTargetArmed]);

  // 状態に応じてフォーカスを移す。サーフェスにフォーカスがないと
  // Backspace削除などのキー操作を受け取れない。
  useEffect(() => {
    if (isEditing && isSelected) {
      const textarea = textareaRef.current;
      // 待っていた欄で打ち始めたときは、もう欄にいる。変換中の位置を動かさない。
      if (textarea && document.activeElement !== textarea) {
        textarea.focus({ preventScroll: true });
        const caret = textarea.value.length;
        textarea.setSelectionRange(caret, caret);
      }
    } else if (
      wasEditingRef.current &&
      isSelected &&
      document.activeElement === textareaRef.current
    ) {
      surfaceRef.current?.focus({ preventScroll: true });
    }
    wasEditingRef.current = isEditing;
    // 上の focus で blur が起き、確定した本文は親へ渡っている。ここから親の本文に合わせる。
    setIsContentHeld(isEditing);
  }, [isEditing, isSelected]);

  // 押してから動き出す前に、捕捉を失った・ボタンが離れた移動が届いたときの待ち。
  // 速く振りながら離すと、これらが離す合図より先に届く。押下をすぐには捨てず、続いて届く
  // 離す合図で選択・移動を始める。待っても届かないか、次の押下が届いたら捨てる。
  const releaseWaitRef = useRef<(() => void) | null>(null);
  const stopReleaseWait = useCallback(() => {
    releaseWaitRef.current?.();
    releaseWaitRef.current = null;
  }, []);
  const discardPointerOrigin = useCallback(() => {
    stopReleaseWait();
    const origin = pointerOriginRef.current;
    pointerOriginRef.current = null;
    setGrip(null);
    if (origin && surfaceRef.current?.hasPointerCapture?.(origin.pointerId))
      surfaceRef.current.releasePointerCapture(origin.pointerId);
  }, [stopReleaseWait]);
  const waitForRelease = useCallback(() => {
    if (releaseWaitRef.current !== null) return;
    const timer = setTimeout(discardPointerOrigin, RELEASE_WAIT_MS);
    window.addEventListener("pointerdown", discardPointerOrigin, true);
    releaseWaitRef.current = () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", discardPointerOrigin, true);
    };
  }, [discardPointerOrigin]);
  useEffect(() => {
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229)
        return;
      const press = pointerOriginRef.current;
      discardPointerOrigin();
      // privateの閾値前pressはtoolbarの選択解除より先に1段だけ取消す。
      if (
        press &&
        note.visibility === "private" &&
        event.target === surfaceRef.current
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("blur", discardPointerOrigin);
    window.addEventListener("keydown", cancelOnEscape, true);
    return () => {
      window.removeEventListener("blur", discardPointerOrigin);
      window.removeEventListener("keydown", cancelOnEscape, true);
      discardPointerOrigin();
    };
  }, [discardPointerOrigin, note.visibility]);

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    lastPointerTypeRef.current = event.pointerType;
    if (
      disabled ||
      event.defaultPrevented ||
      interactionTool === "hand" ||
      event.button !== 0 ||
      pointerOriginRef.current
    )
      return;
    if (selectedStampKind !== null) {
      event.preventDefault();
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointerOriginRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      wasSelected: isSelected && !isMultiSelected,
      didDrag: false,
      shiftKey: event.shiftKey,
    };
    if (!canMoveNote) return;
    setGrip("pressed");
    const element = noteRef.current;
    const rect = element?.getBoundingClientRect();
    // 前に離した付箋が 100% に戻る途中で軸を変えると横に跳ぶので、戻りきるまで前の軸を使う。
    const scale = element
      ? Number.parseFloat(getComputedStyle(element).scale)
      : 1;
    if (rect?.width && rect.height && (Number.isNaN(scale) || scale === 1))
      setGrabOrigin(
        `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(1)}% ${(((event.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`,
      );
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const origin = pointerOriginRef.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    if (event.buttons === 0) {
      // 離す合図を待つ。届けば、離した位置を最後の入力として選択・移動を始める。
      waitForRelease();
      return;
    }
    if ((event.buttons & 1) === 0) {
      discardPointerOrigin();
      return;
    }
    beginPointerDrag(event, origin);
  }

  function beginPointerDrag(
    event: React.PointerEvent<HTMLButtonElement>,
    origin: PointerOrigin,
  ) {
    if (origin.didDrag) return;
    const distance = Math.hypot(
      event.clientX - origin.startClientX,
      event.clientY - origin.startClientY,
    );
    if (distance < DRAG_THRESHOLD_PX) return;
    // 移動が禁止でもdrag相当の動きをclick/editへ配送しない。
    origin.didDrag = true;
    if (disabled || interactionTool === "hand" || !canMoveNote) return;
    // 離す合図で初めて動いたと分かった時は、もう掴んでいない。
    setGrip(event.type === "pointerup" ? null : "held");
    if (!isSelected) onSelect(note.id, { bringToFront: false });
    pointerOriginRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    onDragStart(note.id, event, {
      clientX: origin.startClientX,
      clientY: origin.startClientY,
    });
  }

  function handlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    const origin = pointerOriginRef.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    stopReleaseWait();
    // 途中moveが省略・集約されても、離した位置を最後の入力として扱う。
    // 開始はこの場で同期し、同じupのbubbleで親が最終座標を確定する。
    beginPointerDrag(event, origin);
    pointerOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (origin.didDrag || disabled || interactionTool === "hand") return;
    event.currentTarget.focus({ preventScroll: true });
    onSelect(note.id, {
      shiftKey: origin.shiftKey,
      bringToFront: !origin.shiftKey,
    });
    if (
      event.pointerType === "touch" &&
      (note.excluded || canCandidateAction)
    ) {
      showTouchAction();
    }
    if (
      origin.wasSelected &&
      !origin.shiftKey &&
      canEditNote &&
      !editingDisabled
    ) {
      setIsEditing(true);
    }
  }

  // 編集中のマイ付箋は本文の上を押しても掴めないため、押したままカードの外へ
  // 引っ張ったら本文を確定してドラッグへ切り替える。カード内の移動は文字選択のまま。
  function handleEditingPointerDown(
    event: React.PointerEvent<HTMLTextAreaElement>,
  ) {
    editingPressRef.current = null;
    if (
      !isEditing ||
      note.visibility !== "private" ||
      disabled ||
      !canMoveNote ||
      interactionTool === "hand" ||
      event.button !== 0
    )
      return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    editingPressRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
  }

  function handleEditingPointerMove(
    event: React.PointerEvent<HTMLTextAreaElement>,
  ) {
    const press = editingPressRef.current;
    if (!press || press.pointerId !== event.pointerId) return;
    if ((event.buttons & 1) === 0) {
      endEditingPress(event);
      return;
    }
    const rect = noteRef.current?.getBoundingClientRect();
    if (
      !rect ||
      compositionActiveRef.current ||
      (event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom)
    )
      return;
    endEditingPress(event);
    const textarea = event.currentTarget;
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    textarea.ownerDocument.getSelection()?.removeAllRanges();
    // blurで本文を確定し、編集を終えてからドラッグを始める。
    textarea.blur();
    setIsEditing(false);
    setGrip("held");
    onDragStart(note.id, event, {
      clientX: press.startClientX,
      clientY: press.startClientY,
    });
  }

  function endEditingPress(event: React.PointerEvent<HTMLTextAreaElement>) {
    if (editingPressRef.current?.pointerId !== event.pointerId) return;
    editingPressRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function cancelPointer(event: React.PointerEvent<HTMLButtonElement>) {
    if (pointerOriginRef.current?.pointerId === event.pointerId) {
      stopReleaseWait();
      pointerOriginRef.current = null;
    }
  }

  function handlePointerCaptureLost(
    event: React.PointerEvent<HTMLButtonElement>,
  ) {
    if (pointerOriginRef.current?.pointerId === event.pointerId)
      waitForRelease();
  }

  // どの出し方（乗せた・押した・フォーカス）で出ていても、この付箋のボタンを隠す。
  function hideCandidateAction() {
    hideTouchAction();
    releaseTouchAction();
    hidePointerAction();
    releasePointerAction();
    isPointerOverCandidateActionRef.current = false;
    cancelFocusActionHide();
    setIsFocusActionVisible(false);
  }

  function isCandidateOverlayFocused(): boolean {
    const active = document.activeElement;
    return (
      active !== null &&
      (active === candidateActionRef.current || active === menuItemRef.current)
    );
  }

  // ボタンを出さずに、フォーカスを付箋へ戻す。
  function focusSurfaceSilently() {
    silentSurfaceFocusRef.current = true;
    surfaceRef.current?.focus({ preventScroll: true });
    silentSurfaceFocusRef.current = false;
  }

  function performCandidateAction(event: React.MouseEvent<HTMLElement>) {
    const fromMenu = isActionMenuOpen;
    setIsActionMenuOpen(false);
    if (disabled || candidatePending || isMultiSelected) return;
    // Enter・Space で押したときの click は detail が 0。
    if (event.detail === 0) {
      // キーボードでは、フォーカスのあるボタンを出したままにする（続けて戻せる）。
      // メニューは閉じるので、フォーカスを付箋へ戻す。
      if (fromMenu) surfaceRef.current?.focus({ preventScroll: true });
    } else {
      // マウス・タッチでは、済んだらボタンを隠し、付箋の選択も外す。
      hideCandidateAction();
      const rect = noteRef.current?.getBoundingClientRect();
      // ボタンが付箋に重なる位置にあったときは、消えた直後に付箋へ乗った合図が届く。
      // ポインターが付箋を出て乗り直すまで、出し直さない。
      pointerShowSuppressedRef.current =
        rect !== undefined &&
        event.clientX >= rect.left &&
        event.clientX < rect.right &&
        event.clientY >= rect.top &&
        event.clientY < rect.bottom;
      onCandidateActionDismiss?.(note.id);
      // 隠れたボタン・閉じるメニューにフォーカスを残さない。
      if (isCandidateOverlayFocused()) focusSurfaceSilently();
    }
    if (note.excluded) {
      if (canRestoreNote) onRestore?.(note.id);
      return;
    }
    if (canExcludeNote) onExclude?.(note.id);
  }

  function branchKeyOf(
    event: React.KeyboardEvent<HTMLElement>,
  ): NoteBranchKey | null {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return null;
    if (event.key === "Tab") return "child";
    if (event.key === "Enter") return "sibling";
    if (
      event.key === "ArrowUp" ||
      event.key === "ArrowDown" ||
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight"
    )
      return event.key;
    return null;
  }

  // 選んだ 1 枚の付箋のキーを、枝の板へ渡す。板が扱ったら true。
  function passBranchKey(event: React.KeyboardEvent<HTMLElement>): boolean {
    if (
      !onBranchKey ||
      disabled ||
      !isSelected ||
      isMultiSelected ||
      interactionTool !== "select" ||
      selectedStampKind !== null
    )
      return false;
    const key = branchKeyOf(event);
    if (key === null || !onBranchKey(note.id, key)) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (
      disabled ||
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229
    )
      return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Esc は出ているボタンを隠す。選択を外すのは盤面（この後に届く）。
    if (event.key === "Escape") hideCandidateAction();
    if (passBranchKey(event)) return;
    if (event.key === "Tab" && !event.shiftKey && canCandidateAction) {
      event.preventDefault();
      candidateActionRef.current?.focus();
      return;
    }
    if (event.shiftKey && event.key === "F10") {
      if (!canCandidateAction) return;
      event.preventDefault();
      event.stopPropagation();
      setIsActionMenuOpen(true);
      return;
    }
    if (interactionTool === "hand") {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        onSelect(note.id);
      }
      return;
    }
    if (
      selectedStampKind !== null &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) vote.onVote(note.id, selectedStampKind, noteHeight);
      return;
    }
    // 付箋のSpaceは一時パン。native controls/editorとは分ける。
    if (event.code === "Space" || event.key === " ") return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    if (isMultiSelected) {
      if (
        onDeleteSelection &&
        (event.key === "Delete" || event.key === "Backspace")
      ) {
        event.preventDefault();
        event.stopPropagation();
        onDeleteSelection();
      }
      return;
    }
    const deletable = note.visibility === "private" || deletesSharedNote;
    const isDeleteKey =
      event.key === "Delete" || (event.key === "Backspace" && deletable);
    const targetsNote =
      event.key === "Enter" ||
      event.key === "F2" ||
      isDeleteKey ||
      isPrintableCharacterKey(event);
    if (!targetsNote) return;
    event.preventDefault();
    event.stopPropagation();
    if (!isSelected) {
      onSelect(note.id);
      return;
    }
    if (isDeleteKey) {
      if (canDeleteNote && deletable) onDelete(note.id);
      return;
    }
    if (!canEditNote || editingDisabled) return;
    if (isPrintableCharacterKey(event)) {
      const character = event.key;
      setLocalContent((content) =>
        content.length < NOTE_CONTENT_MAX_LENGTH
          ? `${content}${character}`
          : content,
      );
    }
    setIsEditing(true);
  }

  // Escape は編集の取り消し。編集を始めたときの本文へ戻す。確定は送らず、
  // 下書きを親へ渡していたとき（本流の自動保存）は、戻した本文を渡し直す。
  function cancelEditing() {
    const start = editStartContentRef.current ?? draftValue ?? note.content;
    cancelEditRef.current = true;
    setLocalContent(start);
    if (textareaRef.current) textareaRef.current.value = start;
    onDraftChange?.(note.id, start);
    setIsEditing(false);
  }

  // 打ち始めを待っている欄のキー。文字はそのまま欄に入れて編集に入り、
  // それ以外は付箋の表面と同じ操作にする（欄の中身は変えない）。
  function handleArmedKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (passBranchKey(event)) return;
    if (event.key === "Tab") {
      // 付箋の候補操作（除外・戻す）があれば、表面と同じくそちらへ移る。
      if (!event.shiftKey && canCandidateAction) {
        handleKeyDown(event);
        return;
      }
      // 欄は Tab の順に入らない。表面へ移してから既定の Tab で次へ進める。
      leavingKeyTargetRef.current = true;
      surfaceRef.current?.focus({ preventScroll: true });
      leavingKeyTargetRef.current = false;
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      // 修飾キー付きの削除（行頭・単語まで消す）でも本文を変えない。
      if (event.key === "Backspace" || event.key === "Delete")
        event.preventDefault();
      return;
    }
    if (isPrintableCharacterKey(event) && event.key !== " ") {
      // 打った字は欄に入れて編集に入る。盤面のショートカット（h・v など）には渡さない。
      event.stopPropagation();
      setIsEditing(true);
      return;
    }
    if (event.key === " ") {
      // Space は盤面の一時パン。欄に空白を入れない。
      event.preventDefault();
      return;
    }
    if (event.key === "Escape") {
      hideCandidateAction();
      return;
    }
    handleKeyDown(event);
    // 付箋の操作にならなかったキーでも、待っている欄の中身は変えない。
    if (
      event.key === "Backspace" ||
      event.key === "Delete" ||
      event.key === "Enter"
    )
      event.preventDefault();
  }

  function handleContextMenu(event: React.MouseEvent<HTMLButtonElement>) {
    if (disabled || !canCandidateAction) return;
    event.preventDefault();
    setIsActionMenuOpen(true);
  }

  const isPrivateReading = note.visibility === "private" && !isEditing;
  const candidateOverlay = canCandidateAction ? (
    <CandidateOverlayPortal
      anchorRef={noteRef}
      tracking={isCandidateActionVisible || isActionMenuOpen}
    >
      {(candidateOverlayLayout) => (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed z-[39] transition-opacity ${
              isCandidateActionVisible ? "opacity-100" : "opacity-0"
            }`}
            style={{
              height: candidateOverlayLayout?.anchor.height,
              left: candidateOverlayLayout?.anchor.left,
              top: candidateOverlayLayout?.anchor.top,
              width: candidateOverlayLayout?.anchor.width,
            }}
          >
            <span
              data-testid="candidate-target-corner"
              className="absolute left-0 top-0 size-3 border-state-select border-l-2 border-t-2"
            />
            <span
              data-testid="candidate-target-corner"
              className="absolute right-0 top-0 size-3 border-state-select border-r-2 border-t-2"
            />
            <span
              data-testid="candidate-target-corner"
              className="absolute bottom-0 left-0 size-3 border-state-select border-b-2 border-l-2"
            />
            <span
              data-testid="candidate-target-corner"
              className="absolute bottom-0 right-0 size-3 border-state-select border-b-2 border-r-2"
            />
          </div>
          <Button
            ref={candidateActionRef}
            type="button"
            variant="outline"
            size="lg"
            aria-label={candidateActionButtonLabel}
            data-candidate-action="true"
            data-candidate-action-note-id={note.id}
            data-placement={candidateOverlayLayout?.action.placement}
            // 処理中は disabled にしない。disabled にするとキーボードのフォーカスが外れる。
            // 二重押下は performCandidateAction が止める。
            disabled={disabled}
            aria-disabled={candidatePending || undefined}
            aria-busy={candidatePending}
            tabIndex={isCandidateActionVisible ? 0 : -1}
            onPointerEnter={() => {
              isPointerOverCandidateActionRef.current = true;
              cancelPointerActionHide();
              claimPointerAction();
              setIsPointerActionVisible(true);
            }}
            onPointerLeave={() => {
              isPointerOverCandidateActionRef.current = false;
              schedulePointerActionHide();
            }}
            onFocus={() => {
              cancelFocusActionHide();
              setIsFocusActionVisible(true);
            }}
            onBlur={scheduleFocusActionHide}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                // Esc で隠し、フォーカスは付箋へ戻す（Tab でまた出せる）。
                event.preventDefault();
                event.stopPropagation();
                hideCandidateAction();
                focusSurfaceSilently();
                onCandidateActionDismiss?.(note.id);
                return;
              }
              if (event.key !== "Tab") return;
              if (event.shiftKey) {
                event.preventDefault();
                surfaceRef.current?.focus({ preventScroll: true });
                return;
              }
              const surface = surfaceRef.current;
              if (!surface) return;
              const nextFocus = getNextTabbableElement(surface);
              if (!nextFocus) return;
              event.preventDefault();
              nextFocus.focus();
            }}
            onClick={(event) => {
              event.stopPropagation();
              performCandidateAction(event);
            }}
            // ほかの道具（メニュー・HUD）と同じ白い浮遊ボタンにし、
            // 除外の意味は文字とアイコンの危険色だけで伝える（DESIGN.md「ボタン」）。
            // 送信中も文言・透明度をチラつかせず、当たり判定を保ったまま二重押下だけ防ぐ。
            className={cn(
              "fixed z-40 gap-1 px-1 text-xs font-bold shadow-tool transition-opacity",
              note.excluded
                ? "text-foreground"
                : "text-danger-text hover:bg-danger-soft hover:text-danger-text",
              isCandidateActionVisible
                ? "pointer-events-auto opacity-100 disabled:pointer-events-auto"
                : "pointer-events-none opacity-0",
            )}
            style={{
              height: CANDIDATE_ACTION_HEIGHT_PX,
              left: candidateOverlayLayout?.action.left,
              top: candidateOverlayLayout?.action.top,
              width: CANDIDATE_ACTION_WIDTH_PX,
            }}
          >
            {note.excluded ? (
              <ListPlus aria-hidden="true" className="size-4" />
            ) : (
              <ListMinus aria-hidden="true" className="size-4" />
            )}
            {candidateActionText}
          </Button>
          {isActionMenuOpen ? (
            <div
              role="menu"
              data-candidate-menu="true"
              aria-label={t("candidateActions")}
              className="fixed z-[41] min-w-36 rounded-lg border border-border bg-popover p-1 shadow-tool"
              style={{
                left: candidateOverlayLayout?.menu.left,
                top: candidateOverlayLayout?.menu.top,
                width: CANDIDATE_MENU_WIDTH_PX,
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                event.stopPropagation();
                setIsActionMenuOpen(false);
                surfaceRef.current?.focus({ preventScroll: true });
              }}
            >
              <button
                ref={menuItemRef}
                type="button"
                role="menuitem"
                onClick={(event) => {
                  event.stopPropagation();
                  performCandidateAction(event);
                }}
                className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-base font-semibold text-foreground outline-none hover:bg-muted focus:bg-muted"
              >
                {note.excluded ? (
                  <ListPlus aria-hidden="true" className="size-4" />
                ) : (
                  <ListMinus aria-hidden="true" className="size-4" />
                )}
                {candidateActionLabel}
              </button>
            </div>
          ) : null}
        </>
      )}
    </CandidateOverlayPortal>
  ) : null;

  const decisionStampTextSpace = isDecided ? DECISION_STAMP_TEXT_SPACE : 0;
  const noteHeight = Math.min(
    maxDisplayHeight,
    getNoteHeight(localContent, note.fontSize, {
      extraRightSpace: decisionStampTextSpace,
    }),
  );
  // ふきだし型は盤面の上だけ。本文を拡大して読む表示は付箋の大きさのまま使う。
  const bubbleSize =
    noteStyle === "bubble" && bodyFontSize === undefined
      ? bubbleNoteSize(localContent, note.fontSize, {
          bottomSpace: 8,
          extraRightSpace: decisionStampTextSpace,
        })
      : null;
  const textFontSize = bodyFontSize ?? note.fontSize;
  const textLineHeight = Math.ceil(textFontSize * 1.5);
  const stampTextPadding = decisionStampTextSpace
    ? `calc(var(--spacing) * 2 + ${decisionStampTextSpace}px)`
    : undefined;
  const isStampOnLeft = decisionPlacement?.stampCorner === "top-left";
  const textStyle = {
    fontSize: `${textFontSize}px`,
    lineHeight: `${textLineHeight}px`,
    // 決定のはんこが1行目の文字へかぶさらないよう、はんこの側の余白を広げて手前で折り返す。
    paddingLeft:
      stampTextPadding && isStampOnLeft ? stampTextPadding : undefined,
    paddingRight:
      stampTextPadding && !isStampOnLeft ? stampTextPadding : undefined,
  } satisfies React.CSSProperties;
  // 本文の上下は pt-2・pb-2。票は付箋の角の外にはみ出す札に出すので、中に余白を取らない。
  const textTopSpace = 8;
  const textBottomSpace = 8;
  // 枠の高さを保ったまま大きな文字で見せるとき、textarea は行の途中で切れて
  // 「…」も出せない。読むための本文を重ね、収まる行数で省く。
  const clampedBodyLines =
    bodyFontSize !== undefined && !isEditing && localContent.length > 0
      ? Math.max(
          1,
          Math.floor(
            (noteHeight - textTopSpace - textBottomSpace) / textLineHeight,
          ),
        )
      : null;

  // 盤面が置き方を渡さない所（付箋を単体で描く所）でも、右下のはんこには重ねない。
  const voteBadgeShift =
    voteBadgePlacement?.shift ??
    (isDecided && decisionPlacement?.stampCorner === "bottom-right"
      ? VOTE_BADGE_STAMP_SHIFT
      : 0);
  const voteBadgeDrop = voteBadgePlacement?.drop ?? 0;
  const voteBadgeItems = (["subjective", "objective"] as const).flatMap(
    (kind) => {
      if (vote.displayMode === "result") {
        const count = note.dotVotes[kind].count ?? 0;
        if (count <= 0) return [];
        return [
          <DotVoteSticker
            key={kind}
            kind={kind}
            count={count}
            aiCount={
              note.dotVoteStickers.filter(
                (sticker) => sticker.ai === true && sticker.kind === kind,
              ).length
            }
            state="result"
            phase={vote.phase}
            jitterSeed={note.id}
          />,
        ];
      }
      if (vote.displayMode !== "voting") return [];
      // 投票中は自分の票だけを、種類ごとに 1 枚の札にまとめる。札を押すと、その種類で
      // 最後に貼った 1 票を取り消し、つかんで動かすと同じ 1 票を別の付箋へ貼り直せる。
      const stickers = note.dotVoteStickers.filter(
        (sticker) => sticker.kind === kind,
      );
      const count =
        stickers.length > 0 ? stickers.length : note.dotVotes[kind].ownCount;
      if (count <= 0) return [];
      const last = stickers.at(-1);
      const pending =
        pendingVoteKinds.includes(kind) ||
        stickers.some((sticker) => pendingVoteStickerIds.has(sticker.id));
      const interactive = !disabled && vote.canVote && !pending;
      return [
        <span
          key={kind}
          // 盤面は、自分の票の札への押下を付箋への投票と分けるのにこの印を使う。
          data-vote-own-badge={kind}
          className="pointer-events-auto inline-flex"
        >
          <DotVoteSticker
            kind={kind}
            phase={vote.phase}
            count={count}
            state={pending ? "pending" : "confirmed"}
            jitterSeed={note.id}
            stickerIds={stickers.map((sticker) => sticker.id)}
            onRemove={
              !interactive
                ? undefined
                : last === undefined || vote.onStickerRemove === undefined
                  ? () => vote.onVoteRemove(note.id, kind)
                  : () => vote.onStickerRemove?.(last.id)
            }
            onDragStart={
              !interactive ||
              last === undefined ||
              vote.onStickerDragStart === undefined
                ? undefined
                : (event) => vote.onStickerDragStart?.(last.id, kind, event)
            }
          />
        </span>,
      ];
    },
  );
  // 決選投票の前の投票の票。消さずに、今の票の手前へ灰色の小さな札で残す。
  const previousVoteItems =
    note.previousVotes &&
    (vote.displayMode === "result" || vote.displayMode === "voting")
      ? (["subjective", "objective"] as const).flatMap((kind) => {
          const count = note.previousVotes?.[kind] ?? 0;
          if (count <= 0) return [];
          return [
            <DotVoteSticker
              key={kind}
              kind={kind}
              count={count}
              state="result"
              phase={vote.phase}
              jitterSeed={`${note.id}:previous`}
            />,
          ];
        })
      : [];
  if (previousVoteItems.length > 0)
    voteBadgeItems.unshift(
      <fieldset
        key="previous"
        aria-label={t("previousVotes")}
        className="m-0 flex min-w-0 origin-right scale-75 items-center gap-1 border-0 p-0 opacity-80 grayscale"
      >
        {previousVoteItems}
      </fieldset>,
    );
  const voteBadge =
    voteBadgeItems.length > 0 ? (
      <div
        data-testid="note-vote-badge"
        data-shift={voteBadgeShift || undefined}
        data-drop={voteBadgeDrop || undefined}
        data-raised={voteBadgePlacement?.raised || undefined}
        className={`pointer-events-none absolute flex items-center gap-1 ${VOTE_BADGE_POSITION_CLASS} ${
          voteBadgePlacement?.raised ? VOTE_BADGE_RAISED_CLASS : ""
        }`}
        style={
          voteBadgeShift > 0 || voteBadgeDrop > 0
            ? {
                transform: [
                  voteBadgeShift > 0 && `translateX(-${voteBadgeShift}px)`,
                  voteBadgeDrop > 0 && `translateY(${voteBadgeDrop}px)`,
                ]
                  .filter(Boolean)
                  .join(" "),
              }
            : undefined
        }
      >
        {voteBadgeItems}
      </div>
    ) : null;

  const excludedTone = note.excluded
    ? `${isSelected || isTouchActionVisible ? "opacity-90" : "opacity-45"} grayscale`
    : "";

  // 候補の操作は付箋の本体の後ろに置く（本体の ref が付いてから位置を測るため。描く先は body）。
  return (
    <>
      <StickyNote
        ref={noteRef}
        noteId={note.id}
        isLifted={isHeld || isVoteTarget}
        isSelected={isSelected}
        isDecided={isDecided}
        decisionPlacement={decisionPlacement}
        voteBadge={voteBadge}
        voteBadgeLayer={voteBadgeLayer}
        onStampClick={onClearDecision}
        stampDisabled={disabled}
        isAdoptionFocused={isAdoptionFocused}
        decideHint={decideHint}
        color={note.color}
        aiAuthored={note.aiAuthored === true}
        height={
          bubbleSize ? Math.min(noteHeight, bubbleSize.height) : noteHeight
        }
        width={bubbleSize?.width}
        shape={bubbleSize ? "bubble" : "sticky"}
        testId="note-card"
        grab={
          isHeld
            ? "held"
            : !canMoveNote ||
                disabled ||
                isEditing ||
                interactionTool === "hand"
              ? "still"
              : grip === "pressed"
                ? "pressed"
                : "movable"
        }
        grabOrigin={grabOrigin}
        data-editing={isEditing || undefined}
        data-vote-drop-target={
          vote.displayMode === "voting" && vote.canVote ? true : undefined
        }
        data-excluded={note.excluded || undefined}
        // 前の層に描く札にも、除外した付箋と同じ弱め方を付ける。
        voteBadgeLayerClassName={excludedTone}
        className={`${className ?? "absolute"} group ${note.excluded ? "z-0" : "z-10"} ${
          note.excluded
            ? `${excludedTone} transition-opacity hover:opacity-90 focus-within:opacity-90`
            : ""
        }`}
        style={
          style ?? {
            left: note.x,
            top: note.y,
          }
        }
      >
        {note.excluded ? (
          <span className="pointer-events-none absolute bottom-1 right-1 z-20 rounded-full bg-background/90 px-1 py-0.5 text-xs font-semibold text-muted-foreground">
            {t("excluded")}
          </span>
        ) : null}
        {searchTerms && !isEditing ? (
          // 本文は入力欄に出ているので、同じ折り返しの透明な文字を後ろに敷いて、当たった所だけ塗る。
          <p
            aria-hidden="true"
            data-testid="note-search-marks"
            className={`pointer-events-none absolute inset-x-0 top-0 overflow-hidden whitespace-pre-wrap break-words pt-2 text-transparent ${
              bubbleSize ? "px-3 font-bold [word-break:break-all]" : "px-2"
            }`}
            style={
              clampedBodyLines === null
                ? textStyle
                : {
                    ...textStyle,
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: clampedBodyLines,
                  }
            }
          >
            <SearchMarks text={localContent} terms={searchTerms} />
          </p>
        ) : null}
        <textarea
          ref={textareaRef}
          value={localContent}
          readOnly={!(isEditing || isKeyTargetArmed) || note.excluded}
          // サーバー（RoomDO）は上限超過を invalid-message で拒否するため、
          // UI 側でも同じコントラクト定数で「そもそも入力できない」形に塞ぐ。
          maxLength={NOTE_CONTENT_MAX_LENGTH}
          tabIndex={isEditing ? 0 : -1}
          // 選んだ付箋の、打ち始めを待つ入力先。盤面のキー操作は文字の入力欄として扱わない。
          // 待っている間に貼った文字は打ったのと同じく本文に入り、画像は盤面が受ける。
          data-note-key-target={isKeyTargetArmed ? "" : undefined}
          aria-keyshortcuts={
            isKeyTargetArmed && onBranchKey ? BRANCH_KEY_SHORTCUTS : undefined
          }
          onPointerDown={handleEditingPointerDown}
          onPointerMove={handleEditingPointerMove}
          onPointerUp={endEditingPress}
          onPointerCancel={endEditingPress}
          onLostPointerCapture={() => {
            editingPressRef.current = null;
          }}
          onChange={(event) => {
            if (disabled) return;
            if (isKeyTargetArmed) setIsEditing(true);
            setLocalContent(event.target.value);
            onDraftChange?.(note.id, event.target.value);
          }}
          onCompositionStart={() => {
            if (disabled) return;
            if (isKeyTargetArmed) setIsEditing(true);
            compositionActiveRef.current = true;
            onDraftCompositionStart?.(note.id);
          }}
          onCompositionEnd={(event) => {
            compositionActiveRef.current = false;
            if (disabled) {
              blurDuringCompositionRef.current = false;
              return;
            }
            const composedText = event.currentTarget.value;
            setLocalContent(composedText);
            onDraftCompositionEnd?.(note.id, composedText);
            if (blurDuringCompositionRef.current) {
              blurDuringCompositionRef.current = false;
              compositionSaveTimeoutRef.current = setTimeout(() => {
                compositionSaveTimeoutRef.current = null;
                const finalText = textareaRef.current?.value ?? composedText;
                onDraftChange?.(note.id, finalText);
                onContentChange(note.id, finalText);
                setIsEditing(false);
              }, 0);
            }
          }}
          onBlur={(event) => {
            // 共有操作停止後のblurは、回収済みの入力を盤面の表示値で上書きしない。
            // 入力はonChangeで下書き層へ渡してある。
            if (disabled) {
              setIsEditing(false);
              return;
            }
            if (compositionActiveRef.current) {
              blurDuringCompositionRef.current = true;
              onDraftChange?.(note.id, event.target.value);
              return;
            }
            setIsEditing(false);
            if (cancelEditRef.current) {
              cancelEditRef.current = false;
              return;
            }
            // 打ち始めを待っていただけ（編集に入っていない）の blur では確定しない。
            if (editsInPlace && !isEditing && !wasEditingRef.current) return;
            if (editingDisabled || !canEditNote || note.excluded) {
              return;
            }
            if (onDraftChange) onDraftChange(note.id, event.target.value);
            onContentChange(note.id, event.target.value);
          }}
          onKeyDown={(event) => {
            if (
              compositionActiveRef.current ||
              event.nativeEvent.isComposing ||
              event.keyCode === 229
            ) {
              // 待っている欄で変換が始まったら、そのまま編集に入る（1 文字目を取りこぼさない）。
              // 日本語入力がオンの Space は盤面のパンに渡す（空白は beforeinput で止める）。
              if (isKeyTargetArmed && event.code === "Space") return;
              if (isKeyTargetArmed && !disabled) setIsEditing(true);
              event.stopPropagation();
              return;
            }
            if (isKeyTargetArmed) {
              handleArmedKeyDown(event);
              return;
            }
            if (!isEditing) return;
            if (!editsInPlace) {
              if (event.key === "Escape") {
                event.stopPropagation();
                // マイ付箋の Escape はキャンセルではなく「編集の完了」（tldraw 踏襲）。
                // 編集終了でフォーカスがサーフェスへ移り、上の onBlur が発火して
                // 内容が確定する。誤操作で入力を失わせないための意図的な挙動。
                setIsEditing(false);
              }
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              cancelEditing();
              return;
            }
            // Enter で確定、Shift+Enter で改行。確定は編集を終えた後の blur で送る。
            // 枝の板では、確定してから Enter は兄弟・Tab は子を足す。
            const branchNext =
              onBranchKey &&
              !event.shiftKey &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey
                ? event.key === "Enter"
                  ? "sibling"
                  : event.key === "Tab"
                    ? "child"
                    : null
                : null;
            if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
              event.preventDefault();
              event.stopPropagation();
              setIsEditing(false);
            }
            if (branchNext !== null) {
              event.preventDefault();
              event.stopPropagation();
              if (branchNext === "child") setIsEditing(false);
              onBranchKey?.(note.id, branchNext);
            }
          }}
          // 拡大した本文は16px前提の枠に収まらないことがあるので、編集中だけ
          // 入りきらない行へスクロールでき、入力中の行が隠れないようにする。
          className={`min-h-0 flex-1 resize-none ${
            bodyFontSize !== undefined && isEditing
              ? "overflow-y-auto"
              : "overflow-y-hidden"
          } bg-transparent ${
            // ふきだしは枠の内側に余白を取り、hidane のように太字で読ませる（幅は bubbleNoteSize と同じ余白）。
            bubbleSize ? "px-3 font-bold [word-break:break-all]" : "px-2"
          } pt-2 pb-2 outline-none ${isEditing ? "" : "pointer-events-none select-none"} ${
            // 待っている欄は選んだ付箋の見た目のまま。文字カーソルを出さない。
            isKeyTargetArmed ? "caret-transparent" : ""
          } ${
            clampedBodyLines === null ? "text-foreground" : "text-transparent"
          } ${searchTerms ? "relative" : ""}`}
          style={textStyle}
          placeholder={isPrivateReading ? undefined : t("placeholder")}
          // マイ付箋の読み取り中は placeholder を出さないので、名前が無い欄に
          // ならないよう付箋の本文と分かる名前を付ける。ボード上は従来どおり。
          aria-label={
            isPrivateReading
              ? t("body")
              : // 待っている欄は、選んだ付箋（表面）と同じ名前で読む。
                isKeyTargetArmed
                ? t("note")
                : undefined
          }
        />
        {clampedBodyLines === null ? null : (
          <p
            aria-hidden="true"
            data-testid="note-card-clamped-body"
            className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden whitespace-pre-wrap break-words px-2 pt-2 text-foreground"
            style={{
              ...textStyle,
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: clampedBodyLines,
            }}
          >
            {localContent}
          </p>
        )}
        {!isEditing && (
          // 選択・ドラッグ・キー操作を受ける透明なサーフェス。
          // button要素は対話的な子要素(textarea)を持てないため、カード全体を
          // buttonにせず、非編集時だけ本文の上に実buttonを重ねる。
          // 編集中はアンマウントされるので、ポインター操作もBackspaceも
          // 自然にtextarea側へ渡る。
          <button
            ref={surfaceRef}
            data-canvas-note-surface="true"
            type="button"
            aria-label={
              selectedStampKind === null
                ? note.excluded
                  ? t("excludedNote")
                  : t("note")
                : t("voteOnNote", {
                    sticker: dotVoteStickerName(
                      selectedStampKind,
                      vote.phase,
                      locale === "en" ? "en" : "ja",
                    ),
                  })
            }
            aria-pressed={isSelected}
            aria-keyshortcuts={
              onBranchKey && isSelected && !isMultiSelected
                ? BRANCH_KEY_SHORTCUTS
                : undefined
            }
            aria-disabled={disabled || undefined}
            aria-haspopup={canCandidateAction ? "menu" : undefined}
            aria-expanded={canCandidateAction ? isActionMenuOpen : undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={cancelPointer}
            onLostPointerCapture={handlePointerCaptureLost}
            onPointerEnter={schedulePointerActionShow}
            onPointerLeave={() => {
              pointerShowSuppressedRef.current = false;
              schedulePointerActionHide();
            }}
            onFocus={() => {
              // 操作を済ませた後に戻したフォーカスでは、ボタンを出し直さない。
              if (silentSurfaceFocusRef.current) return;
              cancelFocusActionHide();
              setIsFocusActionVisible(true);
              // 打ち始めを待つ欄があれば、キーはそちらで受ける。
              if (isKeyTargetArmed && !leavingKeyTargetRef.current)
                focusKeyTarget();
            }}
            onBlur={scheduleFocusActionHide}
            onKeyDown={handleKeyDown}
            onContextMenu={handleContextMenu}
            className={`absolute inset-0 z-10 touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
              disabled
                ? "cursor-not-allowed"
                : selectedStampKind !== null
                  ? "cursor-none"
                  : interactionTool === "hand"
                    ? "cursor-grab"
                    : isOwnDrag
                      ? "cursor-grabbing"
                      : "cursor-default"
            }`}
          />
        )}
      </StickyNote>
      {candidateOverlay}
    </>
  );
}

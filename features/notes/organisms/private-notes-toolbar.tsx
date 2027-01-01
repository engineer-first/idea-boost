"use client";

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  LockKeyhole,
  Send,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import toolMotion from "@/components/ui/tool-motion.module.css";
import { Hint } from "@/components/ui/tooltip";
import {
  getNoteHeight,
  NOTE_DEFAULT_FONT_SIZE,
  NOTE_WIDTH,
} from "@/contracts/board";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";
import {
  persistComposerDraft,
  takeComposerDraft,
} from "../logic/composer-draft-storage";
import { hasLocalSpeechRecognition } from "../logic/local-speech-recognition";
import type { Note } from "../logic/notes-reducer";
import { canUseMicrophone } from "../logic/voice-microphone";
import {
  appendVoiceText,
  endsSentence,
  speechLangFor,
} from "../logic/voice-text";
import { NoteCard } from "../molecules/note-card";
import { StickyNote } from "../molecules/sticky-note";
import { useVoiceInputSetting } from "../molecules/voice-input-setting";

// マイクは押す人のブラウザでだけ使うので、初回表示の JS に含めず後から読み込む。
const VoiceInputControl = lazy(() =>
  import("../molecules/voice-input-control").then((module) => ({
    default: module.VoiceInputControl,
  })),
);

// スマホ縦のシートのつまみ。押したとみなす指のぶれと、引いたとみなす距離（px）。
const SHEET_TAP_SLOP = 8;
const SHEET_SWIPE_DISTANCE = 24;
const SHEET_SWIPE_CLICK_WINDOW = 500;

export type PrivateNotesToolbarProps = {
  rollbackRevision?: number;
  notes: Note[];
  exampleNotes?: readonly string[];
  /** 問いを書くステップ。書く欄の薄い字を、問いの形の誘いにする。 */
  writesQuestion?: boolean;
  /** 書く欄（workspace）の付箋の並びの上に置くもの。インタビュー（ADR 0056）など。 */
  workspaceAside?: ReactNode;
  disabled: boolean;
  editingDisabled?: boolean;
  canEditNote: boolean;
  className?: string;
  toolbarRef?: React.RefObject<HTMLDivElement | null>;
  selectedNoteId: string | null;
  canCreateNote: boolean;
  canDeleteNote: boolean;
  canMoveNote: boolean;
  sharingHint?: string;
  /** 共有できない操作を試している間、sharingHint を注意の面で強調する。 */
  sharingHintEmphasized?: boolean;
  presentation?: "dock" | "workspace";
  workspaceCollapsible?: boolean;
  workspaceExpanded?: boolean;
  onWorkspaceExpandedChange?: (expanded: boolean) => void;
  expandOnWorkspaceExit?: boolean;
  workspaceExitTransitionPending?: boolean;
  defaultExpanded?: boolean;
  expandRequest?: number;
  addRequest?: number;
  addActionRef?: React.RefObject<((content?: string) => void) | null>;
  noteCreationPending?: boolean;
  noteCreationReceipt?: { operationId: string; noteId: string };
  noteCreationFocusContext?: string;
  /** 渡すと、書く欄の書きかけをこの鍵でタブの中に残し、再読み込みの後に戻す。 */
  composerDraftKey?: string;
  /** 書きかけを書いたフェーズ。違うフェーズの欄には戻さない。 */
  composerDraftPhase?: number;
  dropPlaceholder?: { noteId: string };
  onSelect: (noteId: string | null) => void;
  onAdd: (content?: string) => string | null;
  onContentChange: (noteId: string, content: string) => void;
  draftValue?: (noteId: string) => string | undefined;
  onDraftChange?: (noteId: string, content: string) => void;
  onDraftCompositionStart?: (noteId: string) => void;
  onDraftCompositionEnd?: (noteId: string, content: string) => void;
  onDelete: (noteId: string) => void;
  onDragStart: (
    noteId: string,
    event: React.PointerEvent<HTMLElement>,
    origin?: { clientX: number; clientY: number },
  ) => void;
  /**
   * スマホ縦で、右の欄ではなく画面下のシートとして出す（B1）。少しだけ見せる（1 段）と
   * 全部見せるを、上のつまみで切り替える。
   */
  sheet?: boolean;
  /** 渡すと、選んだマイ付箋を盤面へ出すボタンをシートの下に出す。ドラッグで出す操作も残る。 */
  onPublishSelected?: (noteId: string) => void;
  /** 渡すと、マイ付箋を選んでいる間シートの下にこの案内を出す（2 軸マップで置き先をタップする E1）。 */
  selectedHint?: string;
  /** 少しだけ見せる間を付箋の上端だけにして、シートを低くする（2 軸マップでマップの場所を残す）。 */
  compactPeek?: boolean;
};

// 参照情報を避けて列が5つ入らないときも、余りを左右に分けて入力欄と同じ中心に並べる。
const workspaceGrid =
  "max-w-[var(--private-notes-grid-width)] grid-cols-[repeat(auto-fill,var(--private-note-width))] justify-center-safe gap-x-[var(--private-note-column-gap)] gap-y-6";
const workspaceComposer =
  "mx-auto w-full max-w-[var(--private-note-composer-width)]";
const composerTextLayout =
  "col-start-1 row-start-1 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] px-4 py-4 text-base leading-6";

const workspaceWidths = {
  "--private-note-width": `${NOTE_WIDTH}px`,
  "--private-note-column-gap": "0.75rem",
  "--private-notes-grid-width":
    "calc(5 * var(--private-note-width) + 4 * var(--private-note-column-gap))",
  "--private-note-composer-width":
    "calc(3 * var(--private-note-width) + 2 * var(--private-note-column-gap))",
} as React.CSSProperties;

type ComposerNoteScroll = {
  targetTop: number;
  waitingNotes: Set<HTMLElement>;
  cancel: () => void;
};

type ComposerNoteMotion = {
  scroll: ComposerNoteScroll | null;
  animations: Set<Animation>;
};

function playComposerNoteEntrance(
  note: HTMLElement,
  x: number,
  y: number,
  animations?: Set<Animation>,
) {
  // 実カードを移動させ、最後は一覧上の位置に戻す。
  const animation = note.animate?.(
    [
      { transform: `translate(${x}px, ${y}px)`, opacity: 0.35 },
      { transform: "none", opacity: 1 },
    ],
    { duration: 250, easing: "ease-out" },
  );
  if (animation && animations) {
    animations.add(animation);
    const forgetAnimation = () => {
      animations.delete(animation);
    };
    animation.onfinish = forgetAnimation;
    animation.oncancel = forgetAnimation;
  }
  return animation;
}

function revealComposerNoteWhileScrolling(
  note: HTMLElement,
  composer: HTMLTextAreaElement,
  scrollContainer: HTMLElement,
  targetTop: number,
  motion: ComposerNoteMotion,
) {
  const active = motion.scroll;
  const waitingNotes = active?.waitingNotes ?? new Set<HTMLElement>();
  waitingNotes.add(note);
  if (active?.targetTop === targetTop) return;
  active?.cancel();

  const startTop = scrollContainer.scrollTop;
  const scrollDistance = targetTop - startTop;
  const animatingNotes = new Map<HTMLElement, Animation>();
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let frame: number;
  let startedAt: number | undefined;
  const finish = () => {
    listeners.abort();
    for (const card of animatingNotes.keys()) {
      card.style.removeProperty("translate");
    }
    motion.scroll = null;
  };
  const cancel = () => {
    cancelAnimationFrame(frame);
    for (const animation of animatingNotes.values()) {
      if (motion.animations.delete(animation)) animation.cancel();
    }
    finish();
  };
  const animateVisibleNotes = () => {
    const clipTop =
      scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop;
    const clipBottom = clipTop + scrollContainer.clientHeight;
    const scrollOffset = scrollContainer.scrollTop - targetTop;
    const translate = `0px ${scrollOffset}px`;
    // 一覧が動いている間も、付箋の着地点はスクロール後の位置に保つ。
    for (const card of animatingNotes.keys()) card.style.translate = translate;
    for (const waitingNote of waitingNotes) {
      if (!scrollContainer.contains(waitingNote)) {
        waitingNotes.delete(waitingNote);
        continue;
      }
      const bounds = waitingNote.getBoundingClientRect();
      if (bounds.top >= clipBottom || bounds.bottom <= clipTop) continue;
      const origin = composer.getBoundingClientRect();
      waitingNote.style.translate = translate;
      const animation = playComposerNoteEntrance(
        waitingNote,
        origin.left - bounds.left,
        origin.bottom - bounds.top - scrollOffset,
        motion.animations,
      );
      if (animation) {
        animatingNotes.set(waitingNote, animation);
      } else {
        waitingNote.style.removeProperty("translate");
      }
      waitingNotes.delete(waitingNote);
    }
  };
  const scrollFrame = (now: number) => {
    startedAt ??= now;
    const progress = Math.min((now - startedAt) / 200, 1);
    const easedProgress = progress * progress * (3 - 2 * progress);
    // 一覧と付箋の位置を同じフレームで更新して、着地点を固定する。
    scrollContainer.scrollTo({
      top: startTop + scrollDistance * easedProgress,
      behavior: "instant",
    });
    animateVisibleNotes();
    if (progress === 1) finish();
    else frame = requestAnimationFrame(scrollFrame);
  };

  motion.scroll = { targetTop, waitingNotes, cancel };
  scrollContainer.addEventListener("pointerdown", cancel, options);
  scrollContainer.addEventListener("wheel", cancel, {
    ...options,
    passive: true,
  });
  frame = requestAnimationFrame(scrollFrame);
}

function animateNoteFromComposer(
  note: HTMLElement,
  composer: HTMLTextAreaElement,
  scrollContainer: HTMLElement,
  motion?: ComposerNoteMotion,
) {
  if (scrollContainer.clientHeight === 0) return;

  const listViewportTop =
    scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop;
  const bounds = note.getBoundingClientRect();
  const lastFullyVisibleTop =
    listViewportTop + scrollContainer.clientHeight - bounds.height;
  const visibleNoteTop = Math.max(
    listViewportTop,
    Math.min(bounds.top, lastFullyVisibleTop),
  );
  const scrollTop = scrollContainer.scrollTop;
  const targetTop = Math.max(
    0,
    Math.min(
      scrollContainer.scrollHeight - scrollContainer.clientHeight,
      scrollTop + bounds.top - visibleNoteTop,
    ),
  );
  const reduceMotion = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  if (Math.abs(targetTop - scrollTop) >= 1) {
    if (motion && !reduceMotion) {
      revealComposerNoteWhileScrolling(
        note,
        composer,
        scrollContainer,
        targetTop,
        motion,
      );
      return;
    }
    scrollContainer.scrollTop = targetTop;
  }
  if (reduceMotion) return;

  const origin = composer.getBoundingClientRect();
  const destination = note.getBoundingClientRect();
  playComposerNoteEntrance(
    note,
    origin.left - destination.left,
    origin.bottom - destination.top,
    motion?.animations,
  );
}

export function PrivateNotesToolbar({
  rollbackRevision = 0,
  notes,
  exampleNotes = [],
  writesQuestion = false,
  workspaceAside,
  disabled,
  editingDisabled = false,
  className,
  toolbarRef,
  selectedNoteId,
  canCreateNote,
  canDeleteNote,
  canMoveNote,
  sharingHint,
  sharingHintEmphasized = false,
  presentation = "dock",
  workspaceCollapsible = false,
  workspaceExpanded = false,
  onWorkspaceExpandedChange,
  expandOnWorkspaceExit = false,
  workspaceExitTransitionPending = false,
  canEditNote,
  defaultExpanded = true,
  expandRequest = 0,
  addRequest = 0,
  addActionRef,
  noteCreationPending = false,
  noteCreationReceipt,
  noteCreationFocusContext,
  composerDraftKey,
  composerDraftPhase,
  dropPlaceholder,
  onSelect,
  onAdd,
  onContentChange,
  draftValue,
  onDraftChange,
  onDraftCompositionStart,
  onDraftCompositionEnd,
  onDelete,
  onDragStart,
  sheet = false,
  onPublishSelected,
  selectedHint,
  compactPeek = false,
}: PrivateNotesToolbarProps) {
  const t = useTranslations("app.boardPrivateNotes");
  const isWorkspace = presentation === "workspace";
  const isSheet = sheet && !isWorkspace;
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  // シートは盤面を隠さないよう、少しだけ見せた状態から始める。
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  // つまみを指で引き上げる・引き下げる。指を離した後の click では切り替えない。
  const sheetSwipeRef = useRef<{ pointerId: number; y: number } | null>(null);
  // 引いた直後に届く click だけを無視する（届かなかったとき、次のキー操作を飲み込まない）。
  const sheetSwipedAtRef = useRef(0);
  const displayedExpanded = isSheet
    ? isSheetExpanded
    : workspaceCollapsible
      ? workspaceExpanded
      : !canCreateNote || isExpanded;
  const isListNoteSelected = notes.some((note) => note.id === selectedNoteId);
  const publishableNoteId =
    onPublishSelected && isListNoteSelected ? selectedNoteId : null;
  const isWritingCollapsed = workspaceCollapsible && !displayedExpanded;
  const lastEditedNoteIdRef = useRef<string | null>(null);
  const restoredWorkspaceRef = useRef(false);
  const previousPresentationRef = useRef(presentation);
  const pendingWorkspaceExitExpandRef = useRef(false);
  const [autoFocusNoteId, setAutoFocusNoteId] = useState<string | null>(null);
  const [newlyAddedNote, setNewlyAddedNote] = useState<{
    id: string;
    slideIn: boolean;
  } | null>(null);
  const [composerValue, setComposerValue] = useState("");
  // 入力欄の文に声で書いた分が入っているか（最後に声で足した文）。付箋にしたときに数えるだけで、本文は送らない。
  const composerVoiceTextRef = useRef<string | null>(null);
  const voiceInputSetting = useVoiceInputSetting();
  const [voiceInputSupported, setVoiceInputSupported] = useState(false);
  useEffect(() => {
    if (voiceInputSetting.enabled)
      setVoiceInputSupported(
        (voiceInputSetting.endpoint !== null && canUseMicrophone()) ||
          hasLocalSpeechRecognition(),
      );
  }, [voiceInputSetting]);
  const hasVoiceInput = voiceInputSetting.enabled && voiceInputSupported;
  // 聞き取りの途中の文。欄の続きに薄く見せるだけで、付箋には入れない。
  const [voiceInterim, setVoiceInterim] = useState("");
  // 声の文が句点で終わったときの、欄の文。欄がそのままなら、次の声との間に句点を入れる。
  const spokenSentenceEndsRef = useRef(new Set<string>());
  const speechLang = speechLangFor(useLocale());
  const composerComposingRef = useRef(false);
  // 日本語を変換している間に確定した声の文。変換を壊さないよう、変換が終わってから足す。
  const pendingVoiceTextsRef = useRef<string[]>([]);
  const appendVoiceTexts = useCallback(
    (texts: readonly string[]) => {
      // 声で書いた文は入力欄に足すだけ。付箋にはせず、本人が直して Enter で出す。
      setComposerValue((value) => {
        const sentenceEnds = spokenSentenceEndsRef.current;
        const next = texts.reduce((current, text) => {
          const appended = appendVoiceText(
            current,
            text,
            speechLang,
            sentenceEnds.has(current),
          );
          if (appended !== current && endsSentence(text))
            sentenceEnds.add(appended);
          return appended;
        }, value);
        // 実際に足せた分（字数の上限で切れた後）を、声から書いた印にする。
        const added = next.slice(value.length).trim();
        if (added) composerVoiceTextRef.current = added;
        return next;
      });
    },
    [speechLang],
  );
  const flushPendingVoiceTexts = useCallback(() => {
    const pending = pendingVoiceTextsRef.current;
    if (pending.length === 0) return;
    pendingVoiceTextsRef.current = [];
    appendVoiceTexts(pending);
  }, [appendVoiceTexts]);
  const handleVoiceText = useCallback(
    (text: string) => {
      if (composerComposingRef.current) {
        pendingVoiceTextsRef.current.push(text);
        return;
      }
      appendVoiceTexts([text]);
    },
    [appendVoiceTexts],
  );
  const composerHelpId = useId();
  const noteListId = useId();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // 入力欄は Enter のたびに空ける。保存は 1 枚ずつなので、返事を待つ文と、続けて Enter した文を控える。
  const pendingComposerCreationRef = useRef<{
    operationId: string;
    content: string;
    knownNoteIds: ReadonlySet<string>;
  } | null>(null);
  const queuedComposerNotesRef = useRef<
    { content: string; context: string | undefined }[]
  >([]);
  const wasCreationPendingRef = useRef(noteCreationPending);
  const createdFromComposerRef = useRef<string | null>(null);
  // 日本語を変換している間に保存できなかった文。変換を壊さないよう、変換が終わってから欄に戻す。
  const unsavedContentsRef = useRef<string[]>([]);
  const flushUnsavedContents = useCallback(() => {
    const unsaved = unsavedContentsRef.current;
    if (unsaved.length === 0 || composerComposingRef.current) return;
    unsavedContentsRef.current = [];
    // 書き始めた次の文を消さず、前の文とつながらないよう行を分ける。
    setComposerValue((value) =>
      [...unsaved, ...(value ? [value] : [])].join("\n"),
    );
  }, []);
  const sendComposerNote = useCallback(
    (content: string): boolean => {
      const operationId = onAdd(content);
      if (!operationId) return false;
      pendingComposerCreationRef.current = {
        operationId,
        content,
        knownNoteIds: new Set(notes.map((note) => note.id)),
      };
      return true;
    },
    [notes, onAdd],
  );
  const pendingCreationFocusRef = useRef<{
    operationId: string;
    generation: number;
    inputGeneration: number;
    context: string | undefined;
  } | null>(null);
  const interactionGenerationRef = useRef(0);
  const inputGenerationRef = useRef(0);
  const lastAddRequestRef = useRef(0);
  const pendingDeleteFocusRef = useRef<{
    id: string;
    index: number;
    surface: Element | null;
  } | null>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);
  const composerNoteMotionRef = useRef<ComposerNoteMotion>({
    scroll: null,
    animations: new Set(),
  });
  const listRef = useRef<HTMLDivElement>(null);
  const previousNoteTopsRef = useRef(new Map<string, number>());
  const noteAnimationsRef = useRef(new Map<HTMLElement, Animation>());
  const noteOrderKey = JSON.stringify(notes.map((note) => note.id));

  useLayoutEffect(() => {
    const presentationChanged =
      previousPresentationRef.current !== presentation;
    if (presentationChanged) previousPresentationRef.current = presentation;
    if (presentation !== "dock" || !expandOnWorkspaceExit) {
      pendingWorkspaceExitExpandRef.current = false;
      return;
    }
    if (!presentationChanged && !pendingWorkspaceExitExpandRef.current) return;
    if (workspaceExitTransitionPending) {
      pendingWorkspaceExitExpandRef.current = true;
      return;
    }
    pendingWorkspaceExitExpandRef.current = false;
    const activeElement = document.activeElement;
    const isFocusedEditor =
      activeElement instanceof HTMLTextAreaElement &&
      toolbarRef?.current?.contains(activeElement) &&
      !activeElement.readOnly;
    if (!isFocusedEditor) setIsExpanded(true);
  }, [
    expandOnWorkspaceExit,
    presentation,
    toolbarRef,
    workspaceExitTransitionPending,
  ]);

  const handleAddWithContent = useCallback(
    (content?: string) => {
      if (disabled || !canCreateNote || noteCreationPending) return;
      const editor = document.activeElement;
      if (
        editor instanceof HTMLTextAreaElement &&
        !editor.readOnly &&
        scrollContainerRef.current?.contains(editor)
      ) {
        const noteId =
          editor.closest<HTMLElement>("[data-note-id]")?.dataset.noteId;
        if (noteId) onContentChange(noteId, editor.value);
      }
      const operationId = content === undefined ? onAdd() : onAdd(content);
      if (!operationId) return;
      pendingCreationFocusRef.current = {
        operationId,
        generation: interactionGenerationRef.current,
        inputGeneration: inputGenerationRef.current,
        context: noteCreationFocusContext,
      };
      setIsExpanded(true);
    },
    [
      disabled,
      canCreateNote,
      noteCreationPending,
      noteCreationFocusContext,
      onAdd,
      onContentChange,
    ],
  );

  const handleAdd = useCallback(
    () => handleAddWithContent(),
    [handleAddWithContent],
  );

  const handleComposerKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (
        event.key !== "Enter" ||
        event.shiftKey ||
        event.nativeEvent.isComposing ||
        event.keyCode === 229 ||
        composerComposingRef.current
      )
        return;
      event.preventDefault();
      if (
        event.repeat ||
        event.altKey ||
        (event.ctrlKey && event.metaKey) ||
        !composerValue.trim() ||
        disabled ||
        !canCreateNote ||
        editingDisabled
      )
        return;
      if (noteCreationPending || pendingComposerCreationRef.current)
        queuedComposerNotesRef.current.push({
          content: composerValue,
          context: noteCreationFocusContext,
        });
      else if (!sendComposerNote(composerValue)) return;
      const voiceText = composerVoiceTextRef.current;
      composerVoiceTextRef.current = null;
      spokenSentenceEndsRef.current.clear();
      if (voiceText !== null && composerValue.includes(voiceText))
        void captureAnalyticsEvent("voice_input_note_added", {});
      setComposerValue("");
    },
    [
      canCreateNote,
      composerValue,
      disabled,
      editingDisabled,
      noteCreationFocusContext,
      noteCreationPending,
      sendComposerNote,
    ],
  );

  useLayoutEffect(() => {
    if (!addActionRef) return;
    addActionRef.current = handleAddWithContent;
    return () => {
      if (addActionRef.current === handleAddWithContent)
        addActionRef.current = null;
    };
  }, [addActionRef, handleAddWithContent]);

  useEffect(() => {
    const invalidateFocus = (event?: Event) => {
      if (
        event?.type === "input" ||
        event?.type === "compositionstart" ||
        event?.type === "compositionend"
      )
        inputGenerationRef.current += 1;
      interactionGenerationRef.current += 1;
    };
    const invalidateForKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Escape") invalidateFocus();
    };
    const events = [
      "input",
      "change",
      "compositionstart",
      "focusin",
      "focusout",
      "pointerdown",
    ] as const;
    for (const name of events)
      document.addEventListener(name, invalidateFocus, true);
    document.addEventListener("keydown", invalidateForKey, true);
    window.addEventListener("blur", invalidateFocus);
    return () => {
      for (const name of events)
        document.removeEventListener(name, invalidateFocus, true);
      document.removeEventListener("keydown", invalidateForKey, true);
      window.removeEventListener("blur", invalidateFocus);
    };
  }, []);

  useEffect(() => {
    const pending = pendingCreationFocusRef.current;
    if (!pending || pending.operationId !== noteCreationReceipt?.operationId)
      return;
    const insertedNote = notes.find(
      (note) => note.id === noteCreationReceipt.noteId,
    );
    if (!insertedNote) return;
    pendingCreationFocusRef.current = null;
    if (
      pending.context !== noteCreationFocusContext ||
      disabled ||
      !canCreateNote ||
      editingDisabled ||
      document.querySelector(
        '[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open], details[open]',
      ) ||
      pending.inputGeneration !== inputGenerationRef.current
    )
      return;
    const scrollContainer = scrollContainerRef.current;
    const insertedNoteElement = Array.from(
      scrollContainer?.querySelectorAll<HTMLElement>("[data-note-id]") ?? [],
    ).find((element) => element.dataset.noteId === insertedNote.id);
    const firstNoteElement =
      listRef.current?.querySelector<HTMLElement>("[data-note-id]");
    let slideIn = true;
    if (
      scrollContainer &&
      scrollContainer.clientHeight > 0 &&
      insertedNoteElement
    ) {
      const containerRect = scrollContainer.getBoundingClientRect();
      const noteRect = insertedNoteElement.getBoundingClientRect();
      const visibleTop = containerRect.top + scrollContainer.clientTop;
      const visibleBottom = visibleTop + scrollContainer.clientHeight;
      const firstRowTop =
        firstNoteElement?.getBoundingClientRect().top ?? noteRect.top;
      const isFirstRow = Math.abs(noteRect.top - firstRowTop) < 1;
      slideIn =
        isFirstRow &&
        noteRect.top >= visibleTop &&
        noteRect.bottom <= visibleBottom;
    }
    setNewlyAddedNote({ id: insertedNote.id, slideIn });
    if (pending.generation !== interactionGenerationRef.current) return;
    setAutoFocusNoteId(insertedNote.id);
    onSelect(insertedNote.id);
  }, [
    notes,
    noteCreationReceipt,
    noteCreationFocusContext,
    disabled,
    canCreateNote,
    editingDisabled,
    onSelect,
  ]);

  useEffect(() => {
    if (disabled || !canCreateNote || editingDisabled)
      pendingCreationFocusRef.current = null;
  }, [disabled, canCreateNote, editingDisabled]);

  useLayoutEffect(() => {
    if (!newlyAddedNote) return;

    const scrollContainer = scrollContainerRef.current;
    const insertedNote = Array.from(
      scrollContainer?.querySelectorAll<HTMLElement>("[data-note-id]") ?? [],
    ).find((element) => element.dataset.noteId === newlyAddedNote.id);
    if (scrollContainer && insertedNote) {
      const prefersReducedMotion =
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false;
      const behavior = prefersReducedMotion ? "auto" : "smooth";
      if (scrollContainer.clientHeight === 0) {
        // jsdomなどレイアウトを持たない環境では、従来通り要素の可視化APIを使う。
        insertedNote.scrollIntoView?.({ behavior, block: "nearest" });
      } else {
        const containerRect = scrollContainer.getBoundingClientRect();
        const noteRect = insertedNote.getBoundingClientRect();
        const visibleTop = containerRect.top + scrollContainer.clientTop;
        const visibleBottom = visibleTop + scrollContainer.clientHeight;
        const delta =
          noteRect.top < visibleTop
            ? noteRect.top - visibleTop
            : noteRect.bottom > visibleBottom
              ? noteRect.bottom - visibleBottom
              : 0;
        const currentScrollTop = scrollContainer.scrollTop;
        const maxScrollTop = Math.max(
          0,
          scrollContainer.scrollHeight - scrollContainer.clientHeight,
        );
        const targetScrollTop = Math.min(
          maxScrollTop,
          Math.max(0, currentScrollTop + delta),
        );
        if (targetScrollTop !== currentScrollTop) {
          // 新しい付箋が見切れる分だけ動かす。表示済みの同じ行まで再スクロールしない。
          scrollContainer.scrollTo({ top: targetScrollTop, behavior });
        } else if (delta !== 0) {
          insertedNote.scrollIntoView?.({ behavior, block: "nearest" });
        }
      }
    }

    const animationTimer = window.setTimeout(() => {
      setNewlyAddedNote((currentNote) =>
        currentNote?.id === newlyAddedNote.id ? null : currentNote,
      );
    }, 200);
    return () => window.clearTimeout(animationTimer);
  }, [newlyAddedNote]);

  useEffect(() => {
    if (expandRequest > 0 && !workspaceCollapsible) setIsExpanded(true);
  }, [expandRequest, workspaceCollapsible]);

  useLayoutEffect(() => {
    if (!workspaceCollapsible) {
      restoredWorkspaceRef.current = false;
      return;
    }
    const editor =
      scrollContainerRef.current?.querySelector<HTMLTextAreaElement>(
        "textarea:not([readonly])",
      );
    let noteId = editor?.closest<HTMLElement>("[data-note-id]")?.dataset.noteId;
    if (!restoredWorkspaceRef.current && notes.length > 0) {
      const edited = notes
        .filter((note) => note.contentRevision > 0)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      const lastEditedId = notes.some(
        (note) => note.id === lastEditedNoteIdRef.current,
      )
        ? lastEditedNoteIdRef.current
        : null;
      noteId = noteId ?? lastEditedId ?? edited?.id;
      restoredWorkspaceRef.current = true;
    }
    const note = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-note-id]") ?? [],
    ).find((element) => element.dataset.noteId === noteId);
    const keepNoteVisible = () => note?.scrollIntoView?.({ block: "nearest" });
    if (!workspaceExpanded || editor) keepNoteVisible();
    const scrollContainer = scrollContainerRef.current;
    if (
      workspaceExpanded ||
      !note ||
      !scrollContainer ||
      typeof ResizeObserver === "undefined"
    )
      return;
    // 縮小アニメーション中も、変わる表示範囲に合わせて編集中の付箋を追従させる。
    const observer = new ResizeObserver(keepNoteVisible);
    observer.observe(scrollContainer);
    return () => observer.disconnect();
  }, [workspaceCollapsible, workspaceExpanded, notes]);

  useLayoutEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    const toolbar = scrollContainer?.closest<HTMLElement>(
      '[data-testid="private-notes-toolbar"]',
    );
    if (!isWorkspace || !scrollContainer || !toolbar) return;
    // Windows などでスクロールバーが一覧の右を狭めても、入力欄の右にも同じ幅を空けて中心をそろえる。
    const measure = () =>
      toolbar.style.setProperty(
        "--private-notes-scrollbar-width",
        `${scrollContainer.offsetWidth - scrollContainer.clientWidth}px`,
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scrollContainer);
    return () => observer.disconnect();
  }, [isWorkspace]);

  useEffect(() => {
    if (addRequest <= 0 || addRequest === lastAddRequestRef.current) return;
    lastAddRequestRef.current = addRequest;
    handleAdd();
  }, [addRequest, handleAdd]);

  useLayoutEffect(() => {
    const pending = pendingDeleteFocusRef.current;
    if (!pending || notes.some((note) => note.id === pending.id)) return;
    pendingDeleteFocusRef.current = null;
    if (
      document.activeElement !== document.body &&
      document.activeElement !== pending.surface
    )
      return;
    const next = notes[Math.min(pending.index, notes.length - 1)];
    const card = next
      ? Array.from(
          listRef.current?.querySelectorAll<HTMLElement>("[data-note-id]") ??
            [],
        ).find((element) => element.dataset.noteId === next.id)
      : undefined;
    const target =
      card?.querySelector<HTMLButtonElement>("button") ?? composerRef.current;
    target?.focus({ preventScroll: true });
  }, [notes]);

  useLayoutEffect(() => {
    const elementsById = new Map<string, HTMLElement>();
    for (const element of Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-note-id]") ?? [],
    )) {
      const noteId = element.dataset.noteId;
      if (noteId) elementsById.set(noteId, element);
    }
    const elements = (JSON.parse(noteOrderKey) as string[]).flatMap(
      (noteId) => {
        const element = elementsById.get(noteId);
        return element ? [element] : [];
      },
    );
    const nextTops = new Map<string, number>();
    const reduceMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    for (const element of elements) {
      const noteId = element.dataset.noteId;
      if (!noteId) continue;
      // スクロールや追加アニメーションに影響されない、一覧内のレイアウト位置を読む。
      nextTops.set(noteId, element.offsetTop);
    }
    const previousTops = previousNoteTopsRef.current;
    const isAppend =
      nextTops.size > previousTops.size &&
      Array.from(previousTops.keys()).every(
        (id, index) => elements[index]?.dataset.noteId === id,
      );
    // geometryを全件readしてからanimationを開始し、各行のread/write反復を避ける。
    for (const element of elements) {
      const noteId = element.dataset.noteId;
      if (!noteId) continue;
      const top = nextTops.get(noteId);
      if (top === undefined) continue;
      const previousTop = previousTops.get(noteId);
      const delta = previousTop === undefined ? 0 : previousTop - top;
      if (!reduceMotion && !isAppend && delta !== 0) {
        const animation = element.animate?.(
          [
            { transform: `translateY(${delta}px)` },
            { transform: "translateY(0)" },
          ],
          { duration: 160, easing: "ease-out" },
        );
        if (animation) {
          noteAnimationsRef.current.set(element, animation);
          animation.onfinish = () => {
            if (noteAnimationsRef.current.get(element) === animation) {
              noteAnimationsRef.current.delete(element);
            }
          };
        }
      }
    }
    previousNoteTopsRef.current = nextTops;
    return () => {
      // 並びが続けて変わった場合は前の FLIP を止めてから新しい位置を測る。
      for (const animation of noteAnimationsRef.current.values()) {
        animation.cancel();
      }
      noteAnimationsRef.current.clear();
    };
  }, [noteOrderKey]);

  useLayoutEffect(() => {
    if (!isWritingCollapsed) return;
    const motion = composerNoteMotionRef.current;
    return () => {
      motion.scroll?.cancel();
      // 一覧のスクロールより後に終わる付箋の移動も止める。
      for (const animation of motion.animations) animation.cancel();
      motion.animations.clear();
    };
  }, [isWritingCollapsed]);

  useLayoutEffect(() => {
    const settled = wasCreationPendingRef.current && !noteCreationPending;
    wasCreationPendingRef.current = noteCreationPending;
    const pending = pendingComposerCreationRef.current;
    if (pending && pending.operationId === noteCreationReceipt?.operationId) {
      pendingComposerCreationRef.current = null;
      createdFromComposerRef.current = noteCreationReceipt.noteId;
    } else if (pending && settled) {
      pendingComposerCreationRef.current = null;
      // 返事だけ届かなかったときは、つなぎ直した後の一覧に付箋がある。二重に書かせない。
      const saved = notes.some(
        (note) =>
          !pending.knownNoteIds.has(note.id) &&
          note.content.trim() === pending.content.trim(),
      );
      if (!saved) {
        unsavedContentsRef.current.push(
          pending.content,
          ...queuedComposerNotesRef.current.map(({ content }) => content),
        );
        queuedComposerNotesRef.current = [];
      }
    }

    const queued = queuedComposerNotesRef.current;
    const next = queued[0];
    if (next && !noteCreationPending && !pendingComposerCreationRef.current) {
      const sent =
        !disabled &&
        canCreateNote &&
        !editingDisabled &&
        // 書いた後にステップが変わったら、別のステップの付箋にしない。
        next.context === noteCreationFocusContext &&
        sendComposerNote(next.content);
      if (sent) queued.shift();
      else
        unsavedContentsRef.current.push(
          ...queued.splice(0).map(({ content }) => content),
        );
    }
    flushUnsavedContents();
  }, [
    notes,
    noteCreationPending,
    noteCreationReceipt,
    noteCreationFocusContext,
    disabled,
    canCreateNote,
    editingDisabled,
    sendComposerNote,
    flushUnsavedContents,
  ]);

  useLayoutEffect(() => {
    const createdId = noteCreationReceipt?.noteId;
    if (!createdId || createdFromComposerRef.current !== createdId) return;
    const inserted = notes.find((note) => note.id === createdId);
    if (!inserted) return;
    createdFromComposerRef.current = null;

    const composer = composerRef.current;
    const scrollContainer = scrollContainerRef.current;
    if (composer && scrollContainer && document.activeElement === composer) {
      const card = Array.from(
        listRef.current?.querySelectorAll<HTMLElement>(
          '[data-testid="note-card"]',
        ) ?? [],
      ).find((element) => element.dataset.noteId === inserted.id);
      if (card) {
        animateNoteFromComposer(
          card,
          composer,
          scrollContainer,
          isWritingCollapsed ? composerNoteMotionRef.current : undefined,
        );
      }
    }
  }, [notes, noteCreationReceipt, isWritingCollapsed]);

  // 再読み込みの前の書きかけを、ルームの状態が届いて書けるようになった時に 1 度だけ戻す。
  const [restoredDraftKey, setRestoredDraftKey] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (
      !composerDraftKey ||
      composerDraftPhase === undefined ||
      !canCreateNote ||
      restoredDraftKey === composerDraftKey
    )
      return;
    const text = takeComposerDraft(
      composerDraftKey,
      composerDraftPhase,
      notes.map((note) => note.content),
    );
    setRestoredDraftKey(composerDraftKey);
    if (text) setComposerValue((value) => (value ? `${text}\n${value}` : text));
  }, [
    composerDraftKey,
    composerDraftPhase,
    canCreateNote,
    restoredDraftKey,
    notes,
  ]);
  // 変わった時だけ書く。退出などで消した後に、描き直しただけで書き戻さない。
  const savedDraftRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      !composerDraftKey ||
      composerDraftPhase === undefined ||
      restoredDraftKey !== composerDraftKey
    )
      return;
    const pending = pendingComposerCreationRef.current;
    const draft = {
      phase: composerDraftPhase,
      text: composerValue,
      sending: [
        ...unsavedContentsRef.current,
        ...(pending ? [pending.content] : []),
        ...queuedComposerNotesRef.current.map(({ content }) => content),
      ],
    };
    const serialized = JSON.stringify(draft);
    if (savedDraftRef.current === serialized) return;
    savedDraftRef.current = serialized;
    persistComposerDraft(composerDraftKey, draft);
  });

  const headerLabels = (
    <div
      hidden={isWritingCollapsed}
      className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 sm:gap-y-1"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {canCreateNote ? (
          <CardTitle
            as="h2"
            className="whitespace-nowrap font-normal text-sm/none md:text-base/none"
          >
            {t("title")}
          </CardTitle>
        ) : null}
        {/* 共有前の付箋がほかの人に見えないことを、鍵の形と札で示す（#1085）。 */}
        <p className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">
          <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />
          {t("privateOnly")}
        </p>
      </div>
      {canCreateNote ? (
        <p
          id={composerHelpId}
          // スマホ縦は画面のキーボードで Shift+Enter を使えないので、見た目からは外す。
          className="ms-auto text-right text-xs text-muted-foreground max-[639px]:sr-only"
        >
          {t("inputHint")}
        </p>
      ) : null}
    </div>
  );
  const voiceInterimTail = voiceInterim
    ? appendVoiceText(composerValue, voiceInterim, speechLang).slice(
        composerValue.length,
      )
    : "";
  const composer = canCreateNote ? (
    <div
      className={cn(
        "grid w-full grid-rows-[minmax(0,1fr)] overflow-hidden rounded-md bg-muted/60 ring-1 ring-border/80 transition-[background-color,box-shadow] duration-150 focus-within:bg-background focus-within:outline-1 focus-within:outline-primary/70 focus-within:ring-4 focus-within:ring-primary/12 motion-reduce:transition-none",
        // 自分だけの欄は淡い面なので、入力欄は白で書く場所として浮かせる。
        isWorkspace && "bg-card",
        isWritingCollapsed
          ? "col-start-1 row-start-1 h-10 min-w-0"
          : "min-h-14 max-h-32",
        workspaceCollapsible && !isWritingCollapsed && "col-span-2 row-start-2",
        isWorkspace && !workspaceCollapsible && workspaceComposer,
        hasVoiceInput && "grid-cols-[minmax(0,1fr)_auto]",
      )}
    >
      <div
        aria-hidden="true"
        className={cn(composerTextLayout, "invisible overflow-hidden")}
      >
        {/* 末尾の改行の後にも1行分の高さを確保する。 */}
        {composerValue}
        {voiceInterimTail ? (
          <span className="visible text-muted-foreground">
            {voiceInterimTail}
          </span>
        ) : null}
        {"\u200b"}
      </div>
      <textarea
        ref={composerRef}
        aria-label={t("inputLabel")}
        aria-describedby={composerHelpId}
        autoCapitalize="sentences"
        data-private-note-composer="true"
        // 回線が切れている間も書ける。止めるのは付箋にする所（Enter）だけ。
        disabled={editingDisabled}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        onChange={(event) => {
          const value = event.currentTarget.value;
          // 声で足した文を消したり打ち直したりしたら、声から書いた付箋として数えない。
          const voiceText = composerVoiceTextRef.current;
          if (voiceText !== null && !value.includes(voiceText))
            composerVoiceTextRef.current = null;
          setComposerValue(value);
        }}
        onCompositionStart={() => {
          composerComposingRef.current = true;
        }}
        onCompositionEnd={() => {
          composerComposingRef.current = false;
          flushUnsavedContents();
          // 変換を確定した input は compositionend より前に届く。待たせず足しても確定した文の後ろに並ぶ。
          flushPendingVoiceTexts();
        }}
        onBlur={() => {
          // 変換を終えずに離れたとき（compositionend が来ない）も、待たせた声の文を足す。
          composerComposingRef.current = false;
          flushUnsavedContents();
          flushPendingVoiceTexts();
        }}
        onKeyDown={handleComposerKeyDown}
        placeholder={
          voiceInterimTail
            ? undefined
            : t(writesQuestion ? "questionPlaceholder" : "placeholder")
        }
        rows={1}
        value={composerValue}
        className={cn(
          composerTextLayout,
          "size-full min-h-0 resize-none bg-transparent placeholder:text-muted-foreground focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
          // 右にマイクの知らせが出て狭くなっても、見本の文を折り返して切らない。
          isWritingCollapsed &&
            "px-3 py-2 placeholder-shown:overflow-hidden placeholder-shown:whitespace-nowrap",
        )}
      />
      {hasVoiceInput ? (
        <Suspense fallback={null}>
          <VoiceInputControl
            endpoint={voiceInputSetting.endpoint}
            onText={handleVoiceText}
            onInterim={setVoiceInterim}
            // 押した後も入力欄で直せるよう、書く場所へ戻す。
            onPressed={() => composerRef.current?.focus()}
            disabled={disabled || editingDisabled}
            className={cn(
              "col-start-2 row-start-1 pe-1.5",
              isWritingCollapsed ? "self-center" : "self-end pb-1.5",
            )}
          />
        </Suspense>
      ) : null}
    </div>
  ) : null;

  return (
    <Card
      ref={toolbarRef}
      className={cn(
        "flex max-w-full flex-col overflow-hidden transition-[box-shadow,background-color] duration-150",
        isWorkspace
          ? "h-full w-full max-w-7xl rounded-none border-0 bg-transparent shadow-none"
          : isSheet
            ? cn(
                "max-h-full w-full gap-0 py-0",
                displayedExpanded ? "h-full" : "h-auto",
              )
            : displayedExpanded
              ? cn(
                  "w-[min(15rem,calc(100vw-1.5rem))]",
                  !canCreateNote && notes.length === 0
                    ? "h-auto"
                    : "h-[calc(100vh-6rem)]",
                )
              : "h-auto w-[min(15rem,calc(100vw-1.5rem))]",
        className,
      )}
      style={isWorkspace ? workspaceWidths : undefined}
      data-testid="private-notes-toolbar"
      data-presentation={presentation}
      data-expanded={String(displayedExpanded)}
      data-sheet={isSheet ? "true" : undefined}
    >
      {isSheet ? (
        // つまみは引き出せる見た目の手がかりで、押すと少しだけ見せる・全部見せるを切り替える。
        <Hint label={t("sheetToggle")}>
          <button
            type="button"
            aria-expanded={displayedExpanded}
            aria-controls={noteListId}
            aria-label={t("sheetToggle")}
            // 縦に引く指をブラウザのスクロールにせず、つまみの操作として受ける。
            className="flex h-6 w-full shrink-0 cursor-pointer touch-none items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              sheetSwipeRef.current = {
                pointerId: event.pointerId,
                y: event.clientY,
              };
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerUp={(event) => {
              const start = sheetSwipeRef.current;
              sheetSwipeRef.current = null;
              if (start?.pointerId !== event.pointerId) return;
              const dy = event.clientY - start.y;
              // 少し動いただけなら押したのと同じに扱う。それより動いたら向きで決め、click では切り替えない。
              if (Math.abs(dy) <= SHEET_TAP_SLOP) return;
              sheetSwipedAtRef.current = event.timeStamp;
              if (dy <= -SHEET_SWIPE_DISTANCE) setIsSheetExpanded(true);
              else if (dy >= SHEET_SWIPE_DISTANCE) setIsSheetExpanded(false);
            }}
            onPointerCancel={() => {
              sheetSwipeRef.current = null;
            }}
            onClick={(event) => {
              const swipedAt = sheetSwipedAtRef.current;
              sheetSwipedAtRef.current = 0;
              if (
                swipedAt > 0 &&
                event.timeStamp - swipedAt < SHEET_SWIPE_CLICK_WINDOW
              )
                return;
              setIsSheetExpanded((expanded) => !expanded);
            }}
          >
            <span
              aria-hidden="true"
              className="h-1 w-10 rounded-full bg-line-strong"
            />
          </button>
        </Hint>
      ) : null}
      <CardHeader
        data-testid="private-notes-header"
        className={cn(
          "relative z-20 shrink-0",
          isWritingCollapsed
            ? "px-3 py-2"
            : isSheet
              ? "gap-1 px-3 pt-0 pb-1"
              : isWorkspace
                ? "max-h-full gap-1 px-3 pt-1 pb-1 sm:gap-2 sm:pt-3 md:px-5 md:pt-4"
                : "gap-2 px-2 pt-3 pb-1",
        )}
      >
        {workspaceCollapsible ? (
          <div
            className={cn(
              workspaceComposer,
              "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2",
            )}
            data-testid="private-notes-controls"
          >
            {headerLabels}
            {composer}
            <Button
              type="button"
              variant="outline"
              aria-expanded={displayedExpanded}
              aria-controls={noteListId}
              className={cn(
                toolMotion.button,
                // 欄が淡い操作面なので、ボタンは白のまま枠の色で押せることを示す。
                "col-start-2 row-start-1 h-10 w-24 text-sm hover:border-primary/50 hover:bg-card aria-expanded:bg-card",
              )}
              onPointerDown={(event) => {
                const editor = document.activeElement;
                if (
                  event.button === 0 &&
                  editor instanceof HTMLTextAreaElement &&
                  !editor.readOnly &&
                  (editor === composerRef.current ||
                    scrollContainerRef.current?.contains(editor))
                )
                  event.preventDefault();
              }}
              onClick={() => onWorkspaceExpandedChange?.(!workspaceExpanded)}
            >
              {displayedExpanded ? (
                <ArrowDown aria-hidden="true" />
              ) : (
                <ArrowUp aria-hidden="true" />
              )}
              {displayedExpanded ? t("collapse") : t("expand")}
            </Button>
          </div>
        ) : (
          <>
            <div
              className={cn(
                "flex shrink-0 items-center justify-between gap-2",
                isWorkspace && workspaceComposer,
              )}
              data-testid={canCreateNote ? "private-notes-controls" : undefined}
            >
              {headerLabels}
              {canCreateNote && !isWorkspace && !isSheet ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-expanded={displayedExpanded}
                  aria-label={t("openList", {
                    action: displayedExpanded ? t("close") : t("open"),
                  })}
                  className={toolMotion.button}
                  onClick={() => setIsExpanded((expanded) => !expanded)}
                >
                  {displayedExpanded ? (
                    <ChevronDown aria-hidden="true" />
                  ) : (
                    <ChevronUp aria-hidden="true" />
                  )}
                </Button>
              ) : null}
            </div>
            {composer}
          </>
        )}
        {!isWorkspace &&
        sharingHint &&
        // 低く見せるシート（2 軸マップ）では、マップを収める高さを残すため、1 段だけ見せる間は
        // 常時の案内文を出さない。注意で強調するときと全部見せるときは出す。
        !(
          isSheet &&
          compactPeek &&
          !displayedExpanded &&
          !sharingHintEmphasized
        ) ? (
          <p
            role="status"
            // 強調の有無で高さを変えず、ドラッグ中の一覧の位置を保つ。
            className={cn(
              "-mx-2 rounded-md px-2 py-1 text-xs [word-break:auto-phrase]",
              sharingHintEmphasized
                ? "bg-warning-soft font-bold text-warning"
                : "text-muted-foreground",
            )}
          >
            {sharingHint}
          </p>
        ) : null}
      </CardHeader>
      <CardContent
        hidden={!isWorkspace && !isSheet && !displayedExpanded}
        className="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
      >
        <section
          id={noteListId}
          ref={scrollContainerRef}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain",
            // 少しだけ見せる間は付箋 1 段ぶん。全部見せるときは欄の上端（案内の下）まで広げる。
            isSheet &&
              !displayedExpanded &&
              (compactPeek ? "max-h-[5.5rem]" : "max-h-[10.5rem]"),
            isWorkspace
              ? cn(
                  "px-3 [scrollbar-gutter:stable] md:px-5",
                  isWritingCollapsed ? "py-2" : "pt-5 pb-3",
                )
              : "px-2 py-3",
          )}
          aria-label={t("list")}
          data-testid="private-notes-scroll"
          onPointerDown={(event) => {
            if (
              workspaceCollapsible &&
              !workspaceExpanded &&
              !(event.target as HTMLElement).closest(
                "[data-testid='note-card'],[data-testid='private-note-placeholder'],button,input,textarea,[role='button']",
              )
            ) {
              // エリアを広げるだけの操作で、本文のフォーカスやIME変換を終わらせない。
              event.preventDefault();
            }
          }}
          onClick={(e) => {
            const target = e.target as HTMLElement;
            if (
              workspaceCollapsible &&
              !workspaceExpanded &&
              !target.closest(
                "[data-testid='note-card'],[data-testid='private-note-placeholder'],button,input,textarea,[role='button']",
              )
            ) {
              onWorkspaceExpandedChange?.(true);
              return;
            }
            if (!target.closest("[data-testid='note-card']")) {
              onSelect(null);
            }
          }}
          onKeyDown={(e) => {
            if (
              e.defaultPrevented ||
              e.nativeEvent.isComposing ||
              e.keyCode === 229
            )
              return;
            if (e.key === "Escape") {
              e.stopPropagation();
              onSelect(null);
            }
          }}
        >
          {isWorkspace && !workspaceCollapsible && exampleNotes.length > 0 ? (
            notes.length > 0 ? (
              // 書き始めた後は、例を1行の参照に縮めて自分の付箋に場所を譲る。
              <section
                aria-label={t("questionExamples")}
                className="mx-auto mb-4 flex max-w-[var(--private-notes-grid-width)] flex-wrap justify-center gap-2"
              >
                {exampleNotes.map((example, index) => (
                  <div
                    key={example}
                    data-testid={`example-note-${index + 1}`}
                    className="min-w-0 rounded-note px-2 py-1"
                    style={{
                      backgroundColor: NOTE_COLOR_STYLES.blue.backgroundColor,
                      color: NOTE_COLOR_STYLES.blue.foregroundColor,
                    }}
                  >
                    <p className="text-sm leading-5">{example}</p>
                  </div>
                ))}
              </section>
            ) : (
              <section
                aria-label={t("questionExamples")}
                className={cn("mb-6 grid", workspaceGrid)}
              >
                {exampleNotes.map((example, index) => (
                  <StickyNote
                    key={example}
                    noteId={`example-note-${index}`}
                    color="blue"
                    height={getNoteHeight(example, NOTE_DEFAULT_FONT_SIZE)}
                    testId={`example-note-${index + 1}`}
                  >
                    <div className="flex h-full flex-col p-2">
                      <p className="min-h-0 flex-1 whitespace-pre-wrap break-words text-base">
                        {example}
                      </p>
                    </div>
                  </StickyNote>
                ))}
              </section>
            )
          ) : null}
          {isWorkspace && workspaceAside && !isWritingCollapsed ? (
            <div className="mb-4 max-w-[var(--private-notes-grid-width)]">
              {workspaceAside}
            </div>
          ) : null}
          <div
            ref={listRef}
            className={cn(
              "relative grid items-start",
              isWorkspace
                ? cn(workspaceGrid, !workspaceCollapsible && "pb-8")
                : "grid-cols-1 justify-items-center gap-3",
            )}
            data-testid="private-notes-list"
          >
            {notes.map((note) =>
              dropPlaceholder?.noteId === note.id ? (
                <div
                  key={note.id}
                  data-testid="private-note-placeholder"
                  data-note-id={note.id}
                  aria-hidden="true"
                  className="animate-in shrink-0 rounded-lg border-2 border-primary/50 border-dashed bg-primary/5 fade-in duration-150"
                  style={{
                    width: NOTE_WIDTH,
                    height: getNoteHeight(note.content, note.fontSize),
                  }}
                />
              ) : (
                <ViewTransition
                  key={`${note.id}:${rollbackRevision}`}
                  name={`private-note-${note.id}`}
                  default="none"
                  share="private-note-morph"
                  update="private-note-morph"
                >
                  <NoteCard
                    note={note}
                    isOwnDrag={false}
                    isSelected={selectedNoteId === note.id}
                    disabled={disabled}
                    editingDisabled={editingDisabled}
                    canDeleteNote={canDeleteNote}
                    canEditNote={canEditNote}
                    canMoveNote={canMoveNote}
                    onSelect={onSelect}
                    onDragStart={onDragStart}
                    onContentChange={(id, content) => {
                      lastEditedNoteIdRef.current = id;
                      onContentChange(id, content);
                    }}
                    draftValue={draftValue?.(note.id)}
                    onDraftChange={(id, content) => {
                      lastEditedNoteIdRef.current = id;
                      onDraftChange?.(id, content);
                    }}
                    onDraftCompositionStart={onDraftCompositionStart}
                    onDraftCompositionEnd={onDraftCompositionEnd}
                    onDelete={(id) => {
                      pendingDeleteFocusRef.current = {
                        id,
                        index: notes.findIndex((note) => note.id === id),
                        surface: document.activeElement,
                      };
                      onDelete(id);
                    }}
                    // 付箋の x/y はホワイトボード上の座標なので、一覧内では常に原点に置く。
                    style={{ left: 0, top: 0 }}
                    vote={{
                      // 一覧では投票を出さないので、シールの名前も表示されない。
                      phase: 1,
                      displayMode: "hidden",
                      selectedKind: null,
                      voteRemaining: { subjective: 0, objective: 0 },
                      canVote: false,
                      pendingOperations: [],
                      onVote: () => {},
                      onVoteRemove: () => {},
                    }}
                    autoFocusEditor={autoFocusNoteId === note.id}
                    onAutoFocusEditorComplete={() => setAutoFocusNoteId(null)}
                    className={cn(
                      // 非表示の決定はんこが一覧の横スクロール範囲を広げないようにする。
                      "relative [&_[data-slot=sticky-note-stamp-layer]]:hidden",
                      newlyAddedNote?.id === note.id &&
                        newlyAddedNote.slideIn &&
                        "animate-in fade-in slide-in-from-bottom-2 duration-200",
                    )}
                  />
                </ViewTransition>
              ),
            )}
          </div>
        </section>
        {publishableNoteId === null &&
        isSheet &&
        selectedHint &&
        isListNoteSelected ? (
          <p
            role="status"
            className="shrink-0 border-t border-border px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-sm font-medium text-primary-strong"
          >
            {selectedHint}
          </p>
        ) : null}
        {publishableNoteId !== null ? (
          <div
            data-private-notes-publish=""
            className="shrink-0 border-t border-border px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <Button
              type="button"
              className="h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
              disabled={disabled}
              onClick={() => onPublishSelected?.(publishableNoteId)}
            >
              <Send aria-hidden="true" />
              {t("publish")}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

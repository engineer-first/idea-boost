"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { BoardImage } from "@/contracts/board-image";
import type { OutcomeItemKey } from "@/contracts/canvas-continuation";
import type { GraphContextItem } from "@/contracts/outcome-graph";
import type { Note } from "@/features/notes";
import {
  askAnchors,
  boardPickKind,
  type DecisionPickKey,
  decisionPickKey,
  NEXT_STEPS_PICK_KEY,
  OUTCOME_MAP_PICK_KEY,
  PRD_PICK_KEY,
} from "../logic/board-ask";
import type { CanvasPicks } from "../logic/use-canvas-selection";
import type { AskChip } from "../molecules/ask-chips";
import { BOARD_IMAGE_LABEL_SPACE } from "../molecules/board-image-layer";
import type { BoardAskOthers } from "./use-continuation-graph";

type Rect = { x: number; y: number; width: number; height: number };
/** 選べる札。PRD の札と、まとめマップ・次に試すこと、成果の台紙の決定カード。 */
export type BoardAskCardKey = "prd" | OutcomeItemKey | DecisionPickKey;
type CardKey = BoardAskCardKey;
/** 成果の台紙の決定カード（元の成果で決めた課題・問い・アイデア）。 */
export type BoardAskDecision = {
  phase: 1 | 2 | 3;
  /** 札の名前（課題・問い・アイデア）。 */
  label: string;
  content: string;
  rect: Rect;
};

export type BoardAskOptions = {
  /** 続きのキャンバスのフリーボードか。違えば何もしない。 */
  enabled: boolean;
  notes: readonly Note[];
  images: readonly BoardImage[];
  imageSelectedIds: ReadonlySet<string>;
  /** コードの画面の要約（AI に渡す）。 */
  imageTexts: Readonly<Record<string, string | null>>;
  replaceImages: (ids: string[]) => void;
  prdRect: Rect | null;
  outcomeRects: ReadonlyMap<OutcomeItemKey, Rect>;
  outcomeTexts: { map: string | null; nextSteps: string | null };
  /** 成果の台紙の決定カード。 */
  decisions?: readonly BoardAskDecision[];
  /**
   * 選んでいる札。札を描く hook がこの hook より前にあるときは、持ち主（container）が持って渡す。
   * 渡さなければこの hook が持つ。
   */
  cards?: ReadonlySet<BoardAskCardKey>;
  setCards?: (cards: ReadonlySet<BoardAskCardKey>) => void;
  /** AI のカードの選び。カードの hook の後で決まるので、使うときに読む。 */
  graph: () => {
    selected: readonly string[];
    replace: (ids: string[]) => void;
  };
};

export type BoardAsk = {
  /** AI のカードと一緒に選んでいる物。続きのキャンバスでなければ undefined。 */
  others: BoardAskOthers | undefined;
  /** 盤面の画面（view）に渡す、範囲選択と付箋の選びの口。 */
  boardPicks:
    | {
        picks: CanvasPicks;
        onNoteSelectionChange: (noteIds: readonly string[]) => void;
        noteRequest: { key: number; ids: readonly string[] };
      }
    | undefined;
  prd: {
    selected: boolean;
    onSelect: (add: boolean, keyboard: boolean) => void;
  };
  outcome: {
    selected: ReadonlySet<OutcomeItemKey>;
    onSelect: (item: OutcomeItemKey, add: boolean, keyboard: boolean) => void;
  };
  decision: {
    selected: ReadonlySet<number>;
    onSelect: (phase: 1 | 2 | 3, add: boolean, keyboard: boolean) => void;
  };
  /** カード・画面を押して選んだ。add でなければ、ほかの物の選びを外す。 */
  onGraphPick: (add: boolean) => void;
  onImagePick: (add: boolean) => void;
};

const NO_CARDS: ReadonlySet<CardKey> = new Set();
const NO_DECISIONS: readonly BoardAskDecision[] = [];
function cardPickKey(key: CardKey): string {
  if (key === "prd") return PRD_PICK_KEY;
  if (key === "map") return OUTCOME_MAP_PICK_KEY;
  if (key === "nextSteps") return NEXT_STEPS_PICK_KEY;
  return key;
}
const CARD_ORDER: readonly CardKey[] = [
  "prd",
  decisionPickKey(1),
  decisionPickKey(2),
  decisionPickKey(3),
  "map",
  "nextSteps",
];
function isOutcomeItemKey(key: CardKey): key is OutcomeItemKey {
  return key === "map" || key === "nextSteps";
}
// 付箋の札に出す、本文の初めの文字数。
const NOTE_CHIP_LENGTH = 16;

function cardKeyOf(pick: string): CardKey | null {
  const kind = boardPickKind(pick)?.kind;
  if (kind === "prd") return "prd";
  if (kind === "outcomeMap") return "map";
  if (kind === "nextSteps") return "nextSteps";
  if (kind === "decision") return pick as DecisionPickKey;
  return null;
}

/**
 * 続きのキャンバスで、付箋・貼った画面・PRD とまとめマップ・次に試すことの札を、AI のカードと一緒に選ぶ。
 * 付箋と画面の選びはそれぞれの持ち主が持ち、ここは札の選びと、頼むときの札・枠・中身をまとめる。
 * 書いた人の名前は札にも中身にも入れない。
 */
export function useBoardAsk(options: BoardAskOptions): BoardAsk {
  const t = useTranslations("app");
  const latest = useRef(options);
  latest.current = options;
  const [noteIds, setNoteIds] = useState<readonly string[]>([]);
  const [ownCards, setOwnCards] = useState<ReadonlySet<CardKey>>(NO_CARDS);
  const cards = options.cards ?? ownCards;
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const setCards = useCallback((next: ReadonlySet<CardKey>) => {
    cardsRef.current = next;
    (latest.current.setCards ?? setOwnCards)(next);
  }, []);
  const noteIdsRef = useRef(noteIds);
  noteIdsRef.current = noteIds;
  const [noteRequest, setNoteRequest] = useState<{
    key: number;
    ids: readonly string[];
  }>({ key: 0, ids: [] });
  const [focusKey, setFocusKey] = useState(0);
  const { enabled, notes, images, imageSelectedIds, prdRect, outcomeRects } =
    options;

  const requestNotes = useCallback((ids: readonly string[]) => {
    setNoteRequest((current) => ({ key: current.key + 1, ids }));
  }, []);
  // 付箋・画面・カードの選びを外す（札だけを選んだとき）。
  const clearPeers = useCallback(
    (keep: "graph" | "image" | "card") => {
      if (noteIdsRef.current.length > 0) requestNotes([]);
      if (keep !== "image" && latest.current.imageSelectedIds.size > 0)
        latest.current.replaceImages([]);
      if (keep !== "graph" && latest.current.graph().selected.length > 0)
        latest.current.graph().replace([]);
      if (keep !== "card") setCards(NO_CARDS);
    },
    [requestNotes, setCards],
  );

  const selectCard = useCallback(
    (key: CardKey, add: boolean, keyboard: boolean) => {
      const current = cardsRef.current;
      if (add) {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        setCards(next);
        return;
      }
      // キーボードで、選んでいる札をもう一度押したときは、選びを変えずに頼む欄へ移る。
      if (!(keyboard && current.has(key))) {
        clearPeers("card");
        setCards(new Set([key]));
      }
      if (keyboard) setFocusKey((value) => value + 1);
    },
    [clearPeers, setCards],
  );

  // 盤面のほかの所を押したら、札の選びを外す。Shift・⌘ を押したままなら一緒に選ぶので外さない。
  const hasCards = cards.size > 0;
  useEffect(() => {
    if (!hasCards) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (
        target instanceof Element &&
        target.closest(
          `[data-board-ask], [data-board-pick="${PRD_PICK_KEY}"], [data-board-pick="${OUTCOME_MAP_PICK_KEY}"], [data-board-pick="${NEXT_STEPS_PICK_KEY}"], [data-board-pick^="decision:"]`,
        )
      )
        return;
      setCards(NO_CARDS);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [hasCards, setCards]);

  const picks = useMemo<CanvasPicks>(
    () => ({
      get: () => [
        ...latest.current.graph().selected.map((id) => `graph:${id}`),
        ...[...latest.current.imageSelectedIds].map((id) => `image:${id}`),
        ...CARD_ORDER.filter((key) => cardsRef.current.has(key)).map(
          cardPickKey,
        ),
      ],
      set: (keys) => {
        const graphIds: string[] = [];
        const imageIds: string[] = [];
        const nextCards = new Set<CardKey>();
        for (const key of keys) {
          const parsed = boardPickKind(key);
          if (parsed?.kind === "graph") graphIds.push(parsed.id);
          else if (parsed?.kind === "image") imageIds.push(parsed.id);
          else {
            const card = cardKeyOf(key);
            if (card) nextCards.add(card);
          }
        }
        latest.current.graph().replace(graphIds);
        latest.current.replaceImages(imageIds);
        setCards(nextCards);
      },
    }),
    [setCards],
  );

  const sharedNotes = useMemo(
    () => notes.filter((note) => note.visibility === "shared"),
    [notes],
  );
  const onNoteSelectionChange = useCallback(
    (ids: readonly string[]) => setNoteIds(ids),
    [],
  );

  const pickedNotes = useMemo(() => {
    const byId = new Map(sharedNotes.map((note) => [note.id, note]));
    return noteIds.flatMap((id) => {
      const note = byId.get(id);
      return note ? [note] : [];
    });
  }, [sharedNotes, noteIds]);
  const pickedImages = useMemo(
    () => images.filter((image) => imageSelectedIds.has(image.id)),
    [images, imageSelectedIds],
  );
  const decisions = options.decisions ?? NO_DECISIONS;
  const decisionOf = useCallback(
    (key: CardKey) =>
      decisions.find((item) => decisionPickKey(item.phase) === key) ?? null,
    [decisions],
  );
  const pickedCards = useMemo(
    () =>
      CARD_ORDER.filter(
        (key) =>
          cards.has(key) &&
          (key === "prd"
            ? prdRect !== null
            : isOutcomeItemKey(key)
              ? outcomeRects.has(key)
              : decisionOf(key) !== null),
      ),
    [cards, prdRect, outcomeRects, decisionOf],
  );
  const outcomeSelected = useMemo(
    () => new Set([...cards].filter(isOutcomeItemKey)),
    [cards],
  );
  const decisionSelected = useMemo(
    () =>
      new Set(
        decisions
          .filter((item) => cards.has(decisionPickKey(item.phase)))
          .map((item) => item.phase),
      ),
    [cards, decisions],
  );

  const remove = useCallback(
    (key: string) => {
      const parsed = boardPickKind(key);
      if (parsed?.kind === "note")
        requestNotes(noteIdsRef.current.filter((id) => id !== parsed.id));
      else if (parsed?.kind === "image")
        latest.current.replaceImages(
          [...latest.current.imageSelectedIds].filter((id) => id !== parsed.id),
        );
      else if (parsed?.kind === "graph")
        latest.current
          .graph()
          .replace(
            latest.current.graph().selected.filter((id) => id !== parsed.id),
          );
      else {
        const card = cardKeyOf(key);
        if (!card) return;
        const next = new Set(cardsRef.current);
        next.delete(card);
        setCards(next);
      }
    },
    [requestNotes, setCards],
  );
  const clear = useCallback(() => {
    if (noteIdsRef.current.length > 0) requestNotes([]);
    if (latest.current.imageSelectedIds.size > 0)
      latest.current.replaceImages([]);
    setCards(NO_CARDS);
  }, [requestNotes, setCards]);

  const others = useMemo<BoardAskOthers | undefined>(() => {
    if (!enabled) return undefined;
    const cardLabel = (key: CardKey) =>
      key === "prd"
        ? t("prdCard.title")
        : key === "map"
          ? t("outcomeMap.title")
          : key === "nextSteps"
            ? t("roomOutcome.nextSteps")
            : (decisionOf(key)?.label ?? "");
    const imageLabel = (image: BoardImage) =>
      t("boardImages.label", { n: image.seq });
    const chips: AskChip[] = [
      ...pickedNotes.map((note) => {
        const text = note.content.trim().replace(/\s+/g, " ");
        return {
          key: `note:${note.id}`,
          label:
            text === ""
              ? t("boardAsk.note")
              : text.length > NOTE_CHIP_LENGTH
                ? `${text.slice(0, NOTE_CHIP_LENGTH)}…`
                : text,
        };
      }),
      ...pickedImages.map((image) => ({
        key: `image:${image.id}`,
        label: imageLabel(image),
      })),
      ...pickedCards.map((key) => ({
        key: cardPickKey(key),
        label: cardLabel(key),
      })),
    ];
    const noteBox = (note: Note) => ({
      x: note.x,
      y: note.y,
      width: NOTE_WIDTH,
      height: getNoteHeight(note.content, note.fontSize),
    });
    const imageBox = (image: BoardImage) => ({
      x: image.x,
      y: image.y - BOARD_IMAGE_LABEL_SPACE,
      width: image.width,
      height: image.height + BOARD_IMAGE_LABEL_SPACE,
    });
    const cardBox = (key: CardKey) =>
      key === "prd"
        ? prdRect
        : isOutcomeItemKey(key)
          ? (outcomeRects.get(key) ?? null)
          : (decisionOf(key)?.rect ?? null);
    const boxes = [
      ...pickedNotes.map(noteBox),
      ...pickedImages.map(imageBox),
      ...pickedCards.flatMap((key) => {
        const box = cardBox(key);
        return box ? [box] : [];
      }),
    ];
    return {
      chips,
      boxes,
      anchors: askAnchors(chips.map((chip) => chip.key)),
      anchorBox: (key) => {
        const parsed = boardPickKind(key);
        if (!parsed) return null;
        if (parsed.kind === "note") {
          const note = sharedNotes.find((item) => item.id === parsed.id);
          return note ? noteBox(note) : null;
        }
        if (parsed.kind === "image") {
          const image = images.find((item) => item.id === parsed.id);
          return image ? imageBox(image) : null;
        }
        const card = cardKeyOf(key);
        return card ? cardBox(card) : null;
      },
      context: (): GraphContextItem[] => {
        const { imageTexts, outcomeTexts } = latest.current;
        return [
          ...pickedNotes.map((note) => ({
            kind: "note" as const,
            text: note.content,
          })),
          ...pickedImages.map((image) => ({
            kind: "image" as const,
            text: [imageLabel(image), imageTexts[image.id] ?? ""]
              .filter((line) => line !== "")
              .join("\n"),
          })),
          ...pickedCards.map((key): GraphContextItem => {
            // PRD はサーバーが今の下書きを入れる。
            if (key === "prd") return { kind: "prd", text: "" };
            if (key === "map")
              return { kind: "outcomeMap", text: outcomeTexts.map ?? "" };
            if (key === "nextSteps")
              return { kind: "nextSteps", text: outcomeTexts.nextSteps ?? "" };
            // 決定カードは、何を決めたかが分かるよう札の名前を添えて付箋と同じく渡す。
            const decision = decisionOf(key);
            return {
              kind: "note",
              text: decision ? `${decision.label}：${decision.content}` : "",
            };
          }),
        ];
      },
      obstacles: [
        ...sharedNotes.map(noteBox),
        ...images,
        ...(prdRect ? [prdRect] : []),
        ...outcomeRects.values(),
        ...decisions.map((item) => item.rect),
      ],
      remove,
      clear,
      focusKey,
    };
  }, [
    enabled,
    t,
    pickedNotes,
    pickedImages,
    pickedCards,
    sharedNotes,
    images,
    prdRect,
    outcomeRects,
    decisions,
    decisionOf,
    remove,
    clear,
    focusKey,
  ]);

  const onGraphPick = useCallback(
    (add: boolean) => {
      if (!add) clearPeers("graph");
    },
    [clearPeers],
  );
  const onImagePick = useCallback(
    (add: boolean) => {
      if (!add) clearPeers("image");
    },
    [clearPeers],
  );

  return {
    others,
    boardPicks: enabled
      ? { picks, onNoteSelectionChange, noteRequest }
      : undefined,
    prd: {
      selected: cards.has("prd"),
      onSelect: (add, keyboard) => selectCard("prd", add, keyboard),
    },
    outcome: {
      selected: outcomeSelected,
      onSelect: selectCard,
    },
    decision: {
      selected: decisionSelected,
      onSelect: (phase, add, keyboard) =>
        selectCard(decisionPickKey(phase), add, keyboard),
    },
    onGraphPick,
    onImagePick,
  };
}

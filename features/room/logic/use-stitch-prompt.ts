"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppLocale } from "@/contracts/app-locale";
import type { ContinuationCard } from "@/contracts/canvas-continuation";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  STITCH_PROMPT_DRAFT_MAX,
  type StitchPromptExamples,
} from "@/contracts/stitch-prompt";
import {
  buildStitchPrompt,
  fillStitchPromptBlank,
  openStitchPromptBlanks,
  STITCH_URL,
  type StitchPromptBlank,
} from "./stitch-prompt";

// 打っている間は送らず、手が止まってから自分だけの下書きとして残す。
const SAVE_DELAY_MS = 800;

type Options = {
  cards: readonly ContinuationCard[];
  locale: AppLocale;
  connected: boolean;
  send: (message: ClientMessage) => boolean;
  /** 板の画面の枚数。Stitch から戻って貼ったら「貼る場所」を閉じる。 */
  imageCount: number;
};

export type StitchPromptControls = {
  /** 続きのルームのフリーボードで、サーバーが雛形を扱えるとき。 */
  available: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  text: string;
  openBlanks: StitchPromptBlank[];
  setText: (text: string) => void;
  /** null は AI を使えない環境。例の欄を出さない。 */
  examples: StitchPromptExamples | null;
  requesting: boolean;
  requestExamples: () => void;
  fillBlank: (blank: StitchPromptBlank) => void;
  copyAndOpen: () => void;
  copyFailed: boolean;
  /** 新しいタブを開けなかった。欄の中の Stitch への道を使ってもらう。 */
  openBlocked: boolean;
  pasteGuide: boolean;
  dismissPasteGuide: () => void;
};

/** 続きのキャンバスの「依頼文の雛形」（ADR 0047）。下書きは本人にだけ残り、例は部屋で 1 回だけ作る。 */
export function useStitchPrompt({
  cards,
  locale,
  connected,
  send,
  imageCount,
}: Options): StitchPromptControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const template = useMemo(
    () => buildStitchPrompt(cards, locale),
    [cards, locale],
  );
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  // null は雛形のまま。雛形は決めた内容から毎回組み立てるので、書き換えた文だけを持つ。
  const [edited, setEdited] = useState<string | null>(null);
  const [examples, setExamples] = useState<StitchPromptExamples | null>(null);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const requestingRef = useRef<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [openBlocked, setOpenBlocked] = useState(false);
  // Stitch を開いた時の画面の枚数。それより増えたら貼れたとみなす。
  const [guideFrom, setGuideFrom] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // まだ届けていない書き換え。入り直しのスナップショットで消さず、つながったら送り直す。
  const unsaved = useRef<string | null>(null);
  const sendRef = useRef(send);
  sendRef.current = send;

  const text = edited ?? template;

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const body = unsaved.current;
    if (body === null) return;
    if (sendRef.current({ type: "stitch-prompt:draft", body }))
      unsaved.current = null;
  }, []);

  useEffect(() => flush, [flush]);
  useEffect(() => {
    if (!connected && requestingId) {
      requestingRef.current = null;
      setRequestingId(null);
    }
  }, [connected, requestingId]);

  const save = useCallback(
    (next: string | null, immediately: boolean) => {
      setEdited(next);
      unsaved.current = next ?? "";
      if (timer.current) clearTimeout(timer.current);
      if (immediately) flush();
      else timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [flush],
  );

  const setText = useCallback(
    (value: string) => {
      const next = value.slice(0, STITCH_PROMPT_DRAFT_MAX);
      save(next === template ? null : next, false);
    },
    [save, template],
  );

  const pasteGuide = guideFrom !== null && imageCount <= guideFrom;

  return {
    available,
    open: available && open,
    setOpen: (next) => {
      if (!next) flush();
      setOpen(next);
    },
    text,
    openBlanks: openStitchPromptBlanks(text, locale),
    setText,
    examples,
    requesting: requestingId !== null,
    requestExamples() {
      if (
        !connected ||
        requestingRef.current !== null ||
        examples?.status !== "idle"
      )
        return;
      const operationId = crypto.randomUUID();
      if (!send({ type: "stitch-prompt:examples", operationId })) return;
      requestingRef.current = operationId;
      setRequestingId(operationId);
    },
    fillBlank(blank) {
      if (examples?.status !== "ready") return;
      setText(fillStitchPromptBlank(text, blank, examples[blank], locale));
    },
    copyAndOpen() {
      flush();
      setCopyFailed(false);
      setOpenBlocked(false);
      // コピーが済んでから開く。先に開くとこのタブから焦点が外れ、コピーが断られる。
      void navigator.clipboard.writeText(text).then(
        () => {
          const tab = window.open(STITCH_URL, "_blank");
          if (tab) tab.opener = null;
          else setOpenBlocked(true);
          setGuideFrom(imageCount);
        },
        () => setCopyFailed(true),
      );
    },
    copyFailed,
    openBlocked,
    pasteGuide,
    dismissPasteGuide: () => setGuideFrom(null),
    applyMessage(message) {
      if (message.type === "snapshot") {
        const state = message.stitchPrompt;
        setAvailable(state !== undefined);
        setExamples(state?.examples ?? null);
        if (unsaved.current === null) setEdited(state?.draft ?? null);
        else flush();
        return false;
      }
      if (message.type === "stitch-prompt:examples-updated") {
        setExamples(message.examples);
        if (
          message.operationId === requestingRef.current &&
          message.examples.status !== "pending"
        ) {
          requestingRef.current = null;
          setRequestingId(null);
        }
        return true;
      }
      if (
        message.type === "error" &&
        requestingRef.current !== null &&
        message.operationId === requestingRef.current
      ) {
        requestingRef.current = null;
        setRequestingId(null);
        return true;
      }
      return false;
    },
  };
}

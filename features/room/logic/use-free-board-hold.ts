"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// フリーボードで書いた付箋を手元（書く欄のすぐ上）に置いておく時間。
export const FREE_BOARD_HOLD_MS = 3000;

// 画面全体へ知らせる、手元に置く機能の状態。
export type FreeBoardHoldState = {
  // 書いた付箋を手元に置くか。
  enabled: boolean;
  // 最後に手元からアプリの場所へ入った付箋。
  releasedNoteId: string | null;
};

export type FreeBoardHold = {
  // 手元に置いている付箋。無ければ null。
  heldNoteId: string | null;
  // 掴んでいる間は時間を止める。
  paused: boolean;
  // 手元に置いている付箋が板へ入るたびに増える。アプリが置いたときだけ。
  released: { noteId: string; count: number } | null;
  // 掴んだ。時間を止める。
  pause: () => void;
  // 板に置かずに離した。残りの時間からまた数える。
  resume: () => void;
  // 人が板に置いた。アプリは置かない。
  place: () => void;
  // 待たずにアプリに置かせる（続けて書いた・ペンに持ち替えた）。
  release: () => void;
};

// 書いた付箋をいったん手元に置き、触らなければ約 3 秒でアプリの置いた場所へ入れる。
// 付箋はサーバーに書いた時点で保存され、置き場所もアプリが決めてある。手元に置くのは
// 書いた本人の画面だけで、人が置けばその場所へ動かす（自動の場所が人の場所を上書きしない）。
// 続けて書いたら、前の付箋は待たずに板へ入れ、手元には 1 枚だけを置く。
export function useFreeBoardHold({
  createdNoteId,
  enabled,
  durationMs = FREE_BOARD_HOLD_MS,
}: {
  // 自分が書いて作れた付箋。新しい id が来たら手元に置く。
  createdNoteId: string | null;
  enabled: boolean;
  durationMs?: number;
}): FreeBoardHold {
  const [heldNoteId, setHeldNoteId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [released, setReleased] = useState<FreeBoardHold["released"]>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remaining = useRef(durationMs);
  const startedAt = useRef(0);
  const heldRef = useRef<string | null>(null);
  const seen = useRef<string | null>(createdNoteId);

  const stopTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const finish = useCallback(
    (auto: boolean) => {
      stopTimer();
      const noteId = heldRef.current;
      heldRef.current = null;
      setHeldNoteId(null);
      setPaused(false);
      if (auto && noteId)
        setReleased((current) => ({
          noteId,
          count: (current?.count ?? 0) + 1,
        }));
    },
    [stopTimer],
  );

  const startTimer = useCallback(
    (ms: number) => {
      stopTimer();
      remaining.current = ms;
      startedAt.current = Date.now();
      timer.current = setTimeout(() => finish(true), ms);
    },
    [finish, stopTimer],
  );

  useEffect(() => {
    if (createdNoteId === null || createdNoteId === seen.current) return;
    seen.current = createdNoteId;
    if (heldRef.current !== null) finish(true);
    if (!enabled) return;
    heldRef.current = createdNoteId;
    setHeldNoteId(createdNoteId);
    setPaused(false);
    startTimer(durationMs);
  }, [createdNoteId, enabled, durationMs, finish, startTimer]);

  // 切られたら、手元の付箋は待たずに板へ入れる。
  useEffect(() => {
    if (!enabled && heldRef.current !== null) finish(true);
  }, [enabled, finish]);

  useEffect(() => stopTimer, [stopTimer]);

  const pause = useCallback(() => {
    if (heldRef.current === null || timer.current === null) return;
    stopTimer();
    remaining.current = Math.max(
      0,
      remaining.current - (Date.now() - startedAt.current),
    );
    setPaused(true);
  }, [stopTimer]);

  const resume = useCallback(() => {
    if (heldRef.current === null || timer.current !== null) return;
    setPaused(false);
    startTimer(remaining.current);
  }, [startTimer]);

  const place = useCallback(() => finish(false), [finish]);
  const release = useCallback(() => finish(true), [finish]);

  return { heldNoteId, paused, released, pause, resume, place, release };
}

"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  canSendSharingReaction,
  SHARING_REACTION_INTERVAL_MS,
  SHARING_REACTION_MAX_COUNT,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { pickBand } from "@/lib/analytics/count-band";
import type { RoomScreenConnectionStatus } from "./connection-status";
import {
  addSharingReaction,
  SHARING_REACTION_LAYOUTS,
  type SharingReactionItem,
} from "./sharing-reaction-crowd";
import { usePhoneBoard } from "./use-wide-board";

export type SharingReactionControls = {
  disabled: boolean;
  onSendReaction: (kind: SharingReactionKind) => void;
};

export type UseSharingReactionsResult = {
  reactions: SharingReactionItem[];
  canSendReaction: boolean;
  sendReaction: (kind: SharingReactionKind) => void;
  applyMessage: (message: ServerMessage, receivedAt?: number) => void;
};

export function useSharingReactions({
  phase,
  phaseRevision,
  connectionStatus,
  blocked = false,
  send,
}: {
  phase: RoomPhase;
  phaseRevision: number;
  connectionStatus: RoomScreenConnectionStatus;
  blocked?: boolean;
  send: (message: ClientMessage) => boolean | undefined;
}): UseSharingReactionsResult {
  const [reactions, setReactions] = useState<SharingReactionItem[]>([]);
  const layout = SHARING_REACTION_LAYOUTS[usePhoneBoard() ? "phone" : "wide"];
  // 間隔の中で押した分。種類ごとに数をまとめ、押した順に1通ずつ送る。
  const pendingRef = useRef(new Map<SharingReactionKind, number>());
  const lastSentAtRef = useRef<number | null>(null);
  // 計測：このステップ（工程の番号）でこの端末が押した数。連打で大量に送らないよう、帯が変わったときだけ数える。
  const pressesRef = useRef({ revision: -1, count: 0 });
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contextRef = useRef({
    phase,
    phaseRevision,
    connectionStatus,
    blocked,
  });
  const phaseKey =
    phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind;

  const dropPending = useCallback((): void => {
    pendingRef.current.clear();
    if (flushTimerRef.current !== null) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = null;
  }, []);

  const flush = useCallback((): void => {
    if (flushTimerRef.current !== null) return;
    const next = pendingRef.current.entries().next().value;
    if (next === undefined) return;
    const now = Date.now();
    const wait =
      lastSentAtRef.current === null
        ? 0
        : lastSentAtRef.current + SHARING_REACTION_INTERVAL_MS - now;
    if (wait <= 0) {
      const [kind, count] = next;
      pendingRef.current.delete(kind);
      if (
        send({
          type: "reaction:send",
          kind,
          ...(count > 1 ? { count } : {}),
          phaseRevision: contextRef.current.phaseRevision,
        }) === false
      )
        return;
      lastSentAtRef.current = now;
    }
    if (pendingRef.current.size > 0)
      flushTimerRef.current = setTimeout(
        () => {
          flushTimerRef.current = null;
          flush();
        },
        wait > 0 ? wait : SHARING_REACTION_INTERVAL_MS,
      );
  }, [send]);

  useLayoutEffect(() => {
    const previous = contextRef.current;
    const previousKey =
      previous.phase.kind === "step"
        ? `${previous.phase.phase}-${previous.phase.step}`
        : previous.phase.kind;
    contextRef.current = { phase, phaseRevision, connectionStatus, blocked };
    if (
      previousKey !== phaseKey ||
      previous.phaseRevision !== phaseRevision ||
      connectionStatus !== "open" ||
      blocked
    ) {
      dropPending();
      setReactions((current) => (current.length === 0 ? current : []));
    }
  }, [phase, phaseKey, phaseRevision, connectionStatus, blocked, dropPending]);

  useEffect(() => {
    if (reactions.length === 0) return;
    const nextExpiry = Math.min(
      ...reactions.map((reaction) => reaction.expiresAt),
    );
    const timer = setTimeout(
      () => {
        setReactions((current) =>
          current.filter((reaction) => reaction.expiresAt > Date.now()),
        );
      },
      Math.max(0, nextExpiry - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [reactions]);

  useEffect(() => dropPending, [dropPending]);

  const sendReaction = useCallback(
    (kind: SharingReactionKind): void => {
      const current = contextRef.current;
      if (
        current.connectionStatus !== "open" ||
        current.blocked ||
        !canSendSharingReaction(current.phase)
      )
        return;
      countReactionPress(pressesRef.current, current, kind);
      pendingRef.current.set(
        kind,
        Math.min(
          SHARING_REACTION_MAX_COUNT,
          (pendingRef.current.get(kind) ?? 0) + 1,
        ),
      );
      flush();
    },
    [flush],
  );

  const applyMessage = useCallback(
    (message: ServerMessage, receivedAt = Date.now()): void => {
      if (message.type === "snapshot" || message.type === "phase:updated") {
        dropPending();
        contextRef.current = {
          ...contextRef.current,
          phase: message.phase,
          phaseRevision: message.phaseRevision ?? 0,
        };
        setReactions((current) => (current.length === 0 ? current : []));
        return;
      }
      const context = contextRef.current;
      if (
        message.type !== "reaction:received" ||
        context.connectionStatus !== "open" ||
        context.blocked ||
        !canSendSharingReaction(context.phase) ||
        message.phaseRevision !== context.phaseRevision
      )
        return;
      setReactions((current) =>
        addSharingReaction(current, message, receivedAt, layout),
      );
    },
    [dropPending, layout],
  );

  return {
    reactions,
    canSendReaction:
      connectionStatus === "open" && !blocked && canSendSharingReaction(phase),
    sendReaction,
    applyMessage,
  };
}

/**
 * 押した数を数える。ステップ（工程の番号）ごと・端末ごとに、最初の 1 回と、押した数の帯が変わったとき
 * （2 回目・5 回目）だけ送る。誰が押したか・誰の発表に向けたかは送らない（リアクションは匿名）。
 */
function countReactionPress(
  presses: { revision: number; count: number },
  current: { phase: RoomPhase; phaseRevision: number },
  kind: SharingReactionKind,
): void {
  if (presses.revision !== current.phaseRevision) {
    presses.revision = current.phaseRevision;
    presses.count = 0;
  }
  const before = pickBand(presses.count);
  presses.count += 1;
  const band = pickBand(presses.count);
  if (band === before) return;
  void captureAnalyticsEvent("sharing_reaction_sent", {
    kind,
    presses: band,
    phase: current.phase.kind === "step" ? String(current.phase.phase) : "0",
  });
}

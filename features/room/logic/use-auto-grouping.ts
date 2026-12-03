"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AutoGroupingStatus,
  canOfferAutoGrouping,
} from "@/contracts/auto-grouping";
import { isPhaseStep, type RoomPhase } from "@/contracts/phase";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";

export type AutoGroupingFailure = { operationId: string; message: string };

// 整理のステップ（1-3）の「AI でグループ分け」。計算と当てはめは RoomDO が行い、
// 画面は準備の要求・押したことの送信・状態の表示だけを持つ。
export function useAutoGrouping({
  send,
  connected,
  phase,
  phaseRevision,
  notes,
  enabled = true,
  createId = () => crypto.randomUUID(),
}: {
  send: (message: ClientMessage) => boolean | undefined | unknown;
  connected: boolean;
  phase: RoomPhase;
  phaseRevision: number | undefined;
  notes: ProtocolNote[];
  // AI_FEATURES=disabled の環境では出さず、準備（本文を AI に送るきっかけ）も頼まない。
  enabled?: boolean;
  createId?: () => string;
}) {
  const isGroupingStep = isPhaseStep(phase, 1, 3);
  const visible = enabled && isGroupingStep && canOfferAutoGrouping(notes);
  const [status, setStatus] = useState<AutoGroupingStatus>("idle");
  const [reason, setReason] = useState<"disabled" | "limit" | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<AutoGroupingFailure | null>(null);
  // 自分の当てはめが通るたびに進める。画面はこれを合図に、押した人の視点だけ全体を表示する。
  const [appliedCount, setAppliedCount] = useState(0);
  const pendingRef = useRef<string | null>(null);
  pendingRef.current = pending;
  const preparedKey = useRef<string | null>(null);

  // 1-3 に来たとき・つなぎ直したときに1回だけ準備を頼む。計算の重複はサーバーが防ぐ。
  const prepareKey = visible && connected ? `${phaseRevision ?? ""}` : null;
  useEffect(() => {
    if (prepareKey === null) {
      if (!connected) preparedKey.current = null;
      return;
    }
    if (preparedKey.current === prepareKey) return;
    preparedKey.current = prepareKey;
    send({ type: "group:auto:prepare" });
  }, [prepareKey, connected, send]);

  useEffect(() => {
    if (!isGroupingStep) {
      setPending(null);
      setFailure(null);
    }
  }, [isGroupingStep]);

  const apply = useCallback(() => {
    if (pendingRef.current || !connected || phaseRevision === undefined) return;
    const operationId = createId();
    pendingRef.current = operationId;
    setPending(operationId);
    setFailure(null);
    const sent = send({
      type: "group:auto:apply",
      operationId,
      expectedPhaseRevision: phaseRevision,
    });
    if (sent === false) {
      pendingRef.current = null;
      setPending(null);
    }
  }, [connected, createId, phaseRevision, send]);

  const applyMessage = useCallback((message: ServerMessage): void => {
    if (message.type === "group:auto:state") {
      setStatus(message.status);
      setReason(message.reason ?? null);
      return;
    }
    if (message.type === "snapshot") {
      pendingRef.current = null;
      setPending(null);
      return;
    }
    if (
      message.type === "error" &&
      message.operationId !== undefined &&
      message.operationId === pendingRef.current
    ) {
      pendingRef.current = null;
      setPending(null);
      setFailure({
        operationId: message.operationId,
        message: message.message,
      });
      return;
    }
    if (
      message.type === "note:move:result" &&
      message.operationId === pendingRef.current &&
      message.status !== "active"
    ) {
      pendingRef.current = null;
      setPending(null);
      if (message.status === "accepted") setAppliedCount((count) => count + 1);
      else
        setFailure({
          operationId: message.operationId,
          message:
            message.reason ??
            "AI でグループに分けられませんでした。手で動かしてください。",
        });
    }
  }, []);

  return {
    visible,
    status,
    reason,
    pending: pending !== null,
    failure,
    appliedCount,
    disabled: !connected || status === "unavailable",
    apply,
    applyMessage,
  };
}

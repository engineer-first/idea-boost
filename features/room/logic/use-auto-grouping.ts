"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AutoGroup,
  type AutoGroupingRejectReason,
  type AutoGroupingStatus,
  canOfferAutoGrouping,
} from "@/contracts/auto-grouping";
import { isPhaseStep, type RoomPhase } from "@/contracts/phase";
import type {
  ClientMessage,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";
import {
  captureAiFinished,
  captureAiRequested,
} from "@/lib/analytics/ai-events";

export type AutoGroupingFailure = { operationId: string; message: string };
export type AutoGroupProposal = {
  groups: { name: string; notes: { id: string; content: string }[] }[];
};

// 整理のステップ（1-3）の「AI でグループ分け」。計算と当てはめは RoomDO が行い、
// 画面は準備の要求・案を見る要求・「これにする」の送信・状態の表示だけを持つ。
// 押すとまず案をカードで見せ、「これにする」で初めて付箋が動く。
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
  const [open, setOpen] = useState(false);
  const [previewPending, setPreviewPending] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  previewRef.current = previewPending;
  const [proposalGroups, setProposalGroups] = useState<AutoGroup[] | null>(
    null,
  );
  const [proposalError, setProposalError] =
    useState<AutoGroupingRejectReason | null>(null);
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
    if (!visible) setOpen(false);
  }, [visible]);

  useEffect(() => {
    if (!isGroupingStep) {
      setPending(null);
      setFailure(null);
      setOpen(false);
      setPreviewPending(null);
      setProposalGroups(null);
      setProposalError(null);
    }
  }, [isGroupingStep]);

  // カードには、届いた案のうち今この画面にある付箋だけを文と一緒に出す。
  const proposal = useMemo((): AutoGroupProposal | null => {
    if (!proposalGroups) return null;
    const byId = new Map(notes.map((note) => [note.id, note]));
    return {
      groups: proposalGroups.flatMap((group) => {
        const found = group.noteIds.flatMap((id) => {
          const note = byId.get(id);
          return note ? [{ id: note.id, content: note.content }] : [];
        });
        // 当てはめでは 2 枚以上のまとまりだけを作るので、カードにもそれだけを出す。
        return found.length >= 2 ? [{ name: group.name, notes: found }] : [];
      }),
    };
  }, [notes, proposalGroups]);

  // 開くたびに案を頼む。計算済みなら RoomDO は AI を呼ばずに同じ案を返す。
  const preview = useCallback(() => {
    setOpen(true);
    if (previewRef.current || !connected || phaseRevision === undefined) return;
    const operationId = createId();
    previewRef.current = operationId;
    setPreviewPending(operationId);
    setProposalError(null);
    captureAiRequested("grouping-preview");
    const sent = send({
      type: "group:auto:preview",
      operationId,
      expectedPhaseRevision: phaseRevision,
    });
    if (sent === false) {
      previewRef.current = null;
      setPreviewPending(null);
      captureAiFinished("grouping-preview", "failed", "not-sent");
    }
  }, [connected, createId, phaseRevision, send]);

  const close = useCallback(() => setOpen(false), []);

  const apply = useCallback(() => {
    if (pendingRef.current || !connected || phaseRevision === undefined) return;
    const operationId = createId();
    pendingRef.current = operationId;
    setPending(operationId);
    setFailure(null);
    captureAiRequested("grouping-apply");
    const sent = send({
      type: "group:auto:apply",
      operationId,
      expectedPhaseRevision: phaseRevision,
    });
    if (sent === false) {
      pendingRef.current = null;
      setPending(null);
      captureAiFinished("grouping-apply", "failed", "not-sent");
    }
  }, [connected, createId, phaseRevision, send]);

  const applyMessage = useCallback((message: ServerMessage): void => {
    if (message.type === "group:auto:state") {
      setStatus(message.status);
      setReason(message.reason ?? null);
      return;
    }
    if (message.type === "group:auto:proposal") {
      if (message.operationId !== previewRef.current) return;
      previewRef.current = null;
      setPreviewPending(null);
      if (message.reason !== undefined) {
        setProposalGroups(null);
        setProposalError(message.reason);
        captureAiFinished("grouping-preview", "failed", message.reason);
      } else {
        setProposalGroups(message.groups);
        setProposalError(null);
        captureAiFinished("grouping-preview", "success");
      }
      return;
    }
    if (message.type === "snapshot") {
      // 返事を待つ間につなぎ直したら、結果は届かないので失敗として数える。
      if (previewRef.current)
        captureAiFinished("grouping-preview", "failed", "disconnected");
      if (pendingRef.current)
        captureAiFinished("grouping-apply", "failed", "disconnected");
      pendingRef.current = null;
      setPending(null);
      previewRef.current = null;
      setPreviewPending(null);
      // 頼み直していない案のカードを開いたままにしない。
      setOpen(false);
      return;
    }
    if (
      message.type === "error" &&
      message.operationId !== undefined &&
      message.operationId === previewRef.current
    ) {
      previewRef.current = null;
      setPreviewPending(null);
      setProposalGroups(null);
      setProposalError("not-now");
      captureAiFinished("grouping-preview", "failed", "not-now");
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
      captureAiFinished("grouping-apply", "failed");
      return;
    }
    if (
      message.type === "note:move:result" &&
      message.operationId === pendingRef.current &&
      message.status !== "active"
    ) {
      pendingRef.current = null;
      setPending(null);
      captureAiFinished(
        "grouping-apply",
        message.status === "accepted" ? "success" : "failed",
      );
      if (message.status === "accepted") {
        setAppliedCount((count) => count + 1);
        setOpen(false);
      } else {
        // 断られた案（付箋が変わった等）は押せるまま残さない。開き直すと案を頼み直す。
        setOpen(false);
        setProposalGroups(null);
        setFailure({
          operationId: message.operationId,
          message:
            message.reason ??
            "AI でグループに分けられませんでした。手で動かしてください。",
        });
      }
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
    open,
    previewing: previewPending !== null,
    proposal,
    proposalError,
    preview,
    close,
    apply,
    applyMessage,
  };
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AutoGroup,
  type AutoGroupingRejectReason,
  type AutoGroupingStatus,
  type AutoGroupingStyle,
  canOfferAutoGrouping,
  DEFAULT_AUTO_GROUPING_STYLE,
} from "@/contracts/auto-grouping";
import {
  isGroupingStep as isGroupingKind,
  type RoomPhase,
} from "@/contracts/phase";
import type {
  ClientMessage,
  ProtocolGroup,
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

// 整理のステップ（1-3）とフリーボードの「AI でグループ分け」。計算と当てはめは RoomDO が行い、
// 画面は準備の要求・案を見る要求・「これにする」の送信・状態の表示だけを持つ。
// 押すとまず案をカードで見せ、「これにする」で初めて付箋が動く。
// 整理のステップは入ったときに準備を頼み（先に計算しておく）、フリーボードは押したときに初めて頼む。
export function useAutoGrouping({
  send,
  connected,
  phase,
  phaseRevision,
  notes,
  groups = [],
  enabled = true,
  createId = () => crypto.randomUUID(),
}: {
  send: (message: ClientMessage) => boolean | undefined | unknown;
  connected: boolean;
  phase: RoomPhase;
  phaseRevision: number | undefined;
  notes: ProtocolNote[];
  // フリーボードでは、手で作ったグループの付箋を AI に送らないので数えない。
  groups?: readonly Pick<ProtocolGroup, "noteIds">[];
  // AI_FEATURES=disabled の環境では出さず、準備（本文を AI に送るきっかけ）も頼まない。
  enabled?: boolean;
  createId?: () => string;
}) {
  const isFree = phase.kind === "free";
  const isGroupingStep = isGroupingKind(phase) || isFree;
  const targets = useMemo(() => {
    if (!isFree) return notes;
    const grouped = new Set(groups.flatMap((group) => group.noteIds));
    return notes.filter((note) => !grouped.has(note.id));
  }, [groups, isFree, notes]);
  const visible = enabled && isGroupingStep && canOfferAutoGrouping(targets);
  const [style, setStyle] = useState<AutoGroupingStyle>(
    DEFAULT_AUTO_GROUPING_STYLE,
  );
  const styleRef = useRef(style);
  styleRef.current = style;
  // 計測には盤面と、既定でない分け方だけを添える。
  const analyticsExtra = useCallback(
    (chosen: AutoGroupingStyle) => ({
      ...(isFree ? { board: "free" as const } : {}),
      ...(chosen === DEFAULT_AUTO_GROUPING_STYLE ? {} : { style: chosen }),
    }),
    [isFree],
  );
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
  // フリーボードは押すまで頼まない。
  const prepareKey =
    visible && connected && !isFree ? `${phaseRevision ?? ""}` : null;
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

  // 返事を待つ間に終わった頼みを、理由の種類を添えて失敗として数える（結果は届いても使わない）。
  // closed：画面を閉じた・離れた、left：ステップが進んだ、replaced：分け方を変えて頼み直した。
  const abandon = useCallback(
    (reason: "closed" | "left" | "replaced", which: "preview" | "all") => {
      if (previewRef.current) {
        captureAiFinished("grouping-preview", "failed", reason);
        previewRef.current = null;
        setPreviewPending(null);
      }
      if (which === "all" && pendingRef.current) {
        captureAiFinished("grouping-apply", "failed", reason);
        pendingRef.current = null;
        setPending(null);
      }
    },
    [],
  );
  useEffect(() => {
    // タブを閉じる・別のページへ移るときは、外れる前に数える（送り切れるよう pagehide で）。
    const onPageHide = () => abandon("closed", "all");
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      abandon("closed", "all");
    };
  }, [abandon]);

  useEffect(() => {
    if (!isGroupingStep) {
      abandon("left", "all");
      setPending(null);
      setFailure(null);
      setOpen(false);
      setPreviewPending(null);
      setProposalGroups(null);
      setProposalError(null);
      setStyle(DEFAULT_AUTO_GROUPING_STYLE);
    }
  }, [isGroupingStep, abandon]);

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
  // 分け方は既定なら送らない（前からの要求と同じ形にする）。
  const request = useCallback(
    (chosen: AutoGroupingStyle) => {
      if (!connected || phaseRevision === undefined) return;
      abandon("replaced", "preview");
      const operationId = createId();
      previewRef.current = operationId;
      setPreviewPending(operationId);
      setProposalError(null);
      captureAiRequested("grouping-preview", analyticsExtra(chosen));
      const sent = send({
        type: "group:auto:preview",
        operationId,
        expectedPhaseRevision: phaseRevision,
        ...(chosen === DEFAULT_AUTO_GROUPING_STYLE ? {} : { style: chosen }),
      });
      if (sent === false) {
        previewRef.current = null;
        setPreviewPending(null);
        captureAiFinished("grouping-preview", "failed", "not-sent");
      }
    },
    [abandon, analyticsExtra, connected, createId, phaseRevision, send],
  );

  const preview = useCallback(() => {
    setOpen(true);
    if (previewRef.current) return;
    request(styleRef.current);
  }, [request]);

  // 分け方を変えたら、その分け方の案を頼み直す。頼んでいる間は前の分け方の案を出さない。
  const changeStyle = useCallback(
    (next: AutoGroupingStyle) => {
      if (next === styleRef.current) return;
      styleRef.current = next;
      setStyle(next);
      setProposalGroups(null);
      request(next);
    },
    [request],
  );

  const close = useCallback(() => setOpen(false), []);

  const apply = useCallback(() => {
    if (pendingRef.current || !connected || phaseRevision === undefined) return;
    const operationId = createId();
    pendingRef.current = operationId;
    setPending(operationId);
    setFailure(null);
    const chosen = styleRef.current;
    captureAiRequested("grouping-apply", analyticsExtra(chosen));
    const sent = send({
      type: "group:auto:apply",
      operationId,
      expectedPhaseRevision: phaseRevision,
      ...(chosen === DEFAULT_AUTO_GROUPING_STYLE ? {} : { style: chosen }),
    });
    if (sent === false) {
      pendingRef.current = null;
      setPending(null);
      captureAiFinished("grouping-apply", "failed", "not-sent");
    }
  }, [analyticsExtra, connected, createId, phaseRevision, send]);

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
    style,
    changeStyle,
    previewing: previewPending !== null,
    proposal,
    proposalError,
    preview,
    close,
    apply,
    applyMessage,
  };
}

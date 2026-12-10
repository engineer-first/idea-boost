"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AiRequest,
  AiRequestCreate,
  AiRequestsState,
} from "@/contracts/ai-requests";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

type Options = {
  connected: boolean;
  send: (message: ClientMessage) => boolean;
  /** 頼んだ依頼に答えが届いた（この画面を開いている間に 1 度だけ）。 */
  onAnswered?: (request: AiRequest) => void;
};

export type AiRequestsControls = {
  /** 続きのルームのフリーボードで、自分の AI に頼める。 */
  available: boolean;
  /** 自分の AI が待ち受けの道具を呼んでいる。 */
  listening: boolean;
  /** 自分の依頼（新しい順）。 */
  requests: readonly AiRequest[];
  /** その種類の、まだ答えの無い依頼（新しいもの）。 */
  pending: (kind: AiRequest["kind"], section?: string) => AiRequest | null;
  ask: (request: AiRequestCreate) => boolean;
  cancel: (id: string) => void;
};

const OPEN = new Set<AiRequest["status"]>(["waiting", "working"]);

/** 続きのキャンバスから、本人がつないだ自分の AI に頼む（ADR 0057）。答えは本人の AI が待ち受けて書く。 */
export function useAiRequests({
  connected,
  send,
  onAnswered,
}: Options): AiRequestsControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const [state, setState] = useState<AiRequestsState | null>(null);
  // 待ち受けの道具が最後に呼ばれた時から、つながっているとみなす期限。
  const [listeningUntil, setListeningUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  // まだ答えの無かった依頼。答えに変わったときだけ知らせる（入り直しの答えは知らせない）。
  const openIds = useRef(new Set<string>());
  const answeredRef = useRef(onAnswered);
  answeredRef.current = onAnswered;

  // 期限が来たら「つながっていない」へ切り替える。
  useEffect(() => {
    const left = listeningUntil - now;
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), left + 1);
    return () => clearTimeout(timer);
  }, [listeningUntil, now]);

  const receive = useCallback((next: AiRequestsState, initial: boolean) => {
    const at = Date.now();
    setNow(at);
    setListeningUntil(next.listeningForMs > 0 ? at + next.listeningForMs : 0);
    setState(next);
    const opened = new Set<string>();
    for (const request of next.requests) {
      if (OPEN.has(request.status)) opened.add(request.id);
      else if (
        !initial &&
        request.status === "answered" &&
        openIds.current.has(request.id)
      )
        answeredRef.current?.(request);
    }
    openIds.current = opened;
  }, []);

  const requests = state?.requests ?? [];
  return {
    available: state !== null,
    listening: connected && listeningUntil > now,
    requests,
    pending(kind, section) {
      return (
        requests.find(
          (request) =>
            request.kind === kind &&
            OPEN.has(request.status) &&
            (section === undefined ||
              (request.kind === "prd-section" && request.section === section)),
        ) ?? null
      );
    },
    ask(request) {
      return send({ type: "ai-request:create", request });
    },
    cancel(id) {
      send({ type: "ai-request:cancel", id });
    },
    applyMessage(message) {
      if (message.type === "snapshot") {
        if (message.aiRequests) receive(message.aiRequests, true);
        else {
          setState(null);
          setListeningUntil(0);
        }
        return false;
      }
      if (message.type === "ai-requests:updated") {
        receive(message.state, false);
        return true;
      }
      return false;
    },
  };
}

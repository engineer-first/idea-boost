"use client";

import { useCallback, useState } from "react";
import type { CardRequest, CardRequestCreate } from "@/contracts/card-requests";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

export type CardRequestsControls = {
  /** 答えを待っている、カードへの答えの依頼。 */
  pendingCard: (cardId: string) => CardRequest | null;
  /** 答えを待っている、画面案の部品の直し。 */
  pendingEdits: (cardId: string) => TouchEditRequest[];
  /** いちばん新しい、終わった直しの依頼が答えられていれば、その部品と、何か変わったか。 */
  lastEdit: (cardId: string) => { partId: string; changed: boolean } | null;
  ask: (request: CardRequestCreate) => boolean;
  cancel: (id: string) => void;
};

type TouchEditRequest = Extract<CardRequest, { kind: "touch-edit" }>;
const isOpen = (request: CardRequest) =>
  request.status === "waiting" || request.status === "working";

/** 続きのキャンバスのカードについて、本人がつないだ自分の AI に頼む（ADR 0075）。届くのは本人の依頼だけ。 */
export function useCardRequests({
  send,
}: {
  send: (message: ClientMessage) => boolean;
}): CardRequestsControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const [requests, setRequests] = useState<readonly CardRequest[]>([]);
  const applyMessage = useCallback((message: ServerMessage) => {
    if (message.type === "snapshot") setRequests(message.cardRequests ?? []);
    if (message.type !== "card-requests:updated") return false;
    setRequests(message.requests);
    return true;
  }, []);
  const editsOf = (cardId: string) =>
    requests.filter(
      (request): request is TouchEditRequest =>
        request.kind === "touch-edit" && request.cardId === cardId,
    );
  return {
    pendingCard: (cardId) =>
      requests.find(
        (request) =>
          request.kind === "card" &&
          request.cardId === cardId &&
          isOpen(request),
      ) ?? null,
    pendingEdits: (cardId) => editsOf(cardId).filter(isOpen),
    lastEdit: (cardId) => {
      const latest = editsOf(cardId).find((request) => !isOpen(request));
      return latest?.status === "answered"
        ? { partId: latest.partId, changed: latest.undo.length > 0 }
        : null;
    },
    ask: (request) => send({ type: "card-request:create", request }),
    cancel: (id) => void send({ type: "card-request:cancel", id }),
    applyMessage,
  };
}

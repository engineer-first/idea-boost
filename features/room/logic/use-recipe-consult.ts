"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RecipeConsultSceneSchema,
  type RecipeConsultState,
} from "@/contracts/recipe-consult";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  captureAiFinished,
  captureAiRequested,
} from "@/lib/analytics/ai-events";

export type RecipeConsultControls = {
  // null は相談を扱えないサーバーか AI を使えない環境。欄を出さない。
  state: RecipeConsultState | null;
  // 自分の相談の返事を待っている。
  pending: boolean;
  // 自分の相談が断られたか、返事が来なかった。見本から選ぶよう知らせる。
  failed: boolean;
  disabled: boolean;
  consult: (scene: string) => void;
};

type Options = {
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
};

// AI の返事は数秒〜十数秒かかる。これを過ぎたら失敗として見本へ案内する。
const CONSULT_TIMEOUT_MS = 30_000;

// 開始待ちで「どんな場面？」を AI に相談する。結果は RoomDO が全員に送る（ADR 0037）。
export function useRecipeConsult({
  connected,
  blocked,
  send,
}: Options): RecipeConsultControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const [state, setState] = useState<RecipeConsultState | null>(null);
  const [failed, setFailed] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  // 失敗の知らせと残り回数の知らせは続けて届くので、描き直しを待たずに返事待ちを判定する。
  const pendingRef = useRef<string | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 自分の相談の返事待ちを終える。失敗は理由の種類（断られた・時間切れ・切れた）だけを数える。
  const settle = useCallback(
    (failure: false | "rejected" | "timeout" | "disconnected") => {
      const didFail = failure !== false;
      if (pendingRef.current !== null)
        captureAiFinished(
          "recipe-consult",
          didFail ? "failed" : "success",
          didFail ? failure : undefined,
        );
      if (timeout.current) clearTimeout(timeout.current);
      timeout.current = null;
      pendingRef.current = null;
      setPendingId(null);
      setFailed(didFail);
    },
    [],
  );
  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );
  useEffect(() => {
    if (!connected && pendingId) settle("disconnected");
  }, [connected, pendingId, settle]);
  const disabled =
    !connected ||
    blocked ||
    state === null ||
    state.remaining === 0 ||
    pendingId !== null;
  return {
    state,
    pending: pendingId !== null,
    failed,
    disabled,
    consult(raw) {
      const scene = RecipeConsultSceneSchema.safeParse(raw);
      if (disabled || !scene.success) return;
      const operationId = crypto.randomUUID();
      captureAiRequested("recipe-consult");
      if (
        !send({ type: "room:recipe-consult", scene: scene.data, operationId })
      ) {
        setFailed(true);
        captureAiFinished("recipe-consult", "failed", "not-sent");
        return;
      }
      setFailed(false);
      pendingRef.current = operationId;
      setPendingId(operationId);
      timeout.current = setTimeout(() => settle("timeout"), CONSULT_TIMEOUT_MS);
    },
    applyMessage(message) {
      if (message.type === "snapshot") {
        setState(message.recipeConsult ?? null);
        return false;
      }
      if (message.type === "room:recipe-consulted") {
        setState(message.recipeConsult);
        if (message.operationId === pendingRef.current) settle(false);
        return true;
      }
      if (
        message.type === "error" &&
        pendingRef.current !== null &&
        message.operationId === pendingRef.current
      ) {
        settle("rejected");
        return true;
      }
      return false;
    },
  };
}

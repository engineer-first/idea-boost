"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { rememberLastRoom } from "@/lib/room-client/last-room-storage";
import { entryDestination } from "../logic/entry-destination";
import { lifecycleNotify } from "../logic/lifecycle-notify";
import type { ParticipationActionResult } from "../logic/participation-actions";
import {
  type ParticipationSwitchState,
  participationSwitchKey,
  participationSwitchProps,
} from "../logic/participation-switch-props";
import { requestContinuation } from "../logic/request-continuation";
import { MoveToOutcomeBoardView } from "../molecules/move-to-outcome-board-view";
import { ParticipationSwitch } from "./participation-switch";

export type MoveToOutcomeBoardProps = {
  originRoomId: string;
  currentUserId: string;
};

/**
 * 盤面に入らなかった人が読む成果の「盤面を開く」（ADR 0044 の続きのルーム）。まだ無ければ押した人が作り、
 * あれば同じルームへ入る。別のルームにいる人は、いつもの移動の確認を通る。
 */
export function MoveToOutcomeBoard({
  originRoomId,
  currentUserId,
}: MoveToOutcomeBoardProps) {
  const router = useRouter();
  const t = useTranslations("app.canvasContinuation");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string>();
  const [switching, setSwitching] = useState<ParticipationSwitchState>();
  const submitting = useRef(false);

  function request(): Promise<ParticipationActionResult> {
    return requestContinuation(originRoomId, currentUserId);
  }

  function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setMessage(undefined);
    startTransition(async () => {
      try {
        const result = await request();
        if (result.kind === "ready") {
          const href = await entryDestination(
            // 続きのルームは開始待ちを持たないので、盤面の入口へ直接移る。開始待ちの入口を通ると、
            // 盤面へ送り直す間に上の帯つきの空のページが一瞬挟まる。
            `/rooms/${result.roomId}`,
            result.roomId,
            result.entryToken,
          );
          rememberLastRoom(currentUserId, result.roomId);
          if (result.operationId)
            lifecycleNotify.rememberDeparture(
              result.roomId,
              result.operationId,
              result.exitedRoomNames,
            );
          router.push(href);
          return;
        }
        if (result.kind === "confirmation") setSwitching(result.confirmation);
        else if (result.kind === "pending") setSwitching(result);
        else if (result.failure) setSwitching(result);
        else
          setMessage(
            result.reason === "unavailable" ? t("entryFailed") : result.error,
          );
      } catch {
        setMessage(t("entryFailed"));
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <>
      <MoveToOutcomeBoardView
        pending={pending}
        message={message}
        onOpen={submit}
      />
      {switching ? (
        <ParticipationSwitch
          key={participationSwitchKey(switching)}
          currentUserId={currentUserId}
          {...participationSwitchProps(switching)}
          // 前のルームから移った後に、札と入れる人を書いて元の成果に結ぶ（何度呼んでも同じ）。
          onReady={async () => {
            // 仕上げられなかったら移らず、移動の画面の「もう一度」で同じ操作をやり直す。
            const finished = await request();
            if (finished.kind !== "ready")
              throw new Error("continuation room is not ready");
          }}
        />
      ) : null}
    </>
  );
}

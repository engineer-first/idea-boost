"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { CONTINUATION_PREPARING_REASON } from "@/contracts/canvas-continuation";
import { rememberLastRoom } from "@/lib/room-client/last-room-storage";
import { entryDestination } from "../logic/entry-destination";
import { lifecycleNotify } from "../logic/lifecycle-notify";
import {
  continueOnCanvas,
  type ParticipationActionResult,
} from "../logic/participation-actions";
import {
  type ParticipationSwitchState,
  participationSwitchKey,
  participationSwitchProps,
} from "../logic/participation-switch-props";
import { ContinueOnCanvasView } from "../molecules/continue-on-canvas-view";
import { ParticipationSwitch } from "./participation-switch";

// ほかの人が続きのルームを作っている間は、少し待ってからもう一度頼む。
const PREPARING_RETRY_MS = 1_500;
const PREPARING_RETRIES = 8;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function isPreparing(result: ParticipationActionResult): boolean {
  return (
    result.kind === "rejected" &&
    result.reason === CONTINUATION_PREPARING_REASON
  );
}

export type ContinueOnCanvasProps = {
  originRoomId: string;
  currentUserId: string;
};

/**
 * 成果の画面の「キャンバスで続ける」（ADR 0044）。最初に押した人が続きのルームを作り、
 * 後から押した人は同じルームへ入る。別のルームにいる人は、いつもの移動の確認を通る。
 */
export function ContinueOnCanvas({
  originRoomId,
  currentUserId,
}: ContinueOnCanvasProps) {
  const router = useRouter();
  const t = useTranslations("app.canvasContinuation");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string>();
  const [switching, setSwitching] = useState<ParticipationSwitchState>();
  const submitting = useRef(false);

  async function request(): Promise<ParticipationActionResult> {
    let result = await continueOnCanvas(originRoomId, currentUserId);
    for (let i = 0; i < PREPARING_RETRIES && isPreparing(result); i++) {
      await wait(PREPARING_RETRY_MS);
      result = await continueOnCanvas(originRoomId, currentUserId);
    }
    return result;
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
            `/rooms/${result.roomId}/start`,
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
      <ContinueOnCanvasView
        pending={pending}
        message={message}
        onContinue={submit}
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

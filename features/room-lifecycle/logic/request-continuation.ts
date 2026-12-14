import { CONTINUATION_PREPARING_REASON } from "@/contracts/canvas-continuation";
import {
  continueOnCanvas,
  type ParticipationActionResult,
} from "./participation-actions";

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

/** 続きのルームに入るよう頼む（ADR 0044）。用意している最中なら、待って頼み直す。 */
export async function requestContinuation(
  originRoomId: string,
  currentUserId: string,
  options?: { whenFree: true },
): Promise<ParticipationActionResult> {
  const ask = () =>
    options
      ? continueOnCanvas(originRoomId, currentUserId, options)
      : continueOnCanvas(originRoomId, currentUserId);
  let result = await ask();
  for (let i = 0; i < PREPARING_RETRIES && isPreparing(result); i++) {
    await wait(PREPARING_RETRY_MS);
    result = await ask();
  }
  return result;
}

import {
  isPersonalWritingStep,
  isRestartWritingAllowedStep,
  isSharingStep,
  type RoomPhase,
} from "@/contracts/phase";
import type { SharingState } from "@/contracts/room-protocol";

/**
 * 「個人に戻って書き足す」を出せるか。
 * 共有（X-2）は一巡した後だけ、その後は投票前のステップで出す。
 */
export function canRestartWriting(
  phase: RoomPhase,
  sharing: SharingState | null,
): boolean {
  if (phase.kind !== "step") return false;
  if (isSharingStep(phase)) return sharing?.status === "complete";
  return isRestartWritingAllowedStep(phase) && !isPersonalWritingStep(phase);
}

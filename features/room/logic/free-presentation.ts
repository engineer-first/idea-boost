// フリーボードの発表（ADR 0048）の、画面側の純関数。状態の真実は RoomDO が持つ。
import type { FreePresentationState } from "@/contracts/free-presentation";
import { isPresenterViewFollowStep, type RoomPhase } from "@/contracts/phase";
import type { ServerMessage, SharingState } from "@/contracts/room-protocol";

export function applyFreePresentationServerMessage(
  state: FreePresentationState | null,
  message: ServerMessage,
): FreePresentationState | null {
  if (message.type === "snapshot") return message.freePresentation ?? null;
  if (message.type === "free-presentation:updated") return message.presentation;
  return state;
}

/** 今の発表者。全員の番が終わった後や、発表していなければ null。 */
export function freePresenterIdOf(
  presentation: FreePresentationState | null,
): string | null {
  if (presentation?.status !== "active" || presentation.currentIndex === null)
    return null;
  return presentation.order[presentation.currentIndex]?.userId ?? null;
}

/**
 * まだ発表していない人（userId）を、順番の toIndex の所へ動かした、まだの人の並びを返す。
 * 今の発表者・終わった人の所へは入れず、まだの人の先頭に止める。動かせない・動かない並びは null。
 */
export function moveWaitingPresenter(
  presentation: FreePresentationState,
  userId: string,
  toIndex: number,
): string[] | null {
  if (presentation.currentIndex === null) return null;
  const firstWaiting = presentation.currentIndex + 1;
  const waiting = presentation.order
    .slice(firstWaiting)
    .map((entry) => entry.userId);
  const from = waiting.indexOf(userId);
  if (from < 0) return null;
  const to = Math.min(Math.max(toIndex - firstWaiting, 0), waiting.length - 1);
  if (to === from) return null;
  const next = [...waiting];
  next.splice(from, 1);
  next.splice(to, 0, userId);
  return next;
}

export type PresenterFollow = {
  /** 聞く人が発表者の視点に合わせる場面か。 */
  follows: boolean;
  /** 視点を受け取る発表者。切り替え待ちの間は null。 */
  activePresenterId: string | null;
  /** 画面に名前を出す発表者。切り替え待ちの間も次の人を出す。 */
  displayPresenterId: string | null;
  /** 本流の共有で、次の発表者が始まるのを待っている間。 */
  waitingForNext: boolean;
};

/**
 * 発表者の視点をフォローする相手。本流は課題・問いの共有のステップの発表者（今までどおり）、
 * フリーボードは発表（ADR 0048）の今の番の人。
 */
export function presenterFollowOf({
  phase,
  sharing,
  freePresentation,
}: {
  phase: RoomPhase;
  sharing: SharingState | null;
  freePresentation: FreePresentationState | null;
}): PresenterFollow {
  if (phase.kind === "free") {
    const presenterId = freePresenterIdOf(freePresentation);
    return {
      follows: presenterId !== null,
      activePresenterId: presenterId,
      displayPresenterId: presenterId,
      waitingForNext: false,
    };
  }
  if (!isPresenterViewFollowStep(phase))
    return {
      follows: false,
      activePresenterId: null,
      displayPresenterId: null,
      waitingForNext: false,
    };
  const turn =
    sharing?.status === "active" && sharing.currentIndex !== null
      ? (sharing.order[sharing.currentIndex]?.userId ?? null)
      : null;
  const waitingForNext =
    sharing?.status === "active" && sharing.startsAt !== null;
  return {
    follows: true,
    activePresenterId: sharing?.startsAt === null ? turn : null,
    displayPresenterId: turn,
    waitingForNext,
  };
}

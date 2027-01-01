import type { NoteColor } from "@/contracts/room-protocol";

/**
 * 発表者の画面を追うときに、盤面の下に出す帯。
 * return: 「発表に戻る」／ followed: 発表者に、みんながこの画面を見ていると伝える ／
 * following: フォロー中と「やめる」／ follow: 「発表者をフォロー」。
 */
export type PresenterViewStatusKind =
  "return" | "followed" | "following" | "follow";

export function presenterViewStatusOf({
  isPhoneStepBoard,
  isOwner,
  isFollowedByOthers,
  canFollow,
  isFollowing,
  presenterName,
  presenterColor,
}: {
  /** スマホ縦のステップの盤面。 */
  isPhoneStepBoard: boolean;
  /** 自分の画面を見せているか。 */
  isOwner: boolean;
  isFollowedByOthers: boolean;
  canFollow: boolean;
  isFollowing: boolean;
  presenterName: string | null;
  presenterColor: NoteColor | null;
}): PresenterViewStatusKind | null {
  // スマホ縦のステップは、フォロー中の帯を出さない。盤面を自分で動かして外れたときだけ、
  // 「発表に戻る」を出す（案 B）。フリーボードは今のまま。
  if (isPhoneStepBoard)
    return !isOwner && canFollow && !isFollowing ? "return" : null;
  if (isOwner) return isFollowedByOthers && presenterColor ? "followed" : null;
  if (isFollowing && presenterName && presenterColor) return "following";
  return canFollow ? "follow" : null;
}

import { useCallback, useEffect, useRef, useState } from "react";
import type { FreePresentationState } from "@/contracts/free-presentation";
import { isSharingStep, type RoomPhase } from "@/contracts/phase";
import type { ClientMessage, SharingState } from "@/contracts/room-protocol";
import type { RoomScreenConnectionStatus } from "./connection-status";
import { presenterFollowOf } from "./free-presentation";
import { isIdeaMapViewportStep } from "./idea-value-feasibility-map";
import type { Member } from "./room-reducer";
import { usePresenterView } from "./use-presenter-view";

/**
 * 発表している人の視点に、自分の画面を合わせるか。合わせる相手と、自分が合わせるつもりか
 * （自分で盤面を動かすと外れ、「発表に戻る」で戻る）を持ち、合わせていることをサーバーへ伝える。
 */
export function usePresenterFollow({
  phase,
  phaseKey,
  sharing,
  members,
  presentation,
  currentUserId,
  connectionStatus,
  isPhoneBoard,
  send,
}: {
  phase: RoomPhase;
  phaseKey: string;
  sharing: SharingState | null;
  members: readonly Member[];
  /** フリーボードの発表。 */
  presentation: FreePresentationState | null;
  currentUserId: string;
  connectionStatus: RoomScreenConnectionStatus;
  isPhoneBoard: boolean;
  send: (message: ClientMessage) => void;
}) {
  // 発表者の視点に合わせる相手。本流は課題・問いの共有、フリーボードは発表の今の番の人（ADR 0048）。
  const {
    follows,
    activePresenterId,
    // 発表者の切り替え待ち時間中も、次の発表者の表示情報は保持する。
    displayPresenterId,
    // 次の発表者への切り替え待ち状態。
    // この間は activePresenterId が null でも、フォロー解除を送らない。
    waitingForNext,
  } = presenterFollowOf({ phase, sharing, freePresentation: presentation });
  const view = usePresenterView({
    currentUserId,
    enabled: follows,
    connectionStatus,
    send,
  });
  const [isFollowing, setIsFollowing] = useState(true);

  // スマホ縦の 2 軸マップの共有は、発表者の視点の代わりに出た付箋へ寄る（案 B）。
  // 寄るのをやめた後は「発表に戻る」で戻れるよう、同じフォローの状態で持つ。
  const followsPresentedNotes =
    isPhoneBoard &&
    !follows &&
    isSharingStep(phase) &&
    isIdeaMapViewportStep(phase) &&
    sharing?.status === "active";

  const presenter =
    displayPresenterId === null
      ? null
      : (sharing?.order.find(
          (member) => member.userId === displayPresenterId,
        ) ??
        members.find((member) => member.userId === displayPresenterId) ??
        null);
  const remoteView =
    activePresenterId !== null &&
    activePresenterId !== currentUserId &&
    view.remoteView?.userId === activePresenterId
      ? view.remoteView
      : null;

  // 最後にサーバーへフォロー先として通知した発表者。
  const publishedPresenterIdRef = useRef<string | null>(null);
  useEffect(() => {
    // 切断時はサーバー側の WebSocket クローズ処理でフォローが解除される。
    if (connectionStatus !== "open") {
      publishedPresenterIdRef.current = null;
      return;
    }

    const clearPublishedFollow = () => {
      if (publishedPresenterIdRef.current === null) return;
      publishedPresenterIdRef.current = null;
      send({ type: "presenter-follow:update", isFollowing: false });
    };

    // 対象フェーズ外、またはユーザーが手動でフォローを解除した場合。
    if (!follows || !isFollowing) {
      clearPublishedFollow();
      return;
    }

    // 次の発表者が開始するまで、現在のフォロー状態を維持する。
    if (waitingForNext) return;

    // 発表者がいない場合は、切り替え待ち以外ではフォローを終了する。
    // 自分が発表者になった場合も、自分自身へのフォローは解除する。フォローする意思（isFollowing）は
    // 維持するので、次に別の人が発表者になれば自動的にフォローを再開できる。
    if (activePresenterId === null || activePresenterId === currentUserId) {
      clearPublishedFollow();
      return;
    }

    // 同じ発表者への通知は重複して送らない。
    if (publishedPresenterIdRef.current === activePresenterId) return;
    publishedPresenterIdRef.current = activePresenterId;
    send({ type: "presenter-follow:update", isFollowing: true });
  }, [
    connectionStatus,
    isFollowing,
    waitingForNext,
    activePresenterId,
    currentUserId,
    follows,
    send,
  ]);

  // ステップが変わったとき、フリーボードで発表を始め直したときだけ、フォロー状態を初期化する。
  // 発表が始まると聞く人は最初から発表者の視点に合わせ、自分で動かすと外れる。
  const followKey =
    phase.kind === "free" ? `free-${presentation?.id ?? "none"}` : phaseKey;
  const previousFollowKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (previousFollowKeyRef.current === followKey) return;
    previousFollowKeyRef.current = followKey;
    setIsFollowing(follows || followsPresentedNotes);
  }, [followKey, follows, followsPresentedNotes]);

  const isPresenter =
    activePresenterId !== null && activePresenterId === currentUserId;
  const isOwnTurnShown = displayPresenterId === currentUserId;
  // 盤面を自分で動かしたら外れる。発表者自身の視点操作では、フォローする意思を解除しない。
  const lookAway = useCallback(() => {
    if (!isOwnTurnShown) setIsFollowing(false);
  }, [isOwnTurnShown]);

  return {
    /** いま自分が発表しているか。 */
    isPresenter,
    /** 聞く人が発表者の視点に合わせる場面か。 */
    follows,
    /** 合わせるつもりでいるか。合わせる相手がいない間も覚えておく。 */
    isFollowing,
    /** 発表者から届いた、合わせる視点。 */
    remoteView,
    /** 発表者の視点か、発表で出た付箋に合わせて、画面が動くか。 */
    movesWithPresenter:
      (follows || followsPresentedNotes) && isFollowing && !isOwnTurnShown,
    lookAway,
    updateView: view.updateView,
    applyMessage: view.applyMessage,
    /** フォローの帯（RoomBoardView）に渡す。 */
    status: {
      isFollowingPresenterView:
        isFollowing && displayPresenterId !== null && !isOwnTurnShown,
      canFollowPresenterView:
        !isFollowing &&
        (remoteView !== null || (followsPresentedNotes && !isOwnTurnShown)),
      isPresenterViewOwner: isPresenter,
      isPresenterViewFollowedByOthers: view.isFollowedByOthers,
      presenterViewName: presenter?.name ?? null,
      presenterViewColor: presenter?.color ?? null,
      onFollowPresenterView: () => setIsFollowing(true),
      onUnfollowPresenterView: () => setIsFollowing(false),
    },
  };
}

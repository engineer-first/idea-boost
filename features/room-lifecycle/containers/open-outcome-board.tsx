"use client";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { rememberCheckInReturn } from "@/lib/room-client/check-in-return-storage";
import { rememberLastRoom } from "@/lib/room-client/last-room-storage";
import { entryDestination } from "../logic/entry-destination";
import { requestContinuation } from "../logic/request-continuation";
import { OpeningBoardView } from "../molecules/opening-board-view";

export type OpenOutcomeBoardProps = {
  originRoomId: string;
  currentUserId: string;
  /** 盤面に入らないとき（別のルームにいる・入れなかった）に見せる、成果を読むだけの形。 */
  fallback: ReactNode;
  /** カレンダーの予定から戻ってきた。盤面で「次の一歩と検証の道具」を開くよう、このタブに預ける。 */
  checkInReturn?: boolean;
};

/**
 * 成果を開いたら、最初から続きのキャンバス（1 つの盤面）に入る（ADR 0044 の続きのルーム）。
 * 別のルームにいる人は移さず、成果を読むだけの形で見せる。そこから押せば、今のルームから移って入れる。
 */
export function OpenOutcomeBoard({
  originRoomId,
  currentUserId,
  fallback,
  checkInReturn = false,
}: OpenOutcomeBoardProps) {
  const router = useRouter();
  const [showPage, setShowPage] = useState(false);
  const started = useRef(false);
  // 返事を待つ間にこの画面を離れたら、後から返事が来ても盤面へ移さない。
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // 読むだけの形から移って入るときも、盤面で読めるよう先に預ける。
    if (checkInReturn) rememberCheckInReturn(originRoomId);
    void (async () => {
      try {
        const result = await requestContinuation(originRoomId, currentUserId, {
          whenFree: true,
        });
        if (!mounted.current) return;
        if (result.kind !== "ready") {
          setShowPage(true);
          return;
        }
        const href = await entryDestination(
          // 続きのルームは開始待ちを通らないので、盤面の入口へ直接移る（開始待ちなら盤面の入口が送り直す）。
          // 開始待ちの入口を通ると、盤面へ送り直す間に上の帯つきの空のページが一瞬挟まる。
          `/rooms/${result.roomId}`,
          result.roomId,
          result.entryToken,
        );
        if (!mounted.current) return;
        rememberLastRoom(currentUserId, result.roomId);
        // 戻るで成果の URL に戻ると、また盤面へ入り直すだけなので、履歴は置き換える。
        router.replace(href);
      } catch {
        if (mounted.current) setShowPage(true);
      }
    })();
  }, [originRoomId, currentUserId, router, checkInReturn]);

  return showPage ? fallback : <OpeningBoardView />;
}

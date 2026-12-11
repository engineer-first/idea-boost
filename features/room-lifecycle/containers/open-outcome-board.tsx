"use client";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { rememberLastRoom } from "@/lib/room-client/last-room-storage";
import { entryDestination } from "../logic/entry-destination";
import { requestContinuation } from "../logic/request-continuation";
import { OpeningBoardView } from "../molecules/opening-board-view";

export type OpenOutcomeBoardProps = {
  originRoomId: string;
  currentUserId: string;
  /** 盤面に入らないとき（別のルームにいる・入れなかった）に見せる、成果のページ。 */
  page: ReactNode;
};

/**
 * 成果を開いたら、最初から続きのキャンバス（1 つの盤面）に入る（ADR 0044 の続きのルーム）。
 * 別のルームにいる人は移さず、成果をページの形で見せる（閲覧だけ）。そこから押せば、今までどおり移って入れる。
 */
export function OpenOutcomeBoard({
  originRoomId,
  currentUserId,
  page,
}: OpenOutcomeBoardProps) {
  const router = useRouter();
  const [showPage, setShowPage] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const result = await requestContinuation(originRoomId, currentUserId, {
          whenFree: true,
        });
        if (result.kind !== "ready") {
          setShowPage(true);
          return;
        }
        const href = await entryDestination(
          `/rooms/${result.roomId}/start`,
          result.roomId,
          result.entryToken,
        );
        rememberLastRoom(currentUserId, result.roomId);
        // 戻るで成果の URL に戻ると、また盤面へ入り直すだけなので、履歴は置き換える。
        router.replace(href);
      } catch {
        setShowPage(true);
      }
    })();
  }, [originRoomId, currentUserId, router]);

  return showPage ? page : <OpeningBoardView />;
}

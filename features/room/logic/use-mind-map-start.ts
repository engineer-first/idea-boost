import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { takePendingMindMapCenter } from "@/lib/room-client/pending-room-recipe";
import type { RoomScreenConnectionStatus } from "./connection-status";
import type { freeBoardPlacementArea } from "./free-board-placement-area";

/**
 * マインドマップで作った部屋は、フリーボードが始まった板が空なら、テーマの付箋を見えている所に置く。
 * 作った本人のタブが 1 回だけ置き、届いたら選んで枝の欄を開く（ほかの人の板は付箋が増えるだけ）。
 * 置けなかったとき（送れない・断られた）は置き直さない。手で書ける。
 */
export function useMindMapStart({
  roomId,
  roomName,
  roomNameLoaded,
  phase,
  connectionStatus,
  sharedNoteCount,
  getPlacementArea,
  send,
}: {
  roomId: string;
  roomName: string | null;
  roomNameLoaded: boolean;
  phase: RoomPhase;
  connectionStatus: RoomScreenConnectionStatus;
  sharedNoteCount: number;
  /** いま見えていて、物を置ける所。 */
  getPlacementArea: () => ReturnType<typeof freeBoardPlacementArea>;
  /** 元に戻すの履歴に映さない送り方。最初の Ctrl/⌘+Z でテーマが消えないようにする。 */
  send: (message: ClientMessage) => unknown;
}) {
  const t = useTranslations("app.freeBoard.mindMap");
  const operationRef = useRef<string | null>(null);
  const [startNoteId, setStartNoteId] = useState<string | null>(null);
  // 開始待ちで流れに沿う進め方へ変えて始めた部屋では、控えを捨てる（後でフリーボードに戻しても置かない）。
  const flowStarted = phase.kind === "step" && roomNameLoaded;
  useEffect(() => {
    if (flowStarted) takePendingMindMapCenter(roomId);
  }, [flowStarted, roomId]);
  const freeBoardStarted =
    phase.kind === "free" && connectionStatus === "open" && roomNameLoaded;
  const content = roomName ?? t("center");
  useEffect(() => {
    if (!freeBoardStarted || !takePendingMindMapCenter(roomId)) return;
    if (sharedNoteCount > 0) return;
    // ふつうの付箋と同じく見えている所を添えて送る（スマホでも画面の中に置く）。書く欄の上の
    // 手元には置かず、すぐ板に出す（選んで枝の欄を開くため）。
    const area = getPlacementArea();
    const operationId = crypto.randomUUID();
    if (
      send({
        type: "note:create",
        content,
        operationId,
        ...(area ? { placementArea: area } : {}),
      }) !== false
    )
      operationRef.current = operationId;
  }, [
    getPlacementArea,
    freeBoardStarted,
    roomId,
    content,
    send,
    sharedNoteCount,
  ]);
  return {
    applyMessage: (message: ServerMessage) => {
      if (
        message.type !== "note:inserted" ||
        message.operationId === undefined ||
        message.operationId !== operationRef.current
      )
        return;
      operationRef.current = null;
      setStartNoteId(message.note.id);
    },
    /** 置いたテーマの付箋。選んで枝の欄を開く。 */
    startNoteId,
    // 一度選んだら（枝を使えず選ばなかったときも）忘れる。後から選択を奪わない。
    onStartHandled: useCallback(() => setStartNoteId(null), []),
  };
}

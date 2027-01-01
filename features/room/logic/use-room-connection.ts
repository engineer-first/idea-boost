"use client";

// RoomDO への WebSocket 接続配線の hook。ロビーとボードの両方で使う。
// - 接続の生成・破棄と表示用の接続状態
// - onMessage は最新のハンドラへ届ける（ハンドラ差し替えで再接続しない）
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CompletedRoomSchema } from "@/contracts/completed-rooms";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  clearLastRoom,
  rememberLastRoom,
} from "@/lib/room-client/last-room-storage";
import {
  createRoomClient,
  type RoomClient,
  type RoomSocketFactory,
} from "@/lib/room-client/room-client";
import { clearRoomWriting } from "@/lib/room-client/room-writing-storage";
import { roomWebSocketUrl } from "@/lib/room-client/ws-url";
import type { RoomScreenConnectionStatus } from "./connection-status";

const COMPLETION_REQUEST_TIMEOUT_MS = 10_000;

export type UseRoomConnectionOptions = {
  roomId: string;
  currentUserId?: string;
  // receivedAt は知らせが接続に届いた時刻。サーバーの時計との差はこの時刻で測る。
  onMessage: (message: ServerMessage, receivedAt: number) => void;
  // テストからフェイク WebSocket を注入するための口。本番では未指定。
  webSocketFactory?: RoomSocketFactory;
  // 自分の退出中は完了画面の回復を試みない。
  isLeavingRef?: React.RefObject<boolean>;
};

export type UseRoomConnectionResult = {
  connectionStatus: RoomScreenConnectionStatus;
  send: (message: ClientMessage) => boolean;
  resynchronize: () => void;
};

export function useRoomConnection({
  roomId,
  currentUserId,
  onMessage,
  webSocketFactory,
  isLeavingRef,
}: UseRoomConnectionOptions): UseRoomConnectionResult {
  const router = useRouter();
  // createRoomClient が生成直後に "connecting" を通知するので初期値と一致する。
  const [connectionStatus, setConnectionStatus] =
    useState<RoomScreenConnectionStatus>("connecting");
  const [synchronizationRequest, setSynchronizationRequest] = useState(0);
  const synchronizedRef = useRef(false);
  const clientRef = useRef<RoomClient | null>(null);
  // ハンドラの差し替えを再接続にしないため、常に最新の onMessage を参照する。
  const onMessageRef = useRef(onMessage);
  useEffect(() => {
    onMessageRef.current = onMessage;
  });

  useEffect(() => {
    synchronizedRef.current = false;
    setConnectionStatus("connecting");
    let active = true;
    let hasSynchronized = false;
    // snapshotで同期を確定するたびに照会世代を進める。socket openだけでは
    // 復旧していないため、切断中に始めた照会をまだ有効として扱う。
    let generation = synchronizationRequest;
    let terminal = false;
    let client: RoomClient | undefined;
    let completionRequest: {
      controller: AbortController;
      timeout: ReturnType<typeof setTimeout>;
    } | null = null;
    function cancelCompletionRequest(): void {
      if (!completionRequest) return;
      clearTimeout(completionRequest.timeout);
      completionRequest.controller.abort();
      completionRequest = null;
    }
    async function recoverCompletedRoom(): Promise<void> {
      if (
        completionRequest ||
        terminal ||
        !active ||
        isLeavingRef?.current ||
        !navigator.onLine
      )
        return;
      const requestGeneration = generation;
      const request = new AbortController();
      const timeout = setTimeout(
        cancelCompletionRequest,
        COMPLETION_REQUEST_TIMEOUT_MS,
      );
      completionRequest = { controller: request, timeout };
      const current = (): boolean =>
        active &&
        !terminal &&
        !request.signal.aborted &&
        generation === requestGeneration &&
        !isLeavingRef?.current;
      function finish(status: "auth-required" | "unavailable"): void {
        if (!current()) return;
        terminal = true;
        generation += 1;
        synchronizedRef.current = false;
        cancelCompletionRequest();
        client?.close();
        setConnectionStatus(status);
        if (status === "unavailable") clearLastRoom(roomId);
      }
      try {
        const response = await fetch(
          `/api/completed-rooms/${encodeURIComponent(roomId)}`,
          {
            cache: "no-store",
            signal: request.signal,
          },
        );
        if (!current()) return;
        if (response.status === 401) {
          finish("auth-required");
          return;
        }
        if (response.status === 404) {
          const roomResponse = await fetch(
            `/api/rooms/${encodeURIComponent(roomId)}`,
            { cache: "no-store", signal: request.signal },
          );
          if (!current()) return;
          if (roomResponse.status === 401) finish("auth-required");
          else if (roomResponse.status === 404) finish("unavailable");
          return;
        }
        if (!response.ok) return;
        const completed = CompletedRoomSchema.safeParse(await response.json());
        if (
          !current() ||
          !completed.success ||
          completed.data.roomId !== roomId ||
          isLeavingRef?.current
        )
          return;
        terminal = true;
        generation += 1;
        synchronizedRef.current = false;
        cancelCompletionRequest();
        client?.close();
        clearRoomWriting(roomId);
        router.replace(`/completed-rooms/${encodeURIComponent(roomId)}`);
      } catch {
        // オフラインや一時障害では通常のWS再接続を続け、次の失敗時に再確認する。
      } finally {
        clearTimeout(timeout);
        if (completionRequest?.controller === request) completionRequest = null;
      }
    }
    client = createRoomClient({
      url: roomWebSocketUrl(roomId),
      onMessage: (message, receivedAt) => {
        if (!active || terminal) return;
        if (message.type === "snapshot") {
          generation += 1;
          cancelCompletionRequest();
        }
        onMessageRef.current(message, receivedAt);
        if (message.type === "snapshot") {
          hasSynchronized = true;
          synchronizedRef.current = true;
          setConnectionStatus("open");
          if (
            currentUserId &&
            message.members.some((member) => member.userId === currentUserId)
          )
            rememberLastRoom(currentUserId, roomId);
        }
      },
      onStatusChange: (status) => {
        if (!active || terminal) return;
        if (status === "auth-required") {
          terminal = true;
          generation += 1;
          cancelCompletionRequest();
          synchronizedRef.current = false;
          setConnectionStatus("auth-required");
          return;
        }
        if (status === "ended" || status === "removed") {
          terminal = true;
          generation += 1;
          cancelCompletionRequest();
        }
        // 完了時に切断中だった在籍者にも、通知の受信に依存しない復帰経路を持つ。
        if (status === "closed") void recoverCompletedRoom();
        if (status === "ended" || status === "removed") {
          synchronizedRef.current = false;
          clearLastRoom(roomId);
          // ほかの参加者に外されたときは本人の操作が無いので、戻ったホームの画面の中で伝える。
          // 自分で退出したときは、ホームへ移ることで分かるので伝えない。
          router.replace(
            status === "removed" && !isLeavingRef?.current
              ? "/home?notice=removed"
              : "/home",
          );
          return;
        }
        synchronizedRef.current = false;
        setConnectionStatus(
          status === "open" || status === "connecting"
            ? hasSynchronized
              ? "reconnecting"
              : "connecting"
            : status,
        );
      },
      webSocketFactory,
    });
    clientRef.current = client;
    const handleOffline = (): void => {
      generation += 1;
      cancelCompletionRequest();
    };
    window.addEventListener("offline", handleOffline);
    return () => {
      active = false;
      generation += 1;
      window.removeEventListener("offline", handleOffline);
      cancelCompletionRequest();
      synchronizedRef.current = false;
      clientRef.current = null;
      client.close();
    };
  }, [
    roomId,
    currentUserId,
    webSocketFactory,
    router,
    isLeavingRef,
    synchronizationRequest,
  ]);

  const resynchronize = useCallback((): void => {
    if (!synchronizedRef.current || isLeavingRef?.current) return;
    synchronizedRef.current = false;
    clientRef.current?.close();
    setConnectionStatus("connecting");
    setSynchronizationRequest((request) => request + 1);
  }, [isLeavingRef]);

  const send = useCallback((message: ClientMessage) => {
    return (
      // 保存確認は読み取りのみ。snapshot適用中の既存本文回復でも必要。
      (synchronizedRef.current || message.type === "note:content-status") &&
      (clientRef.current?.send(message) ?? false)
    );
  }, []);

  return { connectionStatus, send, resynchronize };
}

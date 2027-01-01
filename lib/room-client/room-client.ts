// ルーム WebSocket クライアント。フレームワーク非依存の純粋なロジックで、
// React からは room-board.tsx（コンテナ）が useEffect で生成・破棄する。
//
// 再接続の考え方: 予期しない切断では指数バックオフで再接続する。
// 再接続後はサーバー（RoomDO）が snapshot を送ってくるため、クライアント側で
// 差分の取りこぼしを追跡する必要がない（復帰パスをサーバーの契約にしている）。
import {
  type ClientMessage,
  type ServerMessage,
  WS_CLOSE_AUTH_REQUIRED,
  WS_CLOSE_AUTH_REQUIRED_REASON,
  WS_CLOSE_LEFT_ROOM,
  WS_CLOSE_LEFT_ROOM_REASON,
  WS_CLOSE_REMOVED_FROM_ROOM_REASON,
  WS_CLOSE_ROOM_DISBANDED,
  WS_CLOSE_ROOM_DISBANDED_REASON,
} from "@/contracts/room-protocol";
import { parseServerMessage } from "@/contracts/server-messages";
import {
  EARLY_SOCKET_MAX_MESSAGES,
  EARLY_SOCKET_TTL_MS,
  takeDocumentRoomSocket,
} from "./document-room-socket";

const WEBSOCKET_OPEN = 1;

// 指数バックオフの上限。各試行を上限の50〜100%に分散する。
const DEFAULT_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000];

export type RoomSocketFactory = (url: string) => WebSocket;

// UI が接続状態を表示するための状態。
// - connecting / open: 通常
// - closed: 予期しない切断（再接続待ち）
// - auth-required: 認証期限切れ（再接続しない・同じタブで下書きを保護）
// - ended: 個人の退出など（再接続しない・ホームへ）
// - removed: ほかの参加者に外された（再接続しない・ホームへ）
// close() によるクライアント主導の終了では通知しない。
export type RoomConnectionStatus =
  "auth-required" | "connecting" | "open" | "closed" | "ended" | "removed";

export type RoomClientOptions = {
  url: string;
  // receivedAt は知らせが接続に届いた時刻（先に張った接続がためた分は、ためた時の時刻）。
  onMessage: (message: ServerMessage, receivedAt: number) => void;
  onStatusChange?: (status: RoomConnectionStatus) => void;
  webSocketFactory?: RoomSocketFactory;
  reconnectDelaysMs?: number[];
  random?: () => number;
};

export type RoomClient = {
  send(message: ClientMessage): boolean;
  close(): void;
};

function isLeftRoomClose(event: { code?: number; reason?: string }): boolean {
  return (
    event.code === WS_CLOSE_LEFT_ROOM ||
    event.reason === WS_CLOSE_LEFT_ROOM_REASON
  );
}

function isDisbandedClose(event: { code?: number; reason?: string }): boolean {
  return (
    event.code === WS_CLOSE_ROOM_DISBANDED ||
    event.reason === WS_CLOSE_ROOM_DISBANDED_REASON
  );
}

// 画面を移る前に張り始めた接続。移った先の画面の createRoomClient が、同じ URL なら引き継ぐ。
// 握手と最初の状態の受信を、画面の移動・描画と並べて進めるため。引き継がれなければ閉じる。
// ためる知らせが上限を超えたら古い状態として捨て、移った先の画面に張り直させる。
type EarlySocket = {
  url: string;
  socket: WebSocket;
  messages: Array<{ data: unknown; receivedAt: number }>;
  // 切れたときの知らせ。引き継いだ後、渡す前に切れた分を画面へ伝えるために残す。
  closed: CloseEvent | null;
  stopWaiting: () => void;
  release: () => void;
};
const earlySockets = new Map<string, EarlySocket>();

export function openRoomSocketEarly(
  url: string,
  factory: RoomSocketFactory = (target) => new WebSocket(target),
): void {
  // ブラウザの画面からだけ張る。
  if (typeof window === "undefined" || earlySockets.has(url)) return;
  if (!navigator.onLine) return;
  let socket: WebSocket;
  try {
    socket = factory(url);
  } catch {
    return;
  }
  holdEarlySocket(url, socket);
}

function holdEarlySocket(
  url: string,
  socket: WebSocket,
  received: EarlySocket["messages"] = [],
): void {
  const waiting = (): boolean => earlySockets.get(early.url) === early;
  const onMessage = (event: MessageEvent): void => {
    early.messages.push({ data: event.data, receivedAt: Date.now() });
    if (waiting() && early.messages.length > EARLY_SOCKET_MAX_MESSAGES)
      discard();
  };
  const onClose = (event: CloseEvent): void => {
    early.closed = event;
    if (waiting()) drop();
  };
  const early: EarlySocket = {
    url,
    socket,
    messages: received,
    closed: null,
    stopWaiting: () => {
      clearTimeout(timer);
      window.removeEventListener("offline", discard);
    },
    release: () => {
      early.stopWaiting();
      socket.removeEventListener("message", onMessage);
      socket.removeEventListener("close", onClose);
    },
  };
  function drop(): void {
    if (waiting()) earlySockets.delete(early.url);
    early.release();
  }
  // 引き継がれないまま時間が過ぎた・オフラインになった・ためすぎた接続は、閉じて捨てる。
  function discard(): void {
    drop();
    socket.close();
  }
  const timer = setTimeout(discard, EARLY_SOCKET_TTL_MS);
  window.addEventListener("offline", discard);
  socket.addEventListener("message", onMessage);
  socket.addEventListener("close", onClose);
  earlySockets.set(url, early);
}

// 作成と並べて張った接続（ルームの ID がまだ無い）を、できたルームの接続として引き継がせる。
// もう切れていれば何もせず、呼ぶ側が今までどおり張る。
export function renameEarlyRoomSocket(from: string, to: string): void {
  const early = earlySockets.get(from);
  if (!early) return;
  if (earlySockets.has(to)) {
    discardEarlyRoomSockets(from);
    return;
  }
  earlySockets.delete(from);
  early.url = to;
  earlySockets.set(to, early);
}

// HTML の script が張った接続を、画面を移る前に張った接続と同じ扱いに入れる。
function adoptDocumentSocket(): void {
  const opened = takeDocumentRoomSocket();
  if (!opened) return;
  if (earlySockets.has(opened.url)) opened.socket.close();
  else holdEarlySocket(opened.url, opened.socket, opened.messages);
}

// 先に張ったまま引き継がれていない接続を閉じて捨てる。url を渡せばその接続だけ。
// 移るのをやめたときと、本人が替わるとき（ログアウトなど）に呼ぶ。張った本人以外に引き継がせない。
export function discardEarlyRoomSockets(url?: string): void {
  adoptDocumentSocket();
  for (const [key, early] of [...earlySockets]) {
    if (url !== undefined && key !== url) continue;
    earlySockets.delete(key);
    early.release();
    early.socket.close();
  }
}

// 引き継ぐ側が release を呼ぶまで、届いた知らせを貯め続ける。
function takeEarlySocket(url: string): EarlySocket | null {
  adoptDocumentSocket();
  const early = earlySockets.get(url);
  if (!early) return null;
  earlySockets.delete(url);
  early.stopWaiting();
  // 引き継ぐ前に切れ始めていたら使わない。
  if (early.socket.readyState > WEBSOCKET_OPEN) {
    early.release();
    return null;
  }
  return early;
}

export function createRoomClient(options: RoomClientOptions): RoomClient {
  const factory: RoomSocketFactory =
    options.webSocketFactory ?? ((url) => new WebSocket(url));
  const delays = options.reconnectDelaysMs ?? DEFAULT_RECONNECT_DELAYS_MS;

  let socket: WebSocket | null = null;
  let closedByUser = false;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  let detachSocket: (() => void) | null = null;
  // 先に張った接続を引き継ぐのは、最初に張るときだけ。張り直しでは、ほかの画面のための接続を使わない。
  let firstConnect = true;
  const online = (): boolean =>
    typeof navigator === "undefined" || navigator.onLine;
  function clearReconnect(): void {
    if (reconnectTimer !== null) clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  function disposeSocket(): void {
    detachSocket?.();
    detachSocket = null;
    const previous = socket;
    socket = null;
    previous?.close();
  }
  function stop(): void {
    closedByUser = true;
    clearReconnect();
    if (typeof window !== "undefined") {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    }
    disposeSocket();
  }
  function handleOffline(): void {
    if (closedByUser) return;
    clearReconnect();
    disposeSocket();
    options.onStatusChange?.("closed");
  }
  function handleOnline(): void {
    if (closedByUser || !online() || (socket && socket.readyState < 2)) return;
    clearReconnect();
    connect();
  }
  function connect(): void {
    if (closedByUser || !online()) return;
    disposeSocket();
    const early = firstConnect ? takeEarlySocket(options.url) : null;
    firstConnect = false;
    const ws = early?.socket ?? factory(options.url);
    socket = ws;
    options.onStatusChange?.("connecting");
    let opened = ws.readyState === WEBSOCKET_OPEN;

    const onOpen = (): void => {
      if (closedByUser || socket !== ws) return;
      opened = true;
      reconnectAttempt = 0;
      options.onStatusChange?.("open");
    };

    const deliver = (data: unknown, receivedAt: number): void => {
      if (closedByUser || socket !== ws) return;
      const message = parseServerMessage(data);
      if (!message) {
        console.warn("解釈できないサーバーメッセージを無視しました:", data);
        return;
      }
      options.onMessage(message, receivedAt);
    };
    const onMessage = (event: MessageEvent): void =>
      deliver(event.data, Date.now());

    const onClose = (event: CloseEvent): void => {
      if (closedByUser || socket !== ws) {
        return;
      }
      if (
        event.code === WS_CLOSE_AUTH_REQUIRED ||
        event.reason === WS_CLOSE_AUTH_REQUIRED_REASON
      ) {
        stop();
        options.onStatusChange?.("auth-required");
        return;
      }
      if (isDisbandedClose(event)) {
        stop();
        options.onStatusChange?.("ended");
        return;
      }
      // 個人退出: 再接続せず ended。ほかの参加者に外されたときは removed。
      if (isLeftRoomClose(event)) {
        stop();
        options.onStatusChange?.(
          event.reason === WS_CLOSE_REMOVED_FROM_ROOM_REASON
            ? "removed"
            : "ended",
        );
        return;
      }
      // 先に張った接続は、画面が頼む前の試し。つながらなかったら、間を空けずにふつうの接続を張る。
      if (early && !opened && online()) {
        connect();
        return;
      }
      options.onStatusChange?.("closed");
      scheduleReconnect();
    };
    const listen = (): void => {
      ws.addEventListener("open", onOpen);
      ws.addEventListener("message", onMessage);
      ws.addEventListener("close", onClose);
      detachSocket = () => {
        ws.removeEventListener("open", onOpen);
        ws.removeEventListener("message", onMessage);
        ws.removeEventListener("close", onClose);
      };
    };
    if (!early) {
      listen();
      return;
    }
    // 先に張った接続の知らせは、この呼び出しの中では渡さない。画面の mount の途中で状態が届くと、
    // 後から走る初期化（未接続なら下ろす、など）に上書きされる。ふつうの接続と同じく次の順番で渡す。
    const handoff = setTimeout(() => {
      early.release();
      if (early.closed) {
        // 渡す前に切れた：届いていた分は古いので渡さず、切れたことだけを伝えて張り直しに任せる。
        detachSocket = null;
        onClose(early.closed);
        return;
      }
      listen();
      if (ws.readyState === WEBSOCKET_OPEN) onOpen();
      // 1 件ずつ届くふつうの接続と同じく、1 つの受け手の失敗で残りを落とさない。
      for (const { data, receivedAt } of early.messages) {
        try {
          deliver(data, receivedAt);
        } catch (error) {
          console.error(error);
        }
      }
    }, 0);
    detachSocket = () => {
      clearTimeout(handoff);
      early.release();
    };
  }

  function scheduleReconnect(): void {
    if (closedByUser || !online() || reconnectTimer !== null) return;
    const ceiling =
      delays[Math.min(reconnectAttempt, delays.length - 1)] ?? 1000;
    const random = Math.min(1, Math.max(0, (options.random ?? Math.random)()));
    const delay = Math.round(ceiling * (0.5 + random * 0.5));
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  if (typeof window !== "undefined") {
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
  }
  if (online()) connect();
  else options.onStatusChange?.("closed");

  return {
    send(message: ClientMessage): boolean {
      if (!socket || socket.readyState !== WEBSOCKET_OPEN) {
        console.warn("接続確立前のメッセージ送信を破棄しました:", message.type);
        return false;
      }
      try {
        socket.send(JSON.stringify(message));
        return true;
      } catch {
        return false;
      }
    },
    close(): void {
      stop();
    },
  };
}

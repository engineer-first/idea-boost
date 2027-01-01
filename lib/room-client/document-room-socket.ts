// ルームの画面を開き直したとき、JS の読み込みを待たずに接続を張り始めるための、HTML に入れる script。
// 張った接続は window に置き、room-client.ts の createRoomClient が同じ URL なら引き継ぐ。
// 引き継がれなければ、script 自身が時間で閉じる（JS が読み込めなかったときも残さない）。

export type DocumentRoomSocket = {
  url: string;
  socket: WebSocket;
  messages: Array<{ data: unknown; receivedAt: number }>;
  /** script が付けた受け手と期限を外す。接続は閉じない。 */
  release: () => void;
};

declare global {
  interface Window {
    __roomSocket?: DocumentRoomSocket;
  }
}

// 画面を移る前に張る接続（room-client.ts）と同じ期限・件数。
export const EARLY_SOCKET_TTL_MS = 15_000;
export const EARLY_SOCKET_MAX_MESSAGES = 1_000;

/** roomId は呼ぶ側が UUID だと確かめたもの。URL の作り方は roomWebSocketUrl と同じにする。 */
export function documentRoomSocketScript(
  roomId: string,
  base: string = process.env.NEXT_PUBLIC_API_WORKER_URL ?? "",
): string {
  // 文字列の中に「</script>」を作らせない。
  const literal = (value: string) =>
    JSON.stringify(value).replaceAll("<", "\\u003c");
  return `(function(){try{
if(!navigator.onLine)return;
var u=new URL(${literal(`/api/rooms/${roomId}/ws`)},${literal(base)}||location.origin);
u.protocol=u.protocol==="https:"?"wss:":"ws:";
var s=new WebSocket(u.toString()),m=[];
function add(e){m.push({data:e.data,receivedAt:Date.now()});if(m.length>${EARLY_SOCKET_MAX_MESSAGES})discard()}
function discard(){release();s.close()}
function release(){clearTimeout(t);removeEventListener("offline",discard);s.removeEventListener("message",add);if(window.__roomSocket===r)delete window.__roomSocket}
var t=setTimeout(discard,${EARLY_SOCKET_TTL_MS});
var r=window.__roomSocket={url:u.toString(),socket:s,messages:m,release:release};
s.addEventListener("message",add);addEventListener("offline",discard);
}catch(e){}})()`;
}

/** script が張った接続を、別の持ち主へ渡すために取り出す。 */
export function takeDocumentRoomSocket(): DocumentRoomSocket | null {
  if (typeof window === "undefined") return null;
  const opened = window.__roomSocket;
  if (!opened) return null;
  opened.release();
  return opened;
}

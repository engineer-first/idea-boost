import { proxyCompletedRooms } from "../../completed-rooms/proxy";

// 「自分の AI をつなぐ」ダイアログ。つなぐ先と、本人がつないだ AI を読む。
// 認証確認とWorkerへの転送は完了ルームの一覧と同じ経路を使う。
export async function GET(request: Request): Promise<Response> {
  return proxyCompletedRooms("/api/me/ai-connections", request.signal);
}

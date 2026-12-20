// 1 人で見るデモ（動画から来た人の「1人でデモを見る」）の控え。同じタブの中だけで引き継ぐ。
// 展示のデモ（/demo）と違い、名前・テーマ・開始待ちを挟まずに始め、見本も自動で入る。
// RoomDO から見ると展示のデモと同じルームで、違うのは作った本人の画面の進め方だけ。
import { type DemoThemeId, DemoThemeIdSchema } from "@/contracts/demo-room";

const REQUEST_KEY = "idea-boost:solo-demo-request";
const ROOM_KEY = "idea-boost:solo-demo-room";

// 保存できないブラウザでも、同じ画面の中の移動では届くように、そのときだけ手元に持つ。
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  memory.delete(key);
  try {
    sessionStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
}

/** 押した合図を残す。URL を開いただけの人やクローラーでは、ルームを作らないようにする。 */
export function requestSoloDemo(theme: DemoThemeId): void {
  write(REQUEST_KEY, theme);
}

export function peekSoloDemoRequest(): DemoThemeId | null {
  const saved = DemoThemeIdSchema.safeParse(read(REQUEST_KEY));
  return saved.success ? saved.data : null;
}

/** 合図を受け取って消す。ブラウザの戻るや再読み込みで、もう 1 つ作らないようにする。 */
export function takeSoloDemoRequest(): DemoThemeId | null {
  const theme = peekSoloDemoRequest();
  memory.delete(REQUEST_KEY);
  try {
    sessionStorage.removeItem(REQUEST_KEY);
  } catch {
    // 保存できないブラウザには、もともと残っていない。
  }
  return theme;
}

export function rememberSoloDemoRoom(roomId: string): void {
  write(ROOM_KEY, roomId);
}

export function isSoloDemo(roomId: string): boolean {
  return read(ROOM_KEY) === roomId;
}

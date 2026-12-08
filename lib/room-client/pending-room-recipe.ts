import {
  type RoomStartChoice,
  RoomStartChoiceSchema,
} from "@/contracts/room-recipes";

// 部屋を作る画面で選んだ流れの見本（またはフリーボード）を、作った部屋の開始待ちへ渡す控え。
// 作った本人のタブだけが開始待ちで 1 回当てる。使えないストレージでは見本なし（既定の流れ）になる。
const keyOf = (roomId: string) => `idea-boost:room-recipe:${roomId}`;

export function savePendingRoomRecipe(
  roomId: string,
  recipeId: RoomStartChoice,
): void {
  try {
    sessionStorage.setItem(keyOf(roomId), recipeId);
  } catch {
    // 控えられなくても部屋は作れる。開始待ちで手で変えられる。
  }
}

// 控えを残したまま読む。当てられる状態になるまで待つかを決めるのに使う。
export function peekPendingRoomRecipe(roomId: string): RoomStartChoice | null {
  try {
    const parsed = RoomStartChoiceSchema.safeParse(
      sessionStorage.getItem(keyOf(roomId)),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function takePendingRoomRecipe(roomId: string): RoomStartChoice | null {
  const recipeId = peekPendingRoomRecipe(roomId);
  try {
    sessionStorage.removeItem(keyOf(roomId));
  } catch {
    // 消せなくても、この部屋で当てるのは 1 回だけ（呼び出し側が覚えている）。
  }
  return recipeId;
}

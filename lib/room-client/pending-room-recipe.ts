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

export function takePendingRoomRecipe(roomId: string): RoomStartChoice | null {
  try {
    const saved = sessionStorage.getItem(keyOf(roomId));
    if (saved === null) return null;
    sessionStorage.removeItem(keyOf(roomId));
    const parsed = RoomStartChoiceSchema.safeParse(saved);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

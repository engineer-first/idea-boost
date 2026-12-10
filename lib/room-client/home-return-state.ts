// ホームで開いた「自分でカスタマイズ」・選んだプリセット・スクロール位置の控え。
// 「自分でカスタム」の画面などへ移って戻ったとき（リンクでもブラウザの戻るでも）、元のまま見せる。
// 同じタブの中だけで引き継ぎ、ルームを作ったら消す。使えないストレージでは引き継がない。
import {
  type RoomStartChoice,
  RoomStartChoiceSchema,
} from "@/contracts/room-recipes";

const KEY = "idea-boost:home-return";

export type HomeReturnState = {
  customizeOpen?: boolean;
  choice?: RoomStartChoice;
  scrollTop?: number;
};

export function readHomeReturnState(): HomeReturnState {
  let raw: unknown;
  try {
    raw = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
  if (typeof raw !== "object" || raw === null) return {};
  const record = raw as Record<string, unknown>;
  const state: HomeReturnState = {};
  if (typeof record.customizeOpen === "boolean")
    state.customizeOpen = record.customizeOpen;
  const choice = RoomStartChoiceSchema.safeParse(record.choice);
  if (choice.success) state.choice = choice.data;
  if (
    typeof record.scrollTop === "number" &&
    Number.isFinite(record.scrollTop) &&
    record.scrollTop >= 0
  )
    state.scrollTop = record.scrollTop;
  return state;
}

export function saveHomeReturnState(patch: HomeReturnState): void {
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ ...readHomeReturnState(), ...patch }),
    );
  } catch {
    // 残せなくても、ホームは初めの状態で使える。
  }
}

export function clearHomeReturnState(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // 消せないストレージには、もともと残っていない。
  }
}

import { z } from "zod";
import { DemoThemeIdSchema } from "@/contracts/demo-room";
import { RoomStartChoiceSchema } from "@/contracts/room-recipes";
import { RoomSetupSchema } from "@/contracts/room-setup";
import type { RoomStartChoice } from "@/contracts/room-start-choice";
import { rememberSoloDemoRoom } from "./solo-demo";

// 控える中身。プリセットはその ID、自分で組み立てた流れは設定一式。
const CustomRoomStartSchema = z.strictObject({
  kind: z.literal("custom"),
  setup: RoomSetupSchema,
});
export type CustomRoomStart = z.infer<typeof CustomRoomStartSchema>;
// 展示のデモ。見本のテーマだけを控え、設定は RoomDO がまとめて入れる。
const DemoRoomStartSchema = z.strictObject({
  kind: z.literal("demo"),
  theme: DemoThemeIdSchema,
  // 1 人で見るデモ。作った本人のタブが、開始待ちを挟まず見本を自動で入れて進める。
  solo: z.literal(true).optional(),
});
export type DemoRoomStart = z.infer<typeof DemoRoomStartSchema>;
export type PendingRoomStart =
  RoomStartChoice | CustomRoomStart | DemoRoomStart;

// 作成のフォームに載った、組み立てた流れの設定一式（JSON）を読む。形が合わなければ null。
export function parseCustomRoomStart(value: unknown): CustomRoomStart | null {
  if (typeof value !== "string") return null;
  try {
    const setup = RoomSetupSchema.safeParse(JSON.parse(value));
    return setup.success ? { kind: "custom", setup: setup.data } : null;
  } catch {
    return null;
  }
}

function parsePendingRoomStart(saved: string | null): PendingRoomStart | null {
  if (saved === null) return null;
  const choice = RoomStartChoiceSchema.safeParse(saved);
  if (choice.success) return choice.data;
  try {
    const start = z
      .discriminatedUnion("kind", [CustomRoomStartSchema, DemoRoomStartSchema])
      .safeParse(JSON.parse(saved));
    return start.success ? start.data : null;
  } catch {
    return null;
  }
}

// 部屋を作る画面で選んだ流れの見本（またはフリーボード）を、作った部屋の開始待ちへ渡す控え。
// 作った本人のタブだけが開始待ちで 1 回当てる。使えないストレージでは見本なし（既定の流れ）になる。
const keyOf = (roomId: string) => `idea-boost:room-recipe:${roomId}`;

export function savePendingRoomRecipe(
  roomId: string,
  start: PendingRoomStart,
): void {
  if (typeof start === "object" && start.kind === "demo" && start.solo)
    rememberSoloDemoRoom(roomId);
  try {
    sessionStorage.setItem(
      keyOf(roomId),
      typeof start === "string" ? start : JSON.stringify(start),
    );
  } catch {
    // 控えられなくても部屋は作れる。開始待ちで手で変えられる。
  }
}

// 控えを残したまま読む。当てられる状態になるまで待つかを決めるのに使う。
export function peekPendingRoomRecipe(roomId: string): PendingRoomStart | null {
  try {
    return parsePendingRoomStart(sessionStorage.getItem(keyOf(roomId)));
  } catch {
    return null;
  }
}

// マインドマップで作った部屋の、「始まったらテーマを真ん中の付箋に置く」控え。作った本人のタブが
// 開始待ちで残し、フリーボードが始まった板で 1 回だけ使う。使えないストレージでは置かない（手で書ける）。
const centerKeyOf = (roomId: string) => `idea-boost:mind-map-center:${roomId}`;

export function savePendingMindMapCenter(roomId: string): void {
  try {
    sessionStorage.setItem(centerKeyOf(roomId), "1");
  } catch {
    // 控えられなくても、真ん中の付箋は手で書ける。
  }
}

export function peekPendingMindMapCenter(roomId: string): boolean {
  try {
    return sessionStorage.getItem(centerKeyOf(roomId)) === "1";
  } catch {
    return false;
  }
}

export function takePendingMindMapCenter(roomId: string): boolean {
  const pending = peekPendingMindMapCenter(roomId);
  try {
    sessionStorage.removeItem(centerKeyOf(roomId));
  } catch {
    // 消せなくても、使う側が 1 回だけにする。
  }
  return pending;
}

export function takePendingRoomRecipe(roomId: string): PendingRoomStart | null {
  const recipeId = peekPendingRoomRecipe(roomId);
  try {
    sessionStorage.removeItem(keyOf(roomId));
  } catch {
    // 消せなくても、この部屋で当てるのは 1 回だけ（呼び出し側が覚えている）。
  }
  return recipeId;
}

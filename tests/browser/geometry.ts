import type { Locator } from "playwright";

// 画面上の位置と大きさ（boundingBox の形）。
export type Box = { x: number; y: number; width: number; height: number };

/** 表示されるのを待って、要素の位置と大きさを返す。取れなければ失敗させる。 */
export async function boxOf(target: Locator): Promise<Box> {
  await target.waitFor();
  const found = await target.boundingBox();
  if (!found) throw new Error(`${target} の位置が取れません`);
  return found;
}

/** 2 つの矩形が少しでも重なるか（辺が接するだけなら重ならない）。 */
export function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

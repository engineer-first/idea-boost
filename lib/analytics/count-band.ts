/** 人数などの数を帯で送る。数そのものは送らず、定時まとめで分けられる粗さにする。 */
export type CountBand = "0" | "1" | "2" | "3-4" | "5-8" | "9-plus";

export function countBand(count: number): CountBand {
  if (count <= 0) return "0";
  if (count === 1) return "1";
  if (count === 2) return "2";
  if (count <= 4) return "3-4";
  if (count <= 8) return "5-8";
  return "9-plus";
}

/** 選んだ物・置いた画面の数を、1 つか・少しか・たくさんかの帯で送る。 */
export type PickBand = "0" | "1" | "2-4" | "5-plus";

export function pickBand(count: number): PickBand {
  if (count <= 0) return "0";
  if (count === 1) return "1";
  if (count <= 4) return "2-4";
  return "5-plus";
}

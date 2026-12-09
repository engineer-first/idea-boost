// 前のルームから抜けて別のルームへ入ったときの案内。抜けた所で控え、入った先で 1 回だけ文言を返す。
// 案内は入った先の画面の中（上の欄）に出す。
"use client";

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

type Departure = { operationId: string; names: string[] };
const pending = new Map<string, Departure>();
const delivered = new Set<string>();
export const lifecycleNotify = {
  rememberDeparture(
    roomId: string,
    operationId: string | undefined,
    names: string[] = [],
  ): void {
    if (!operationId || !names.length) return;
    const departure = { operationId, names };
    pending.set(roomId, departure);
    try {
      sessionStorage.setItem(
        `room-departure:${roomId}`,
        JSON.stringify(departure),
      );
    } catch {
      /* 画面内の控えを使う。 */
    }
  },
  // t は app.notifications の翻訳。文言は messages/ に置き、ここには持たない。
  // 出す案内が無いとき（抜けたルームが無い・もう出した）は null。
  arrived(roomId: string, t: Translate): string | null {
    let departure = pending.get(roomId);
    try {
      const raw = sessionStorage.getItem(`room-departure:${roomId}`);
      if (raw) {
        const value: unknown = JSON.parse(raw);
        if (
          typeof value === "object" &&
          value !== null &&
          "operationId" in value &&
          typeof value.operationId === "string" &&
          "names" in value &&
          Array.isArray(value.names) &&
          value.names.every((name) => typeof name === "string")
        )
          departure = { operationId: value.operationId, names: value.names };
      }
      sessionStorage.removeItem(`room-departure:${roomId}`);
    } catch {
      /* 画面内の控えを使う。 */
    }
    pending.delete(roomId);
    if (!departure?.names.length || delivered.has(departure.operationId))
      return null;
    try {
      if (
        sessionStorage.getItem(`room-departure-shown:${departure.operationId}`)
      )
        return null;
      sessionStorage.setItem(
        `room-departure-shown:${departure.operationId}`,
        "1",
      );
    } catch {
      /* 同じ画面内では重複させない。 */
    }
    delivered.add(departure.operationId);
    const [first, ...rest] = departure.names;
    return rest.length
      ? t("leftRoomsWithOthers", { name: first, count: rest.length })
      : t("leftRoom", { name: first });
  },
};

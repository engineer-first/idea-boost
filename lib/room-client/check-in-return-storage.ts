// カレンダーの予定から成果へ戻ってきた印。成果を開くと盤面へ移るので、URL の印をこのタブに預け、
// 盤面で「次の一歩と検証の道具」を開くときに 1 度だけ読む。認可には使わない。本文は保存しない。
import { z } from "zod";

const CHECK_IN_RETURN_KEY = "idea-boost:check-in-return";
const OriginSchema = z.guid();

export function rememberCheckInReturn(originRoomId: string): void {
  const origin = OriginSchema.safeParse(originRoomId);
  if (!origin.success) return;
  try {
    sessionStorage.setItem(CHECK_IN_RETURN_KEY, origin.data);
  } catch {
    /* 保存できなくても、盤面には入れる。 */
  }
}

/** 同じ成果の印があれば消して true。 */
export function consumeCheckInReturn(originRoomId: string): boolean {
  try {
    if (sessionStorage.getItem(CHECK_IN_RETURN_KEY) !== originRoomId)
      return false;
    sessionStorage.removeItem(CHECK_IN_RETURN_KEY);
    return true;
  } catch {
    return false;
  }
}

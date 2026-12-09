"use client";

import { createContext } from "react";

// 入室を確認した後のロビー→盤面だけで使う署名済み継続情報。
export const RoomAdmissionContext = createContext<string | undefined>(
  undefined,
);

// 前のルームから抜けて入ったときの案内。入った先の画面（開始待ち・ボード）が上の欄に出す。
export type RoomArrival = { message: string; onDismiss: () => void };
export const RoomArrivalContext = createContext<RoomArrival | null>(null);

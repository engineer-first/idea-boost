"use client";

import { createContext, useContext } from "react";

// デモの帯に、次に押すボタンが出ているか。出ている間は、同じ働きをする盤面の側の
// ボタン（次のステップへの矢印・完了）を無彩色にし、いちばん強いボタンを 1 つにする。
export const DemoLeadsNextContext = createContext(false);

export function useDemoLeadsNext(): boolean {
  return useContext(DemoLeadsNextContext);
}

"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { RoomStartChoice } from "@/contracts/room-start-choice";
import {
  readHomeReturnState,
  saveHomeReturnState,
} from "@/lib/room-client/home-return-state";
import {
  ROOM_START_DEFAULT,
  RoomStartChoiceContext,
} from "../logic/room-start-choice";

// ホームのルームを作成の欄と、右のできあがりの例（付箋の絵）を囲み、選んだ流れを分け合う。
// 選んだ流れはタブの控えに残し、「自分でカスタム」の画面などから戻ったとき元のまま見せる。
export function RoomStartChoiceProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] =
    useState<RoomStartChoice>(ROOM_START_DEFAULT);
  // 控えはサーバーの描画に無いので、描画の後に読む。
  useEffect(() => {
    const saved = readHomeReturnState().choice;
    if (saved) setChoiceState(saved);
  }, []);
  const value = useMemo(
    () => ({
      choice,
      setChoice: (next: RoomStartChoice) => {
        setChoiceState(next);
        saveHomeReturnState({ choice: next });
      },
    }),
    [choice],
  );
  return (
    <RoomStartChoiceContext.Provider value={value}>
      {children}
    </RoomStartChoiceContext.Provider>
  );
}

"use client";

import { type ReactNode, useMemo, useState } from "react";
import type { RoomStartChoice } from "@/contracts/room-recipes";
import {
  ROOM_START_DEFAULT,
  RoomStartChoiceContext,
} from "../logic/room-start-choice";

// ホームのルームを作成の欄と、右のできあがりの例（付箋の絵）を囲み、選んだ流れを分け合う。
export function RoomStartChoiceProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<RoomStartChoice>(ROOM_START_DEFAULT);
  const value = useMemo(() => ({ choice, setChoice }), [choice]);
  return (
    <RoomStartChoiceContext.Provider value={value}>
      {children}
    </RoomStartChoiceContext.Provider>
  );
}

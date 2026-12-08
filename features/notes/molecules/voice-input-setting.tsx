"use client";

import { createContext, type ReactNode, useContext } from "react";

// 環境ごとの設定（VOICE_INPUT）で、マイ付箋の入力欄にマイクのボタンを出すか。
// ルームの画面で 1 回だけ渡し、盤面の部品を順に通さずに入力欄で読む。既定は出さない。
const VoiceInputSettingContext = createContext(false);

export function VoiceInputSettingProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <VoiceInputSettingContext value={enabled}>
      {children}
    </VoiceInputSettingContext>
  );
}

export function useVoiceInputSetting(): boolean {
  return useContext(VoiceInputSettingContext);
}

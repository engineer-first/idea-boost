"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";

export type VoiceInputSetting = {
  /** 環境ごとの設定（VOICE_INPUT）で、マイ付箋の入力欄にマイクのボタンを出すか。 */
  enabled: boolean;
  /** 声を文字にするサーバーの道。null の環境では、端末内の認識だけを使う。 */
  endpoint: string | null;
};

// ルームの画面で 1 回だけ渡し、盤面の部品を順に通さずに入力欄で読む。既定は出さない。
const VoiceInputSettingContext = createContext<VoiceInputSetting>({
  enabled: false,
  endpoint: null,
});

export function VoiceInputSettingProvider({
  enabled,
  endpoint = null,
  children,
}: {
  enabled: boolean;
  endpoint?: string | null;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ enabled, endpoint }), [enabled, endpoint]);
  return (
    <VoiceInputSettingContext value={value}>
      {children}
    </VoiceInputSettingContext>
  );
}

export function useVoiceInputSetting(): VoiceInputSetting {
  return useContext(VoiceInputSettingContext);
}

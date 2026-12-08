"use client";

import { useLocale } from "next-intl";
import { useVoiceInput } from "../logic/use-voice-input";
import { VoiceInputButton } from "./voice-input-button";

// 画面の言語ごとに、聞く言語。無い言語は既定（日本語）で聞く。
const SPEECH_LANG: Record<string, string> = { ja: "ja-JP", en: "en-US" };

export type VoiceInputControlProps = {
  /** 確定した文。入力欄に足すだけで、付箋にはしない。 */
  onText: (text: string) => void;
  /** 押したあと、入力欄へ書く場所を戻す。 */
  onPressed?: () => void;
  disabled: boolean;
  className?: string;
};

// マイ付箋の入力欄のマイク。初回表示の JS に含めないよう、入力欄から遅れて読み込む。
// 端末内で画面の言語を認識できないブラウザでは何も出さない。
export function VoiceInputControl({
  onText,
  onPressed,
  disabled,
  className,
}: VoiceInputControlProps) {
  const locale = useLocale();
  const voice = useVoiceInput({
    enabled: true,
    lang: SPEECH_LANG[locale],
    onText,
  });
  if (voice.status === "unsupported" || voice.status === "checking")
    return null;
  return (
    <VoiceInputButton
      status={voice.status}
      error={voice.error}
      // 準備中・聞いている間は、入力欄が使えなくなっても取り消し・止められるようにする。
      disabled={voice.status === "idle" && disabled}
      onToggle={() => {
        void voice.toggle();
        onPressed?.();
      }}
      className={className}
    />
  );
}

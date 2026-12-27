"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { useServerVoiceInput } from "../logic/use-server-voice-input";
import { useVoiceInput } from "../logic/use-voice-input";
import { canUseMicrophone } from "../logic/voice-microphone";
import {
  acceptVoiceSending,
  hasAcceptedVoiceSending,
} from "../logic/voice-sending-notice";
import { speechLangFor } from "../logic/voice-text";
import { VoiceInputButton } from "./voice-input-button";

export type VoiceInputControlProps = {
  /** 声を文字にするサーバーの道。null なら端末内の認識だけを使う。 */
  endpoint?: string | null;
  /** 確定した文。入力欄に足すだけで、付箋にはしない。 */
  onText: (text: string) => void;
  /** まだ確定していない文。欄の続きに薄く見せる。 */
  onInterim?: (text: string) => void;
  /** 押したあと、入力欄へ書く場所を戻す。 */
  onPressed?: () => void;
  disabled: boolean;
  className?: string;
};

// マイ付箋の入力欄のマイク。初回表示の JS に含めないよう、入力欄から遅れて読み込む。
// 端末の中で文字にできるブラウザ（認識データを持つ PC の Chrome）では端末の中だけで聞く。
// 話しながら文字が出て、声を送らず、枠も使わない。それ以外はサーバーの Whisper で文字にする。
export function VoiceInputControl({
  endpoint = null,
  onText,
  onInterim,
  onPressed,
  disabled,
  className,
}: VoiceInputControlProps) {
  const t = useTranslations("app.boardPrivateNotes.voice");
  const lang = speechLangFor(useLocale());
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const closedByEscape = useRef(false);
  const [limited, setLimited] = useState(false);
  const [lastUsed, setLastUsed] = useState<"device" | "server">("device");
  const [canSend] = useState(() => endpoint !== null && canUseMicrophone());
  const device = useVoiceInput({ enabled: true, lang, onText, onInterim });
  const onLevel = useCallback((level: number) => {
    buttonRef.current?.style.setProperty("--voice-level", level.toFixed(2));
  }, []);
  const server = useServerVoiceInput({
    endpoint: canSend ? endpoint : null,
    lang,
    onText,
    onInterim,
    onLevel,
    onLimit: () => setLimited(true),
  });

  const deviceStatus =
    device.status === "unsupported" || device.status === "checking"
      ? null
      : device.status;
  // 端末の中で聞けるか分かるまでは出さない。その間に押すと、送らなくてよい声を送ってしまう。
  if (device.status === "checking" || (!canSend && deviceStatus === null))
    return null;

  const deviceActive = deviceStatus !== null && deviceStatus !== "idle";
  const serverActive = server.status !== "idle";
  const prefersDevice =
    deviceStatus !== null && (!canSend || limited || device.ready);
  const usesDevice = deviceActive || (!serverActive && prefersDevice);

  const startServer = () => {
    // 次からは端末の中で聞けるよう、取れるブラウザでは認識データを取っておく。
    if (deviceStatus !== null) device.prepare();
    setLastUsed("server");
    void server.toggle();
  };
  const press = () => {
    if (usesDevice) {
      setLastUsed("device");
      void device.toggle();
    } else if (!serverActive && !hasAcceptedVoiceSending()) {
      setAsking(true);
      return;
    } else startServer();
    onPressed?.();
  };

  return (
    <Popover open={asking} onOpenChange={setAsking}>
      <PopoverAnchor asChild>
        <div className={className}>
          <VoiceInputButton
            ref={buttonRef}
            status={usesDevice && deviceStatus ? deviceStatus : server.status}
            // 使った側の失敗を、次に押すまで見せる。
            error={lastUsed === "device" ? device.error : server.error}
            // 上限に達しても端末の中で聞けるなら、もう一度押せば続けられる。
            canRetryOnLimit={deviceStatus !== null}
            sendsVoice={!usesDevice}
            // 準備中・聞いている間は、入力欄が使えなくなっても取り消し・止められるようにする。
            disabled={!deviceActive && !serverActive && disabled}
            onToggle={press}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        aria-label={t("label")}
        className="w-64 space-y-3 text-sm"
        onEscapeKeyDown={() => {
          closedByEscape.current = true;
        }}
        // 戻すのは Esc で閉じたときだけ。「はじめる」は入力欄へ移り、外を押したら押した先を奪わない。
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (closedByEscape.current) buttonRef.current?.focus();
          closedByEscape.current = false;
        }}
      >
        <p>{t("sendingNotice")}</p>
        <Button
          size="sm"
          className="w-full"
          onClick={() => {
            acceptVoiceSending();
            setAsking(false);
            startServer();
            onPressed?.();
          }}
        >
          {t("sendingAccept")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

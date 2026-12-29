"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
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

/** 声を送る前の確認の吹き出しが、出た・はじめた・閉じたを数える。 */
function captureNotice(action: "open" | "start" | "close") {
  void captureAnalyticsEvent("voice_input_notice", { action });
}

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
  // 確認が出ているか。Esc で閉じると、フォーカスが戻るときにも閉じる知らせが来るので、数えるのは最初の 1 回だけにする。
  const noticeOpenRef = useRef(false);
  const [limited, setLimited] = useState(false);
  const [lastUsed, setLastUsed] = useState<"device" | "server">("device");
  const [canSend] = useState(() => endpoint !== null && canUseMicrophone());
  const device = useVoiceInput({ enabled: true, lang, onText, onInterim });
  // 認識データが端末にあるかを確かめている間か。続けて押しても二重に始めない。
  const choosingRef = useRef(false);
  const unmountedRef = useRef(false);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);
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
  // 送れなかった声があれば、端末の中で聞けるようになっても、先にサーバーへ送り直す。
  const prefersDevice =
    deviceStatus !== null &&
    (!canSend || limited || (device.ready && !server.hasUnsent));
  const usesDevice = deviceActive || (!serverActive && prefersDevice);

  const startDevice = () => {
    setLastUsed("device");
    void device.toggle();
    onPressed?.();
  };
  const toggleServer = () => {
    setLastUsed("server");
    void server.toggle();
    onPressed?.();
  };
  // 声を送る前に、端末の中で聞けないかを確かめる。端末の中の認識が無いブラウザでは待たない
  // （Safari は、押した操作の中でマイクを開き始める必要がある）。
  const start = async (accepted: boolean) => {
    if (choosingRef.current) return;
    if (deviceStatus !== null) {
      choosingRef.current = true;
      const installed = await device.prepare();
      choosingRef.current = false;
      if (unmountedRef.current || disabledRef.current) return;
      if (installed) return startDevice();
    }
    if (accepted) toggleServer();
    else {
      setAsking(true);
      // 出ている間に押し直したときは、閉じる知らせより先にここへ来る。出た数を増やさない。
      if (!noticeOpenRef.current) captureNotice("open");
      noticeOpenRef.current = true;
    }
  };
  const press = () => {
    if (usesDevice) startDevice();
    else if (serverActive || server.hasUnsent) toggleServer();
    else void start(hasAcceptedVoiceSending());
  };

  return (
    <Popover
      open={asking}
      onOpenChange={(open) => {
        setAsking(open);
        // 「はじめる」はここを通らない。Esc か外を押して閉じたときだけ来る。
        if (open || !noticeOpenRef.current) return;
        noticeOpenRef.current = false;
        captureNotice("close");
      }}
    >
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
        // 戻すのは Esc で閉じたときだけ。消える動きの後に戻すと、その間に移った先から奪うので、すぐ戻す。
        onEscapeKeyDown={() => buttonRef.current?.focus()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <p>{t("sendingNotice")}</p>
        <Button
          size="sm"
          className="w-full"
          onClick={() => {
            acceptVoiceSending();
            noticeOpenRef.current = false;
            captureNotice("start");
            setAsking(false);
            void start(true);
          }}
        >
          {t("sendingAccept")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

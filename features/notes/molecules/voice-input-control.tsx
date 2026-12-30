"use client";

import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerVoiceInput } from "../logic/use-server-voice-input";
import { useVoiceInput } from "../logic/use-voice-input";
import { canUseMicrophone } from "../logic/voice-microphone";
import {
  hasNoticedVoiceSending,
  rememberVoiceSendingNotice,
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

/** 声を送る知らせを、聞き始めてから残す長さ。 */
const SENDING_NOTICE_MS = 3_000;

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
  const lang = speechLangFor(useLocale());
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [showsNotice, setShowsNotice] = useState(false);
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
  // 声を送る知らせは、マイクの許可を待つ間から出し、聞き始めて 3 秒で消す。
  // 3 秒出したときだけ、伝えたと記録する。その前に終わったら、次に押したときにまた出す。
  const heard = server.status === "listening" || server.status === "finishing";
  // 失敗の文が出たら、知らせは引っ込める。聞いている間に前の声が失敗しただけなら残す。
  const ended =
    server.status === "idle" ||
    (server.status === "finishing" && server.error !== null);
  useEffect(() => {
    if (!showsNotice) return;
    if (ended) setShowsNotice(false);
    if (ended || !heard) return;
    const timer = setTimeout(() => {
      rememberVoiceSendingNotice();
      setShowsNotice(false);
    }, SENDING_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [showsNotice, heard, ended]);

  const deviceStatus =
    device.status === "unsupported" || device.status === "checking"
      ? null
      : device.status;
  // 端末の中で聞けるか分かるまでは出さない。その間に押すと、送らなくてよい声を送ってしまう。
  if (device.status === "checking" || (!canSend && deviceStatus === null))
    return null;

  const deviceActive = deviceStatus !== null && deviceStatus !== "idle";
  const serverActive = server.status !== "idle";
  // 送れなかった声があれば、端末の中で聞けるときも、先にサーバーへ送り直す。
  const prefersDevice =
    deviceStatus !== null &&
    (!canSend || ((limited || device.ready) && !server.hasUnsent));
  const usesDevice = deviceActive || (!serverActive && prefersDevice);

  const startDevice = () => {
    setLastUsed("device");
    void device.toggle();
    onPressed?.();
  };
  const toggleServer = () => {
    setLastUsed("server");
    // 押したときに出すので、最初の声を送るより先に見えている。
    if (server.status === "idle" || server.status === "finishing")
      setShowsNotice(!hasNoticedVoiceSending());
    void server.toggle();
    onPressed?.();
  };
  // 声を送る前に、端末の中で聞けないかを確かめる。端末の中の認識が無いブラウザでは待たない
  // （Safari は、押した操作の中でマイクを開き始める必要がある）。
  const start = async () => {
    if (choosingRef.current) return;
    if (deviceStatus !== null) {
      choosingRef.current = true;
      const installed = await device.prepare();
      choosingRef.current = false;
      if (unmountedRef.current || disabledRef.current) return;
      if (installed) return startDevice();
    }
    toggleServer();
  };
  const press = () => {
    if (usesDevice) startDevice();
    else if (serverActive || server.hasUnsent) toggleServer();
    else void start();
  };

  return (
    <VoiceInputButton
      ref={buttonRef}
      className={className}
      status={usesDevice && deviceStatus ? deviceStatus : server.status}
      // 使った側の失敗を、次に押すまで見せる。
      error={lastUsed === "device" ? device.error : server.error}
      // 上限に達しても端末の中で聞けるなら、もう一度押せば続けられる。
      canRetryOnLimit={deviceStatus !== null}
      sendsVoice={!usesDevice}
      showSendingNotice={showsNotice}
      // 準備中・聞いている間は、入力欄が使えなくなっても取り消し・止められるようにする。
      disabled={!deviceActive && !serverActive && disabled}
      onToggle={press}
    />
  );
}

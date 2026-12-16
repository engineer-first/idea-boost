"use client";

import { CircleAlert, Volume1, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type { TimerSoundControls } from "../logic/use-room-timer-sounds";

export function TimerSoundControl({
  enabled,
  playbackBlocked,
  onEnable,
  onMute,
}: Omit<TimerSoundControls, "volume" | "onVolumeChange">) {
  const t = useTranslations("app.boardTimerSound");
  const errorId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLFieldSetElement>(null);
  const [noticeOpen, setNoticeOpen] = useState(playbackBlocked);
  const playbackMessage = t("playbackError");
  const title = playbackBlocked
    ? t("retryTitle")
    : t(enabled ? "enabledTitle" : "disabledTitle");

  useEffect(() => {
    setNoticeOpen(playbackBlocked);
  }, [playbackBlocked]);

  useEffect(() => {
    const notice = noticeRef.current;
    if (!notice || !playbackBlocked || !noticeOpen) return;
    // top layerに表示しつつDOMはタイマー内に保ち、重なりと外側クリック消費を避ける。
    notice.showPopover?.();
    const position = () => {
      const toggle = toggleRef.current;
      if (!toggle) return;
      const bounds = toggle.getBoundingClientRect();
      notice.style.left = `${Math.min(
        Math.max(8, bounds.right - notice.offsetWidth),
        Math.max(8, window.innerWidth - notice.offsetWidth - 8),
      )}px`;
      notice.style.top = `${Math.min(
        bounds.bottom + 8,
        Math.max(8, window.innerHeight - notice.offsetHeight - 8),
      )}px`;
    };
    position();
    window.addEventListener("resize", position);
    return () => {
      notice.hidePopover?.();
      window.removeEventListener("resize", position);
    };
  }, [noticeOpen, playbackBlocked]);

  return (
    <>
      <Hint label={title}>
        <Button
          ref={toggleRef}
          type="button"
          data-testid="timer-sound-toggle"
          aria-label={t("label")}
          aria-pressed={enabled}
          aria-describedby={playbackBlocked ? errorId : undefined}
          variant="outline"
          size="icon"
          className="board-hud absolute top-1/2 right-1 z-10 size-8 -translate-y-1/2 p-0 transition-none active:not-aria-[haspopup]:-translate-y-1/2"
          onClick={() => {
            if (enabled) {
              onMute();
            } else {
              if (playbackBlocked) setNoticeOpen(true);
              void onEnable();
            }
          }}
        >
          {enabled ? (
            <Volume2 aria-hidden="true" />
          ) : (
            <VolumeX aria-hidden="true" />
          )}
          {playbackBlocked && (
            <CircleAlert
              aria-hidden="true"
              className="absolute -top-1 -right-1 size-3 rounded-full bg-background text-warning"
            />
          )}
        </Button>
      </Hint>
      {playbackBlocked && (
        <span id={errorId} role="status" className="sr-only">
          {playbackMessage}
        </span>
      )}
      <fieldset
        ref={noticeRef}
        popover="manual"
        hidden={!playbackBlocked || !noticeOpen}
        style={{ display: playbackBlocked && noticeOpen ? "block" : "none" }}
        aria-label={t("errorLabel")}
        className="board-hud fixed inset-auto z-50 m-0 w-64 max-w-[calc(100vw-2rem)] space-y-2 rounded-xl border bg-background p-3 text-base leading-relaxed text-foreground shadow-tool"
      >
        <p>{playbackMessage}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setNoticeOpen(false);
            toggleRef.current?.focus();
          }}
        >
          {t("dismiss")}
        </Button>
      </fieldset>
    </>
  );
}

// 通知音の大きさ。この端末に保存し、動かすと選んだ大きさで短く鳴る（use-room-timer-sounds）。
export function TimerSoundVolume({
  volume,
  onVolumeChange,
}: Pick<TimerSoundControls, "volume" | "onVolumeChange">) {
  const t = useTranslations("app.boardTimerSound");
  const percent = Math.round(volume * 100);
  return (
    <div className="flex h-8 items-center gap-2 px-2 text-muted-foreground">
      <Volume1 aria-hidden="true" className="size-4 shrink-0" />
      <input
        type="range"
        aria-label={t("volume")}
        aria-valuetext={`${percent}%`}
        min={0}
        max={100}
        step={10}
        value={percent}
        className="h-6 min-w-0 flex-1 cursor-pointer accent-primary"
        onChange={(event) => onVolumeChange(Number(event.target.value) / 100)}
      />
      <Volume2 aria-hidden="true" className="size-4 shrink-0" />
    </div>
  );
}

"use client";

import { Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Hint } from "@/components/ui/tooltip";
import { getRoomTimerDisplay } from "../logic/room-timer-display";
import { usePhoneTopRow } from "../logic/use-phone-top-row";
import { type RoomTimerProps, TIMER_DEFAULT_DURATION_MS } from "./room-timer";

export type RoomTimerGaugeProps = Omit<RoomTimerProps, "fitEdge">;

const systemNow = (): number => Date.now();

// スマホ縦のタイマー。浮いた丸い時計の代わりに、画面の上端に残り時間のゲージと秒数を 1 行で出す。
// 時計は上部の現在地や案内に重なって配置を崩すため、スマホでは場所を取らない帯にする
// （2026-12-07 のオーナーの実機での指摘）。操作（開始・再開・＋1分）は帯の右端のボタンで行う。
// 延長も使い切った時間切れでも、PC のように消さず空のゲージを残し、上の欄の位置を動かさない。
export function RoomTimerGauge({
  timer,
  serverOffsetMs,
  disabled,
  onStart,
  onResume,
  onExtend,
  now: getNow = systemNow,
  initialDurationMs = TIMER_DEFAULT_DURATION_MS,
  durationOptionsMs,
}: RoomTimerGaugeProps) {
  const locale = useLocale();
  const t = useTranslations("app.boardTimer");
  const [now, setNow] = useState(getNow);
  const gaugeRef = useRef<HTMLDivElement>(null);
  usePhoneTopRow(gaugeRef);
  // フリーボード：長さを選んで始め、時間切れの後も始め直せる。
  const restartable = durationOptionsMs !== undefined;
  const [chosenDurationMs, setChosenDurationMs] = useState(initialDurationMs);
  const display = getRoomTimerDisplay(
    timer,
    restartable ? chosenDurationMs : initialDurationMs,
    now + serverOffsetMs,
  );
  const ended = display.ended;
  const paused = timer.status === "paused";
  const extensionUsed = timer.status !== "idle" && !!timer.extensionUsed;
  // 時間切れはサーバーが終了にしてから受け付けるので、画面の残り0秒では待つ。
  const idle =
    timer.status === "idle" || (restartable && timer.status === "ended");

  useEffect(() => {
    if (timer.status !== "running") return;
    const tick = () => setNow(getNow());
    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [timer.status, getNow]);

  const durationLabel =
    locale === "en"
      ? display.durationLabel.replace("分", t("minuteSuffix"))
      : display.durationLabel;
  const state = t(
    ended
      ? "statusEnded"
      : idle
        ? "statusIdle"
        : paused
          ? "statusPaused"
          : "statusRunning",
  );
  const label = t("label", {
    duration: durationLabel,
    state,
    time: display.label,
  });
  const percent = Math.round(display.remainingRatio * 100);
  const chosenLabel = `${Math.round(chosenDurationMs / 60_000)}${t("minuteSuffix")}`;
  // 押せない間は面を外し、破線の枠で示す（DESIGN.md のボタン）。
  const actionClass =
    "pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-primary bg-primary px-3 text-xs font-bold text-primary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:border-dashed disabled:border-line-strong disabled:bg-background disabled:text-muted-foreground";

  return (
    <div
      ref={gaugeRef}
      data-testid="timer-gauge"
      data-urgency={display.urgency}
      data-status={ended ? "ended" : timer.status}
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex h-9 items-center gap-2 bg-background px-3"
    >
      <span className="sr-only" role="timer" aria-label={label}>
        {display.label}
      </span>
      <span
        role="progressbar"
        aria-label={t("gaugeLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <span
          aria-hidden="true"
          className="block h-full rounded-full transition-[width] duration-300 ease-linear motion-reduce:transition-none"
          style={{ width: `${percent}%`, background: display.color }}
        />
      </span>
      {idle ? (
        <button
          type="button"
          data-testid="room-timer"
          data-status="idle"
          className={actionClass}
          disabled={disabled}
          aria-label={t("circleLabel", {
            label,
            action: restartable
              ? t("startChosen", { duration: chosenLabel })
              : t("startAction"),
          })}
          onClick={() =>
            onStart(restartable ? chosenDurationMs : initialDurationMs)
          }
        >
          <Play aria-hidden="true" className="size-3.5" />
          {restartable ? chosenLabel : durationLabel}
        </button>
      ) : (
        <span
          aria-hidden="true"
          data-testid="room-timer"
          data-status={ended ? "ended" : timer.status}
          className="shrink-0 text-sm font-bold tabular-nums"
          style={
            display.urgency === "none" ? undefined : { color: display.color }
          }
        >
          {display.label}
        </span>
      )}
      {restartable && idle && durationOptionsMs ? (
        <button
          type="button"
          className={actionClass}
          disabled={disabled}
          aria-label={t("durationChoice", { duration: chosenLabel })}
          onClick={() => {
            const index = durationOptionsMs.indexOf(chosenDurationMs);
            setChosenDurationMs(
              durationOptionsMs[(index + 1) % durationOptionsMs.length] ??
                initialDurationMs,
            );
          }}
        >
          {t("durationChange")}
        </button>
      ) : paused ? (
        <Hint label={t("resumeFrom", { time: display.label })}>
          <button
            type="button"
            className={actionClass}
            disabled={disabled}
            onClick={() => onResume?.()}
          >
            <Play aria-hidden="true" className="size-3.5" />
            {t("resume")}
          </button>
        </Hint>
      ) : ended && !extensionUsed && !restartable ? (
        <button
          type="button"
          className={actionClass}
          disabled={disabled || !onExtend}
          aria-label={t("extendTitle")}
          onClick={() => onExtend?.()}
        >
          {t("extend")}
        </button>
      ) : null}
      <span aria-live="polite" className="sr-only">
        {paused
          ? t("resumeAnnouncement", { time: display.label })
          : ended
            ? restartable
              ? t("timeUp")
              : extensionUsed
                ? t("timeUpCheckConditions")
                : t("timeUpExtend")
            : null}
      </span>
    </div>
  );
}

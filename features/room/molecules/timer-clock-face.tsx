import { Play, RotateCcw } from "lucide-react";
import type { CSSProperties } from "react";
import type { RoomTimerUrgency } from "../logic/room-timer-display";
import styles from "./timer-clock-face.module.css";

export type TimerClockFaceStatus = "idle" | "running" | "paused" | "ended";

export type TimerClockFaceProps = {
  /** 時間切れはタイマーの状態でなく、残り 0 で決める（getRoomTimerDisplay の ended）。 */
  status: TimerClockFaceStatus;
  /** 経過の角度（12 時から時計回り）。getRoomTimerDisplay の elapsedDegrees。 */
  elapsedDegrees: number;
  /** 残りの輪の色。getRoomTimerDisplay の color。 */
  color: string;
  /** 輪の中に出す時間。省くと印だけ（小さな時計）。 */
  label?: string;
  /** 残り時間が迫った段階。面と数字の色を変える。getRoomTimerDisplay の urgency。 */
  urgency?: RoomTimerUrgency;
  /** 時間切れの後に押せばもう一度始められる（フリーボード）。印を戻すでなく再生にする。 */
  restartable?: boolean;
  /** md は流れの浮いた時計、lg は開いた欄、sm はバーのボタンの中。 */
  size?: "sm" | "md" | "lg";
  /** 浮いた時計の外の影を、この時計自身に付ける（枠のない所に置くとき）。 */
  framed?: boolean;
  /** 外側に付ける testid。中の輪・先の点・印・時間は「<これ>-disk」などになる（省くと room-timer-disk など）。 */
  testIdPrefix?: string;
};

// 流れのタイマーの時計。浮いた時計（RoomTimer）と LP の実演で同じものを使う。
// 未開始は淡い輪に再生の印、計時中は輪の先に点、一時停止は点と再生の印、時間切れは空の輪に印を出す。
export function TimerClockFace({
  status,
  elapsedDegrees,
  color,
  label,
  urgency = "none",
  restartable = false,
  size = "md",
  framed = false,
  testIdPrefix,
}: TimerClockFaceProps) {
  const icon =
    status === "idle" ||
    status === "paused" ||
    (status === "ended" && restartable)
      ? "play"
      : status === "ended"
        ? "reset"
        : null;
  const Icon = icon === "play" ? Play : RotateCcw;
  const prefix = testIdPrefix ?? "room-timer";
  return (
    <span
      aria-hidden="true"
      data-testid={testIdPrefix}
      data-status={status}
      data-urgency={urgency}
      style={{ "--ring-color": color } as CSSProperties}
      className={[
        styles.face,
        size === "md" ? null : styles[size],
        framed ? styles.framed : null,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span
        data-testid={`${prefix}-disk`}
        className={styles.disk}
        style={{
          background: `conic-gradient(from 0deg, var(--ib-color-line) 0deg ${elapsedDegrees}deg, ${color} ${elapsedDegrees}deg 360deg)`,
        }}
      />
      {status === "running" || status === "paused" ? (
        <span
          data-testid={`${prefix}-hand`}
          className={styles.hand}
          style={{ transform: `rotate(${elapsedDegrees}deg)` }}
        />
      ) : null}
      <span className={styles.content}>
        {icon ? (
          <Icon
            data-testid={`${prefix}-icon`}
            data-icon={icon}
            className={styles.icon}
          />
        ) : null}
        {label ? (
          <span data-testid={`${prefix}-duration`} className={styles.time}>
            {label}
          </span>
        ) : null}
      </span>
    </span>
  );
}

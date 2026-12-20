import { AlarmClock, Hourglass, Megaphone } from "lucide-react";
import { useTranslations } from "next-intl";
import type { TimerAlertKind } from "../logic/use-timer-alert";
import styles from "./board-alert.module.css";

/** タイマーの節目（残り1分・時間切れ）と、共有で自分の番になったこと。 */
export type BoardAlertKind = TimerAlertKind | "yourTurn";

export type BoardAlertProps = {
  kind: BoardAlertKind | null;
  /** 個人で書いている間。残り 1 分の知らせに、手を止めた人への一押しを添える。 */
  isWriting?: boolean;
};

// 時間切れはタイマー本体とキャラクターが読み上げるため、読み上げは残り1分と自分の番にする。
const ALERTS = {
  oneMinute: {
    Icon: Hourglass,
    iconClassName: "text-warning",
    announce: true,
  },
  timeUp: {
    Icon: AlarmClock,
    iconClassName: "text-foreground",
    announce: false,
  },
  yourTurn: {
    Icon: Megaphone,
    iconClassName: "text-primary",
    announce: true,
  },
} as const;

/** 残り1分・時間切れ・自分の番を画面中央に短く知らせる。1 度に出すのは 1 枚で、付箋の操作は通す */
export function BoardAlert({ kind, isWriting = false }: BoardAlertProps) {
  const timerMessages = useTranslations("app.boardTimer");
  const sharingMessages = useTranslations("app.boardSharing");
  const alert = kind ? ALERTS[kind] : null;
  const text =
    kind === null
      ? ""
      : kind === "yourTurn"
        ? sharingMessages("yourTurnAlert")
        : timerMessages(kind);
  const nudge =
    kind === "oneMinute" && isWriting ? timerMessages("oneMinuteNudge") : null;
  return (
    <>
      {/* 読み上げソフトは既存の枠の中身の変化を読むため、枠は常に置いておく。 */}
      <p role="status" className="sr-only">
        {alert?.announce ? text : ""}
        {nudge}
      </p>
      {alert ? (
        <div
          aria-hidden="true"
          data-testid="board-alert"
          data-kind={kind}
          className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center px-4"
        >
          <div
            key={kind}
            className={`${styles.card} flex items-center gap-3 rounded-xl border bg-background px-8 py-5 text-2xl font-bold text-foreground shadow-tool`}
          >
            <alert.Icon
              className={`size-8 shrink-0 ${alert.iconClassName}`}
              aria-hidden="true"
            />
            <span>
              {text}
              {nudge === null ? null : (
                <span className="block text-base font-semibold text-muted-foreground">
                  {nudge}
                </span>
              )}
            </span>
          </div>
        </div>
      ) : null}
    </>
  );
}

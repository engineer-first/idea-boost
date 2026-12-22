import { AlarmClock, Hourglass, Megaphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef } from "react";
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

/** 知らせより上に置く物。ステップの帯、発表者の札、困った知らせ（スマホでは同じ列に出る）。 */
const ABOVE = [
  "board-step-bar",
  "board-phone-step-bar",
  "board-control-hud",
  "sharing-current-presenter",
  "board-connection-status",
  "board-failure-notice",
]
  .map((id) => `[data-testid="${id}"]`)
  .join(", ");
const GAP_PX = 8;

/** 札と左右が重なる物の、いちばん下の端のすぐ下に札を置く。離れて並ぶ物は避けない。 */
function placeBelow(layer: HTMLElement, card: HTMLElement) {
  const root = layer.parentElement;
  if (!root) return;
  const bounds = layer.getBoundingClientRect();
  const center = bounds.left + bounds.width / 2;
  // 出る動きの拡大に左右されないよう、幅はレイアウト上の値で測る。
  const half = card.offsetWidth / 2;
  let top = 12;
  for (const element of root.querySelectorAll(ABOVE)) {
    if (element.getClientRects().length === 0) continue;
    const rect = element.getBoundingClientRect();
    if (rect.right <= center - half || rect.left >= center + half) continue;
    top = Math.max(top, rect.bottom - bounds.top + GAP_PX);
  }
  layer.style.paddingTop = `${top}px`;
}

/** 残り1分・時間切れ・自分の番を、付箋に重ねず上の帯の下に短く知らせる。1 度に出すのは 1 枚で、付箋の操作は通す */
export function BoardAlert({ kind, isWriting = false }: BoardAlertProps) {
  const timerMessages = useTranslations("app.boardTimer");
  const sharingMessages = useTranslations("app.boardSharing");
  const alert = kind ? ALERTS[kind] : null;
  const layerRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const card = cardRef.current;
    const root = layer?.parentElement;
    if (kind === null || !layer || !card || !root) return;
    const place = () => placeBelow(layer, card);
    place();
    // 同じ所に出るヒントくんの一言は、知らせが出ている間だけ隠す（board-character.tsx）。
    root.setAttribute("data-board-alert-visible", "");
    // 出ている間に困った知らせや発表者の札が増えたら、その下へずらす。
    const observer = new MutationObserver(place);
    observer.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      root.removeAttribute("data-board-alert-visible");
    };
  }, [kind]);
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
          ref={layerRef}
          aria-hidden="true"
          data-testid="board-alert"
          data-kind={kind}
          className="pointer-events-none absolute inset-0 z-50 flex items-start justify-center px-4"
        >
          <div
            key={kind}
            ref={cardRef}
            className={`${styles.card} flex items-center gap-3 rounded-2xl border border-transparent bg-background px-5 py-3 text-xl font-bold text-foreground shadow-tool`}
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

"use client";

import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ADVANCE_NOTICE_MS } from "@/contracts/room-protocol";
import {
  type AdvanceFromPhase,
  getAdvanceNoticeSecondsLeft,
  nextFlowStepOf,
  nextLabelKeyOf,
} from "../logic/advance-notice";
import styles from "./advance-notice-band.module.css";
import { stepNameKeyAt, useBoardFlowSteps } from "./skipped-steps-context";

// 次のステップへ進む前に、全員の画面の中央へ出す予告の帯（ADR 0037）。
// 残り時間の真実は RoomDO にあり、ここは配られた終了時刻を数えて見せるだけ。
// 左に「次は何か」（残り秒・次のステップ・そこでやること）、右に「止めるか」（止めるボタンと
// いまの目安）を置き、2 つの問いを目の置き場所で分ける。次のステップをいちばん大きくし、
// 残り秒と止めるボタンはそれと同じ強さにする。

export type AdvanceNoticeStop = {
  // hold: 予告を止める「まって！」。押した本人もほかの人も同じ文言にする
  // （ADR 0037。「やめる」などに変えない） / extend: 時間切れの「＋1分」。
  kind: "hold" | "extend";
  onStop: () => void;
  disabled?: boolean;
};

export type AdvanceNoticeBandProps = {
  // self: 自分が押した / member: ほかの人が押した / votes: 全員の投票がそろった /
  // sharing: 全員の発表が終わった / timer: 時間切れ。
  cause: "self" | "member" | "votes" | "sharing" | "timer";
  // cause が member のときの、押した人の名前。
  initiatorName?: string;
  // いまのステップ（フリーボードを含む）。次のステップと文言はここから決める。
  phase: AdvanceFromPhase;
  endsAt: number;
  serverOffsetMs: number;
  // 止める操作。延長を使った後の時間切れでは null（止められない）。
  stop: AdvanceNoticeStop | null;
  // 決選投票へ戻る予告。行き先は次のステップではなく決選投票にする。
  runoff?: boolean;
  // 完了の予告。行き先は次のステップではなく完成にする。
  completes?: boolean;
  // 接続中が 1 人の投票のステップ。1 票でそろったとみなすので、いまの目安も 1 票にする。
  soloVoting?: boolean;
  // 予告の長さ。展示のデモだけ短い。輪はこの長さで満杯になる。
  durationMs?: number;
};

const TICK_MS = 200;

// 輪に残す割合。
function leftRatioAt(
  endsAt: number,
  serverOffsetMs: number,
  now: number,
  durationMs: number,
) {
  return Math.min(
    1,
    Math.max(0, (endsAt - (now + serverOffsetMs)) / durationMs),
  );
}

// フォーカスが行き場を失っているか。押したボタンが押せなくなると、ブラウザは
// フォーカスを body へ落とす。落とすのが次の描画まで遅れる間は、押せないボタンに残る。
function isFocusLost(element: Element | null): boolean {
  return (
    element === null ||
    element === document.body ||
    (element instanceof HTMLButtonElement && element.disabled)
  );
}

export function AdvanceNoticeBand({
  cause,
  initiatorName,
  phase,
  endsAt,
  serverOffsetMs,
  stop,
  soloVoting = false,
  runoff = false,
  completes = false,
  durationMs = ADVANCE_NOTICE_MS,
}: AdvanceNoticeBandProps) {
  const t = useTranslations("app.boardAdvanceNotice");
  const stepNames = useTranslations("app.boardLocation");
  const translate = (key: string, values?: Record<string, string | number>) =>
    (t as (key: string, values?: Record<string, string | number>) => string)(
      key,
      values,
    );
  const [now, setNow] = useState(() => Date.now());
  const stopRef = useRef<HTMLButtonElement>(null);
  const movesFocus = cause === "self" && stop !== null;
  // 自分で「次のステップへ」を押すと、そのボタンは予告の間押せなくなり、
  // フォーカスが body に落ちる。押した本人だけ「まって！」へ移す。ほかの人の操作は
  // 奪わない。やめた後に「次のステップへ」へ戻すのは、そのボタンが受け持つ。
  useLayoutEffect(() => {
    if (!movesFocus || !isFocusLost(document.activeElement)) return;
    stopRef.current?.focus({ preventScroll: true });
  }, [movesFocus]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  // 外したステップは並ばず、並べ替えたルームはその順（ADR 0045）。
  const flowSteps = useBoardFlowSteps();
  const seconds = getAdvanceNoticeSecondsLeft(endsAt, serverOffsetMs, now);
  // 輪は数字の更新（TICK_MS ごと）を待たず、描画のたびに減らす。かくかく減らさない。
  const countRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const count = countRef.current;
    if (!count) return;
    let frame = 0;
    const draw = () => {
      const leftRatio = leftRatioAt(
        endsAt,
        serverOffsetMs,
        Date.now(),
        durationMs,
      );
      count.style.setProperty("--left-ratio", String(leftRatio));
      if (leftRatio > 0) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [endsAt, serverOffsetMs, durationMs]);
  // 全員に同じ行き先を示す（ADR 0037）。外したステップは RoomDO と同じく飛ばす。
  const next = nextFlowStepOf(phase, flowSteps);
  const nextKind = next
    ? flowSteps.find(
        (item) => item.phase === next.phase && item.step === next.step,
      )?.kind
    : undefined;
  const phaseKey =
    phase.kind === "free" ? "free" : stepNameKeyAt(flowSteps, phase);
  const who =
    cause === "member"
      ? translate("whoMember", { name: initiatorName ?? "" })
      : cause === "self"
        ? t("whoSelf")
        : cause === "votes"
          ? t("whoVotes")
          : cause === "sharing"
            ? t("whoSharing")
            : t("whoTimer");
  const stopLabel = stop?.kind === "extend" ? t("extend") : t("hold");
  const stepName = completes
    ? t("completeStep")
    : runoff
      ? t("runoffStep")
      : next
        ? translate("nextStep", {
            number: `${next.phase}-${next.step}`,
            name: (stepNames as (key: string) => string)(
              `stepNames.${stepNameKeyAt(flowSteps, next)}`,
            ),
          })
        : null;
  // 決選投票と完了の予告では、行き先だけを示す。
  const showsStepDetail = next !== null && !completes && !runoff;

  return (
    <div
      role="status"
      aria-label={t("aria")}
      className={styles.band}
      data-testid="advance-notice-band"
    >
      <div className={styles.content}>
        <div ref={countRef} className={styles.count}>
          {/* 残り秒は毎秒読み上げない。出た時の文言だけを読む。 */}
          <span aria-hidden="true" data-testid="advance-notice-seconds">
            {seconds}
          </span>
        </div>
        <div className={styles.next}>
          <p className={styles.who}>
            <span>{who}</span> {stepName ? <span>{t("nextLead")}</span> : null}
          </p>
          {stepName ? <p className={styles.step}>{stepName}</p> : null}
          {showsStepDetail ? (
            <p className={styles.todo}>
              {nextKind === "decide" &&
              !flowSteps.some(
                (item) => item.phase === next.phase && item.kind === "vote",
              )
                ? translate(`todoWithoutVotes.${next.phase}`)
                : translate(`todo.${nextLabelKeyOf(phase, flowSteps)}`)}
            </p>
          ) : null}
        </div>
        <div className={styles.decision}>
          {stop ? (
            <button
              ref={stopRef}
              type="button"
              className={styles.stop}
              disabled={stop.disabled}
              onClick={stop.onStop}
            >
              {stopLabel}
            </button>
          ) : (
            <p className={styles.note}>{t("extensionUsed")}</p>
          )}
          {showsStepDetail ? (
            <p className={styles.note}>
              {soloVoting
                ? t("enoughSoloVote")
                : translate(`enough.${phaseKey}`)}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

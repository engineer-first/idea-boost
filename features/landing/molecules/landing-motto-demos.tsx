"use client";

// モットーの実演。盤面・付箋・票のシール・リアクション・時計・予告の帯は、どれもルームの本物の部品を使う。
// LP が持つのは、何をいつ見せるかの順番だけ。付箋に人の名前は入れない。
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { listFlowSteps, type PhaseNumber } from "@/contracts/room-flow";
import { ADVANCE_NOTICE_MS } from "@/contracts/room-protocol";
import {
  SHARING_REACTION_DURATION_MS,
  SHARING_REACTION_MAX_VISIBLE,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import {
  AdvanceNoticeBand,
  BOARD_SAMPLE_STAGE_WIDTH,
  BoardSampleStage,
  boardSampleSceneAt,
  getRoomTimerDisplay,
  SharingReactionChoices,
  SharingReactionDisplay,
  type SharingReactionDisplayProps,
  TimerClockFace,
} from "@/features/room";
import styles from "./landing-motto.module.css";

/** still: 止まった絵 / wait: 画面の中央に来るのを待っている / play: 動かす（1 回だけ）。 */
export type MottoDemoStatus = "still" | "wait" | "play";

export type MottoDemoKind = "write" | "share" | "vote" | "deadline";

type MottoDemoProps = {
  status: MottoDemoStatus;
  /** 盤面の絵の読み上げの名前。 */
  label: string;
};

// 見本の流れ。整理のステップを外し、付箋の並びがどの実演でも同じになるようにする。
const STEPS = listFlowSteps(["1-3", "3-3"]);

function pictureOf(phase: PhaseNumber, kind: "write" | "share" | "vote") {
  const step = STEPS.find((item) => item.phase === phase && item.kind === kind);
  const scene = step ? boardSampleSceneAt(STEPS, step.key) : null;
  if (!scene) throw new Error(`見本の流れに ${phase} の ${kind} が無い`);
  return { shape: "flow", scene } as const;
}

const WRITE = pictureOf(1, "write");
const SHARE = pictureOf(2, "share");
const VOTE = pictureOf(3, "vote");
const AFTER_WRITE = pictureOf(1, "share");

/** 動き始めてから、渡した時間（ms）を過ぎるごとに 1 つ進む番号。 */
function useTimeline(
  status: MottoDemoStatus,
  timesMs: readonly number[],
): number {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (status !== "play") return;
    const timers = timesMs.map((time, index) =>
      setTimeout(() => setStep(index + 1), time),
    );
    return () => timers.forEach(clearTimeout);
  }, [status, timesMs]);
  return status === "still" ? timesMs.length : step;
}

/** 盤面と同じ倍率で、盤面の上に部品を重ねる。見せるだけなので押せない。 */
function StageOverlay({
  scale,
  children,
}: {
  scale: number;
  children: ReactNode;
}) {
  return (
    <div
      inert
      className={styles.overlay}
      style={{
        width: BOARD_SAMPLE_STAGE_WIDTH,
        height: `${100 / scale}%`,
        transform: `scale(${scale})`,
      }}
    >
      {children}
    </div>
  );
}

/** 1. 自分だけに見える欄に、付箋が 1 枚ずつ増える。 */
function WriteDemo({ status, label }: MottoDemoProps) {
  return (
    <div className={styles.write} data-status={status}>
      <BoardSampleStage picture={WRITE} label={label} />
    </div>
  );
}

const CHEERS: readonly { at: number; kind: SharingReactionKind }[] = [
  { at: 200, kind: "like" },
  { at: 700, kind: "clap" },
  { at: 1100, kind: "surprised" },
  { at: 1800, kind: "insight" },
  { at: 2300, kind: "like" },
];

/** 2. 共有の盤面にリアクションが浮かぶ。下のボタンは本物と同じで、押せば自分でも飛ばせる。 */
function ShareDemo({ status, label }: MottoDemoProps) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [reactions, setReactions] = useState<
    SharingReactionDisplayProps["reactions"]
  >([]);
  const sent = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const after = useCallback((time: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      run();
    }, time);
    timers.current.add(timer);
  }, []);
  const send = useCallback(
    (kind: SharingReactionKind) => {
      const slot = sent.current++;
      const id = `motto-reaction-${slot}`;
      setReactions((before) =>
        [...before, { id, slot, kind }].slice(-SHARING_REACTION_MAX_VISIBLE),
      );
      after(SHARING_REACTION_DURATION_MS, () =>
        setReactions((before) => before.filter((item) => item.id !== id)),
      );
    },
    [after],
  );
  useEffect(() => {
    const pending = timers.current;
    if (status === "play")
      for (const cheer of CHEERS) after(cheer.at, () => send(cheer.kind));
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, [status, after, send]);
  return (
    <div className={styles.share}>
      <div ref={setFrame} className={styles.reactions}>
        <BoardSampleStage picture={SHARE} label={label} />
        <SharingReactionDisplay container={frame} reactions={reactions} />
      </div>
      <div className={styles.choices}>
        <SharingReactionChoices large disabled={false} onSendReaction={send} />
      </div>
    </div>
  );
}

const VOTE_TIMES = [700, 2600] as const;

/** 3. 投票中は自分の票だけ。終わると全員の票が、名前なしでそろう。 */
function VoteDemo({
  status,
  label,
  voting,
  revealed,
}: MottoDemoProps & { voting: string; revealed: string }) {
  const step = useTimeline(status, VOTE_TIMES);
  const done = step >= VOTE_TIMES.length;
  return (
    <div className={styles.vote}>
      <BoardSampleStage
        picture={
          step === 0
            ? { shape: "flow", scene: { ...VOTE.scene, voted: false } }
            : VOTE
        }
        voting={!done}
        label={label}
      />
      <p className={styles.voteState} data-done={done || undefined}>
        {done ? revealed : voting}
      </p>
    </div>
  );
}

// 残り数秒から見せる。時計は本物と同じ速さで進める。
const STEP_MS = 3 * 60_000;
const LEFT_MS = 4_000;
const DEADLINE_TIMES = [LEFT_MS, LEFT_MS + ADVANCE_NOTICE_MS] as const;
const TICK_MS = 100;

/** 4. 時間が来ると予告の帯が出て、次のステップ（共有）へ進む。 */
function DeadlineDemo({ status, label }: MottoDemoProps) {
  const step = useTimeline(status, DEADLINE_TIMES);
  // 止まった絵では、時間が切れる直前を見せる。
  const scene = status === "still" ? 0 : step;
  const [leftMs, setLeftMs] = useState(LEFT_MS);
  const [noticeEndsAt, setNoticeEndsAt] = useState(0);
  useEffect(() => {
    if (status !== "play") return;
    const endsAt = Date.now() + LEFT_MS;
    setNoticeEndsAt(endsAt + ADVANCE_NOTICE_MS);
    const timer = setInterval(() => {
      const left = Math.max(0, endsAt - Date.now());
      setLeftMs(left);
      if (left === 0) clearInterval(timer);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [status]);
  const display = getRoomTimerDisplay(
    {
      status: "running",
      durationMs: STEP_MS,
      endsAt: scene === 2 ? STEP_MS : leftMs,
    },
    STEP_MS,
    0,
  );
  return (
    <BoardSampleStage
      picture={scene === 2 ? AFTER_WRITE : WRITE}
      label={label}
      overlay={(scale) => (
        <StageOverlay scale={scale}>
          {scene === 1 ? (
            <div className={styles.notice}>
              <AdvanceNoticeBand
                cause="timer"
                phase={{ kind: "step", phase: 1, step: 1 }}
                endsAt={noticeEndsAt}
                serverOffsetMs={0}
                stop={{ kind: "extend", onStop: () => {} }}
              />
            </div>
          ) : (
            <div className={styles.clock} data-urgency={display.urgency}>
              <TimerClockFace
                framed
                status="running"
                elapsedDegrees={display.elapsedDegrees}
                color={display.color}
              />
              <span className={styles.clockTime}>{display.label}</span>
            </div>
          )}
        </StageOverlay>
      )}
    />
  );
}

export type LandingMottoDemoProps = MottoDemoProps & {
  kind: MottoDemoKind;
  voting: string;
  revealed: string;
};

/** 流儀 1 つ分の実演。ルームの部品は重いので、LP は場面が近づいてからこのファイルを読み込む。 */
export function LandingMottoDemo({
  kind,
  voting,
  revealed,
  ...props
}: LandingMottoDemoProps) {
  switch (kind) {
    case "write":
      return <WriteDemo {...props} />;
    case "share":
      return <ShareDemo {...props} />;
    case "vote":
      return <VoteDemo {...props} voting={voting} revealed={revealed} />;
    case "deadline":
      return <DeadlineDemo {...props} />;
  }
}

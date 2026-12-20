"use client";

// モットーの実演。盤面・付箋・票のシール・リアクション・時計・流れの絵は、どれもルームの本物の部品を使う。
// LP が持つのは、何をいつ見せるかの順番だけ。付箋に人の名前は入れない。
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  listFlowSteps,
  type PhaseNumber,
  type StepKind,
} from "@/contracts/room-flow";
import {
  SHARING_REACTION_DURATION_MS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import {
  addSharingReaction,
  BOARD_SAMPLE_STAGE_WIDTH,
  BoardSampleStage,
  boardSampleSceneAt,
  FlowStepTrack,
  getRoomTimerDisplay,
  SHARING_REACTION_LAYOUTS,
  SharingReactionChoices,
  SharingReactionDisplay,
  type SharingReactionItem,
  TimerClockFace,
} from "@/features/room";
import styles from "./landing-motto.module.css";

/** still: 止まった絵 / wait: 見えるのを待っている / play: 動かす（1 回だけ）。 */
export type MottoDemoStatus = "still" | "wait" | "play";

export type MottoDemoKind =
  "write" | "react" | "vote" | "deadline" | "question" | "decide";

type MottoDemoProps = {
  status: MottoDemoStatus;
  /** 盤面の絵の読み上げの名前。 */
  label: string;
};

// 見本の流れ。整理のステップを外し、付箋の並びがどの実演でも同じになるようにする。
const STEPS = listFlowSteps(["1-3", "3-3"]);

function pictureOf(phase: PhaseNumber, kind: StepKind) {
  const step = STEPS.find((item) => item.phase === phase && item.kind === kind);
  const scene = step ? boardSampleSceneAt(STEPS, step.key) : null;
  if (!scene) throw new Error(`見本の流れに ${phase} の ${kind} が無い`);
  return { shape: "flow", scene } as const;
}

const WRITE = pictureOf(1, "write");
const SHARE = pictureOf(2, "share");
const VOTE = pictureOf(3, "vote");
const DECIDE = pictureOf(3, "decide");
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

/** 2. 共有の盤面にリアクションが浮かぶ。誰が押したかは出さない。下のボタンは押せば自分でも飛ばせる。 */
function ReactDemo({ status, label }: MottoDemoProps) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [reactions, setReactions] = useState<SharingReactionItem[]>([]);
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
      const id = `motto-reaction-${sent.current++}`;
      // 並べ方・重なり・連打のまとめ方も、ルームと同じ計算を使う。
      setReactions((before) =>
        addSharingReaction(
          before,
          { type: "reaction:received", id, kind, phaseRevision: 0 },
          Date.now(),
          SHARING_REACTION_LAYOUTS.wide,
        ),
      );
      after(SHARING_REACTION_DURATION_MS + 50, () =>
        setReactions((before) =>
          before.filter((item) => item.expiresAt > Date.now()),
        ),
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
    <div ref={setFrame} className={styles.react}>
      <BoardSampleStage picture={SHARE} label={label} />
      <SharingReactionDisplay container={frame} reactions={reactions} />
      <div className={styles.choices}>
        <SharingReactionChoices large disabled={false} onSendReaction={send} />
      </div>
    </div>
  );
}

/** 3. 投票中の盤面。自分の 1 票だけが見え、ほかの人の票は出ない（止まった絵）。 */
function VoteDemo({ label }: MottoDemoProps) {
  return <BoardSampleStage picture={VOTE} voting label={label} />;
}

// 残り数秒から見せる。時計は本物と同じ速さで進める。
const STEP_MS = 3 * 60_000;
const LEFT_MS = 4_000;
const DEADLINE_TIMES = [LEFT_MS] as const;
const TICK_MS = 100;

/** 4. 時間が来ると、次のステップ（共有）へ進む。 */
function DeadlineDemo({ status, label }: MottoDemoProps) {
  // 止まった絵では、時間が切れる直前を見せる。
  const advanced =
    useTimeline(status, DEADLINE_TIMES) > 0 && status !== "still";
  const [leftMs, setLeftMs] = useState(LEFT_MS);
  useEffect(() => {
    if (status !== "play") return;
    const endsAt = Date.now() + LEFT_MS;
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
      endsAt: advanced ? STEP_MS : leftMs,
    },
    STEP_MS,
    0,
  );
  return (
    <BoardSampleStage
      picture={advanced ? AFTER_WRITE : WRITE}
      label={label}
      overlay={(scale) => (
        <StageOverlay scale={scale}>
          <div className={styles.clock} data-urgency={display.urgency}>
            <TimerClockFace
              framed
              status="running"
              elapsedDegrees={display.elapsedDegrees}
              color={display.color}
            />
            <span className={styles.clockTime}>{display.label}</span>
          </div>
        </StageOverlay>
      )}
    />
  );
}

/** 5. 課題 → 問い → アイデアの順に並ぶ、流れの絵（止まった絵）。 */
function QuestionDemo({ label }: MottoDemoProps) {
  const t = useTranslations("app.boardLocation.phaseNames");
  return (
    <div className={styles.question} role="img" aria-label={label}>
      <FlowStepTrack
        skippedSteps={[]}
        phaseNames={{ 1: t("1"), 2: t("2"), 3: t("3") }}
        layout="stack"
      />
    </div>
  );
}

const DECIDE_TIMES = [700] as const;

/** 6. 票を見て、1 枚に決定のはんこを押す。はんこの動きは部品が持つ本物のまま。 */
function DecideDemo({ status, label }: MottoDemoProps) {
  const decided = useTimeline(status, DECIDE_TIMES) > 0;
  return <BoardSampleStage picture={decided ? DECIDE : VOTE} label={label} />;
}

const DEMOS = {
  write: WriteDemo,
  react: ReactDemo,
  vote: VoteDemo,
  deadline: DeadlineDemo,
  question: QuestionDemo,
  decide: DecideDemo,
} satisfies Record<MottoDemoKind, (props: MottoDemoProps) => ReactNode>;

export type LandingMottoDemoProps = MottoDemoProps & { kind: MottoDemoKind };

/** 流儀 1 つ分の実演。ルームの部品は重いので、LP は場面が近づいてからこのファイルを読み込む。 */
export function LandingMottoDemo({ kind, ...props }: LandingMottoDemoProps) {
  const Demo = DEMOS[kind];
  return <Demo {...props} />;
}

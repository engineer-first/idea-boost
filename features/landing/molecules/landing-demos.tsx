"use client";

// LP の実演。盤面・付箋・票のシール・リアクション・時計・グループの枠は、どれもルームの本物の部品を使う。
// どれも数秒で 1 周し、見えている間だけ繰り返す。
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
  BoardGroupingSample,
  BoardPictureCursor,
  BoardPictureGroup,
  BoardPictureNote,
  BoardPictureTrail,
  BoardSampleStage,
  boardSampleSceneAt,
  getRoomTimerDisplay,
  SHARING_REACTION_LAYOUTS,
  SharingReactionChoices,
  SharingReactionDisplay,
  type SharingReactionItem,
  TimerClockFace,
} from "@/features/room";
import styles from "./landing-demo.module.css";

// 上の 1 枚の盤面（landing-journey.tsx）に置く本物の部品。下の実演と同じ塊で読む。
const JOURNEY_PARTS = {
  BoardPictureCursor,
  BoardPictureGroup,
  BoardPictureNote,
  BoardPictureTrail,
};
export type JourneyParts = typeof JOURNEY_PARTS;

/** 読み終えたら、盤面に置く部品を渡す。何も描かない。 */
export function JourneyPartsLoader({
  onLoad,
}: {
  onLoad: (parts: JourneyParts) => void;
}) {
  useEffect(() => onLoad(JOURNEY_PARTS), [onLoad]);
  return null;
}

/** still: 止まった絵 / wait: 見えるのを待っている / play: 繰り返し動かす。 */
export type LandingDemoStatus = "still" | "wait" | "play";

export type LandingDemoKind =
  "write" | "react" | "vote" | "group" | "question" | "deadline" | "decide";

type DemoProps = {
  status: LandingDemoStatus;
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
const BEFORE_VOTE = pictureOf(3, "share");
const VOTE = pictureOf(3, "vote");
const DECIDE = pictureOf(3, "decide");
const AFTER_WRITE = pictureOf(1, "share");

type Loop = {
  /** 1 周のうち、次の場面へ進む時（ms）。 */
  timesMs: readonly number[];
  periodMs: number;
};

/** 渡した時を過ぎるごとに 1 つ進み、1 周したら 0 に戻る番号。止まった絵では最後の場面。 */
function useLoop(
  status: LandingDemoStatus,
  { timesMs, periodMs }: Loop,
): number {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (status !== "play") return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      setStep(0);
      timers = timesMs.map((time, index) =>
        setTimeout(() => setStep(index + 1), time),
      );
    };
    run();
    const loop = setInterval(run, periodMs);
    return () => {
      clearInterval(loop);
      timers.forEach(clearTimeout);
      setStep(0);
    };
  }, [status, timesMs, periodMs]);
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

const WRITE_LOOP: Loop = { timesMs: [400, 1300, 2200], periodMs: 5000 };

/** 自分だけに見える欄に、付箋が 1 枚ずつ増える。 */
function WriteDemo({ status, label }: DemoProps) {
  const written = useLoop(status, WRITE_LOOP);
  return (
    <div className={styles.write} data-written={written}>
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

const CHEERS_PERIOD_MS = 4600;

/** 共有の盤面にリアクションが浮かぶ。誰が押したかは出さない。下のボタンは押せば自分でも飛ばせる。 */
function ReactDemo({ status, label }: DemoProps) {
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
    if (status !== "play") return;
    const cheerAll = () => {
      for (const cheer of CHEERS) after(cheer.at, () => send(cheer.kind));
    };
    cheerAll();
    const loop = setInterval(cheerAll, CHEERS_PERIOD_MS);
    return () => {
      clearInterval(loop);
      setReactions([]);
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

const VOTE_LOOP: Loop = { timesMs: [900], periodMs: 4000 };

/** 自分の 1 票を貼る。ほかの人の票は出ない。 */
function VoteDemo({ status, label }: DemoProps) {
  const voted = useLoop(status, VOTE_LOOP) > 0;
  return (
    <BoardSampleStage
      picture={voted ? VOTE : BEFORE_VOTE}
      voting
      label={label}
    />
  );
}

const STEP_MS = 3 * 60_000;
// 残り数秒から見せる。時計は本物と同じ速さで進める。
const LEFT_MS = 4_000;
const DEADLINE_PERIOD_MS = 6_500;
const TICK_MS = 100;

/** 時間が来ると、次のステップ（共有）へ進む。止まった絵では、時間が切れる直前を見せる。 */
function DeadlineDemo({ status, label }: DemoProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  useEffect(() => {
    if (status !== "play") return;
    const startedAt = Date.now();
    const timer = setInterval(
      () => setElapsedMs((Date.now() - startedAt) % DEADLINE_PERIOD_MS),
      TICK_MS,
    );
    return () => {
      clearInterval(timer);
      setElapsedMs(0);
    };
  }, [status]);
  const advanced = elapsedMs >= LEFT_MS;
  const display = getRoomTimerDisplay(
    {
      status: "running",
      durationMs: STEP_MS,
      endsAt: advanced ? STEP_MS : LEFT_MS - elapsedMs,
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
          <div className={styles.clock}>
            <TimerClockFace
              framed
              status="running"
              elapsedDegrees={display.elapsedDegrees}
              color={display.color}
              label={display.label}
              urgency={display.urgency}
            />
          </div>
        </StageOverlay>
      )}
    />
  );
}

const QUESTION_LOOP: Loop = { timesMs: [2000, 4000], periodMs: 6800 };
const QUESTION_PICTURES = [
  pictureOf(1, "decide"),
  pictureOf(2, "decide"),
  BEFORE_VOTE,
] as const;

/** 1 つに決めた課題が問いになり、その問いからアイデアが広がる。 */
function QuestionDemo({ status, label }: DemoProps) {
  const t = useTranslations("app.boardLocation.phaseNames");
  const step = useLoop(status, QUESTION_LOOP);
  return (
    <>
      {/* 場面ごとに描き直し、前の場面のはんこが次の付箋に残って見えないようにする */}
      <BoardSampleStage
        key={step}
        picture={QUESTION_PICTURES[step]}
        label={label}
      />
      <div aria-hidden="true" className={styles.phases}>
        {(["1", "2", "3"] as const).map((phase, index) => (
          <span
            key={phase}
            className={styles.phase}
            data-current={index === step || undefined}
          >
            {t(phase)}
          </span>
        ))}
      </div>
    </>
  );
}

const DECIDE_LOOP: Loop = { timesMs: [700], periodMs: 4600 };

/** 票を見て、1 枚に決定のはんこを押す。はんこの動きは部品が持つ本物のまま。 */
function DecideDemo({ status, label }: DemoProps) {
  const decided = useLoop(status, DECIDE_LOOP) > 0;
  return <BoardSampleStage picture={decided ? DECIDE : VOTE} label={label} />;
}

const DEMOS = {
  write: WriteDemo,
  react: ReactDemo,
  vote: VoteDemo,
  group: BoardGroupingSample,
  question: QuestionDemo,
  deadline: DeadlineDemo,
  decide: DecideDemo,
} satisfies Record<LandingDemoKind, (props: DemoProps) => ReactNode>;

export type LandingDemoPictureProps = DemoProps & { kind: LandingDemoKind };

/** 実演 1 つ分。ルームの部品は重いので、LP は場面が近づいてからこのファイルを読み込む。 */
export function LandingDemoPicture({
  kind,
  ...props
}: LandingDemoPictureProps) {
  const Demo = DEMOS[kind];
  return <Demo {...props} />;
}

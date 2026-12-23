"use client";

import { useTranslations } from "next-intl";
// メンバー一覧・進行状態・タイマーのサーバーメッセージ適用の hook。
// ロビーとボードの両方で使う（ロビーはタイマーを表示しないが、状態の畳み込みは
// 共通のまま害がない）。畳み込みの実体は room-reducer.ts の純関数群。
// 参加者の出入りは画面のアバターで分かるので、通知は出さない（両画面で同じ方針）。
import { useCallback, useRef, useState } from "react";
import type { BoardBranch } from "@/contracts/board-branch";
import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "@/contracts/board-features";
import type { BoardImage } from "@/contracts/board-image";
import { type BoardMode, DEFAULT_BOARD_MODE } from "@/contracts/board-mode";
import type { BoardShape } from "@/contracts/board-shape";
import type { BoardStroke } from "@/contracts/board-stroke";
import type {
  GraphCardPosition,
  OutcomeItemPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { DemoRoom } from "@/contracts/demo-room";
import type { FlowSteps } from "@/contracts/flow-steps";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import { DEFAULT_NOTE_STYLE, type NoteStyle } from "@/contracts/note-style";
import type { RoomPhase } from "@/contracts/phase";
import type {
  AiSeat,
  ServerMessage,
  SharingState,
  TimerState,
} from "@/contracts/room-protocol";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import type { WritingInterview } from "@/contracts/writing-interview";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { countBand } from "@/lib/analytics/count-band";
import type { SizedPrdCard } from "./prd-card-size";
import { roomStepKey, roomStepProperties } from "./room-analytics";
import { roomNotify } from "./room-notify";
import {
  type AdvanceNoticeClientState,
  applyAdvanceNoticeServerMessage,
  applyAiSeatsServerMessage,
  applyAuthorNamesServerMessage,
  applyBoardBranchServerMessage,
  applyBoardBranchSideServerMessage,
  applyBoardFeaturesServerMessage,
  applyBoardImageServerMessage,
  applyBoardModeServerMessage,
  applyBoardShapeServerMessage,
  applyBoardStrokeServerMessage,
  applyCarryoverServerMessage,
  applyContinuationServerMessage,
  applyDecisionServerMessage,
  applyFlowStepsServerMessage,
  applyGraphPositionsServerMessage,
  applyIdeaMapServerMessage,
  applyIdeaMapSettingsServerMessage,
  applyMemberServerMessage,
  applyNoteStyleServerMessage,
  applyOutcomeItemPositionsServerMessage,
  applyOutcomePublishedServerMessage,
  applyPhaseProgressServerMessage,
  applyPhaseServerMessage,
  applyPrdCardServerMessage,
  applySharingServerMessage,
  applySkippedStepsServerMessage,
  applyStartPhaseServerMessage,
  applyStepMinutesServerMessage,
  applyTimerServerMessage,
  applyVotingCompletionServerMessage,
  applyWritingInterviewServerMessage,
  type Carryover,
  type Decision,
  type IdeaMapClientState,
  INITIAL_ADVANCE_NOTICE,
  INITIAL_IDEA_MAP_STATE,
  INITIAL_PHASE_PROGRESS,
  type Member,
  type PhaseProgressState,
  type TimerClientState,
} from "./room-reducer";
import { isPhoneBoardNow } from "./use-wide-board";

export type UseRoomStateResult = {
  sharing: SharingState | null;
  members: Member[];
  authorNames: ReadonlyMap<string, string>;
  phase: RoomPhase;
  phaseRevision: number;
  isAdditionalWriting: boolean;
  rollbackTarget: RoomPhase | null;
  rollbackRevision: number;
  decision: Decision | null;
  outcomePublished: boolean;
  // この画面を開いている間に完了した（入り直しの snapshot では付かない）。
  completedHere: boolean;
  ideaMap: IdeaMapClientState;
  carryovers: Carryover[];
  timer: TimerState;
  timerServerOffsetMs: number;
  timerUpdateVersion: number;
  completedVoterIds: string[];
  progress: PhaseProgressState;
  // 待機室で変えたステップの時間。変えていないステップは含まない。
  stepMinutes: StepMinutesMap;
  ideaMapSettings: IdeaMapSettings;
  skippedSteps: SkippedSteps;
  // ルームのステップの並び（ADR 0045）。並びを配らない旧サーバーでは null。
  flowSteps: FlowSteps | null;
  boardMode: BoardMode;
  // 始めるフェーズ（課題から／アイデアから）。
  startPhase: StartPhase;
  // 展示のデモのルーム。ふつうのルームでは null、snapshot が届く前は undefined。
  demo: DemoRoom | null | undefined;
  strokes: BoardStroke[];
  shapes: BoardShape[];
  images: BoardImage[];
  branches: BoardBranch[];
  /** 根の左へ伸ばした枝の子（マインドマップ）。 */
  leftBranches: ReadonlySet<string>;
  // 成果から続けたルームの、引き継いだ札と元の成果。続きのルームでなければ null。
  continuation: RoomContinuation | null;
  // 続きのキャンバスの PRD の札（ADR 0052）。置いていない・続きのルームでなければ null。
  prdCard: SizedPrdCard | null;
  /** 続きのキャンバスで動かした AI と PRD のカードの位置（ADR 0059）。 */
  graphPositions: GraphCardPosition[];
  outcomeItemPositions: OutcomeItemPosition[];
  boardFeatures: BoardFeatures;
  noteStyle: NoteStyle;
  // 参加者がつないだ AI の席（ADR 0055）。参加者一覧に出す。
  aiSeats: readonly AiSeat[];
  writingInterviews: readonly WritingInterview[];
  // 進行中の予告と、残り時間の表示に使うサーバー時刻との差。
  advanceNotice: AdvanceNoticeClientState;
  // スマホ縦で、予告が「まって！」で止まったことを読み上げだけで知らせる文。無ければ空。
  advanceNoticeAnnouncement: string;
  applyMessage: (message: ServerMessage, receivedAt?: number) => void;
};

export function useRoomState(options: {
  // SSR 時にサーバーから取得した初期状態。再接続時の flicker を抑える。
  initialMembers: Member[];
  initialPhase: RoomPhase;
}): UseRoomStateResult {
  const t = useTranslations("app.notifications") as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const holdLabel = useTranslations("app.boardAdvanceNotice")("hold");
  const [sharing, setSharing] = useState<SharingState | null>(null);
  const [members, setMembers] = useState<Member[]>(options.initialMembers);
  const [authorNames, setAuthorNames] = useState<ReadonlyMap<string, string>>(
    () => new Map(options.initialMembers.map((m) => [m.userId, m.name])),
  );
  const [phase, setPhase] = useState<RoomPhase>(options.initialPhase);
  const [phaseRevision, setPhaseRevision] = useState(0);
  const [isAdditionalWriting, setIsAdditionalWriting] = useState(false);
  const [rollbackRevision, setRollbackRevision] = useState(0);
  const [rollbackTarget, setRollbackTarget] = useState<RoomPhase | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [outcomePublished, setOutcomePublished] = useState(false);
  const [completedHere, setCompletedHere] = useState(false);
  const [ideaMap, setIdeaMap] = useState<IdeaMapClientState>(
    INITIAL_IDEA_MAP_STATE,
  );
  const [carryovers, setCarryovers] = useState<Carryover[]>([]);
  const [completedVoterIds, setCompletedVoterIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<PhaseProgressState>(
    INITIAL_PHASE_PROGRESS,
  );
  const [stepMinutes, setStepMinutes] = useState<StepMinutesMap>({});
  const [skippedSteps, setSkippedSteps] = useState<SkippedSteps>([]);
  const [flowSteps, setFlowSteps] = useState<FlowSteps | null>(null);
  const [boardMode, setBoardMode] = useState<BoardMode>(DEFAULT_BOARD_MODE);
  const [startPhase, setStartPhase] = useState<StartPhase>(DEFAULT_START_PHASE);
  const [demo, setDemo] = useState<DemoRoom | null>();
  const [strokes, setStrokes] = useState<BoardStroke[]>([]);
  const [shapes, setShapes] = useState<BoardShape[]>([]);
  const [images, setImages] = useState<BoardImage[]>([]);
  const [branches, setBranches] = useState<BoardBranch[]>([]);
  const [leftBranches, setLeftBranches] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [continuation, setContinuation] = useState<RoomContinuation | null>(
    null,
  );
  const [prdCard, setPrdCard] = useState<SizedPrdCard | null>(null);
  const [graphPositions, setGraphPositions] = useState<GraphCardPosition[]>([]);
  const [outcomeItemPositions, setOutcomeItemPositions] = useState<
    OutcomeItemPosition[]
  >([]);
  const [boardFeatures, setBoardFeatures] = useState<BoardFeatures>(
    DEFAULT_BOARD_FEATURES,
  );
  const [noteStyle, setNoteStyle] = useState<NoteStyle>(DEFAULT_NOTE_STYLE);
  const [aiSeats, setAiSeats] = useState<readonly AiSeat[]>([]);
  const [writingInterviews, setWritingInterviews] = useState<
    readonly WritingInterview[]
  >([]);
  const [ideaMapSettings, setIdeaMapSettings] = useState<IdeaMapSettings>(
    DEFAULT_IDEA_MAP_SETTINGS,
  );
  const [advanceNotice, setAdvanceNotice] = useState<AdvanceNoticeClientState>(
    INITIAL_ADVANCE_NOTICE,
  );
  const [advanceNoticeAnnouncement, setAdvanceNoticeAnnouncement] =
    useState("");
  const [timerState, setTimerState] = useState<TimerClientState>({
    timer: { status: "idle" },
    serverOffsetMs: 0,
    timerUpdateVersion: 0,
  });
  // ref を同期更新して、連続メッセージ（再レンダー前）でも最新 members を
  // 引けるようにする（member_left の名前解決に必要）。
  const membersRef = useRef<Member[]>(options.initialMembers);
  // 計測で同じステップを2度数えないよう、最後に数えたステップ（phase:updated で知ったもの）を持つ。
  const stepKeyRef = useRef(roomStepKey(options.initialPhase));
  // 完了は1つの画面で1度だけ数える（同時に押すと公開の知らせが2通届くことがある）。
  const completedCountedRef = useRef(false);

  const applyMessage = useCallback(
    (message: ServerMessage, receivedAt = Date.now()) => {
      // 参加者の出入りは画面のアバターで分かるので、通知は出さない。
      const nextMembers = applyMemberServerMessage(membersRef.current, message);
      membersRef.current = nextMembers;
      setMembers(nextMembers);
      // どのステップまで進んだか・完了したかを数える。入り直し（snapshot）は数えない。
      // snapshot で鍵を合わせてはいけない。サーバーはステップを進めるとき、新しいステップの snapshot を
      // 送り直してから phase:updated を配るため、合わせると進行がすべて「同じステップ」に見えて数えられない。
      if (message.type === "phase:updated") {
        const key = roomStepKey(message.phase);
        if (key !== stepKeyRef.current) {
          stepKeyRef.current = key;
          const properties = roomStepProperties(
            message.phase,
            nextMembers.length,
          );
          if (properties)
            void captureAnalyticsEvent("room_step_entered", properties);
        }
      }
      if (
        message.type === "outcome:published" &&
        !completedCountedRef.current
      ) {
        completedCountedRef.current = true;
        void captureAnalyticsEvent("room_completed", {
          members: countBand(nextMembers.length),
        });
      }
      setAuthorNames((current) =>
        applyAuthorNamesServerMessage(current, message),
      );
      setSharing((current) => applySharingServerMessage(current, message));
      setPhase((current) => applyPhaseServerMessage(current, message));
      if (message.type === "snapshot" || message.type === "phase:updated") {
        setPhaseRevision(message.phaseRevision ?? 0);
        setIsAdditionalWriting(message.isAdditionalWriting ?? false);
        setRollbackTarget(message.rollbackTarget ?? null);
        if (
          message.type === "snapshot" ||
          message.rollbackRevision !== undefined
        )
          setRollbackRevision(message.rollbackRevision ?? 0);
      }
      if (message.type === "outcome:published") {
        setRollbackTarget(null);
        setCompletedHere(true);
      }
      setDecision((current) => applyDecisionServerMessage(current, message));
      setOutcomePublished((current) =>
        applyOutcomePublishedServerMessage(current, message),
      );
      setIdeaMap((current) => applyIdeaMapServerMessage(current, message));
      setCarryovers((current) => applyCarryoverServerMessage(current, message));
      setCompletedVoterIds((current) =>
        applyVotingCompletionServerMessage(current, message),
      );
      setProgress((current) =>
        applyPhaseProgressServerMessage(current, message),
      );
      setStepMinutes((current) =>
        applyStepMinutesServerMessage(current, message),
      );
      setIdeaMapSettings((current) =>
        applyIdeaMapSettingsServerMessage(current, message),
      );
      setSkippedSteps((current) =>
        applySkippedStepsServerMessage(current, message),
      );
      setFlowSteps((current) => applyFlowStepsServerMessage(current, message));
      setBoardMode((current) => applyBoardModeServerMessage(current, message));
      setStartPhase((current) =>
        applyStartPhaseServerMessage(current, message),
      );
      if (message.type === "snapshot") setDemo(message.demo ?? null);
      setStrokes((current) => applyBoardStrokeServerMessage(current, message));
      setShapes((current) => applyBoardShapeServerMessage(current, message));
      setImages((current) => applyBoardImageServerMessage(current, message));
      setBranches((current) => applyBoardBranchServerMessage(current, message));
      setLeftBranches((current) =>
        applyBoardBranchSideServerMessage(current, message),
      );
      setContinuation((current) =>
        applyContinuationServerMessage(current, message),
      );
      setPrdCard((current) => applyPrdCardServerMessage(current, message));
      setOutcomeItemPositions((current) =>
        applyOutcomeItemPositionsServerMessage(current, message),
      );
      setGraphPositions((current) =>
        applyGraphPositionsServerMessage(current, message),
      );
      setBoardFeatures((current) =>
        applyBoardFeaturesServerMessage(current, message),
      );
      setNoteStyle((current) => applyNoteStyleServerMessage(current, message));
      setAiSeats((current) => applyAiSeatsServerMessage(current, message));
      setWritingInterviews((current) =>
        applyWritingInterviewServerMessage(current, message),
      );
      setAdvanceNotice((current) =>
        applyAdvanceNoticeServerMessage(current, message, receivedAt),
      );
      // 予告が進行以外で消えた理由を知らせる。誰が止めたかは届かない。
      // スマホ縦は帯が消えたこととステップの表示で止まったと分かるので、「まって！」で止めた
      // 知らせは見た目に出さず、読み上げだけにする（予告を出した人が抜けて止まったときも同じ理由で届き、同じ扱い）。
      // 次の予告で空に戻し、同じ文でも読み直させる。
      const endedReason =
        message.type === "phase:notice" && message.notice === null
          ? message.reason
          : undefined;
      const announceOnly =
        (endedReason === "held" || endedReason === "withdrawn") &&
        isPhoneBoardNow();
      if (announceOnly)
        setAdvanceNoticeAnnouncement(
          endedReason === "held"
            ? t("advanceNoticeHeld", { hold: holdLabel })
            : t("advanceNoticeWithdrawn"),
        );
      else if (
        message.type === "phase:notice" ||
        message.type === "phase:updated" ||
        // 切断中に始まった次の予告は snapshot で届く。
        message.type === "snapshot"
      )
        setAdvanceNoticeAnnouncement("");
      if (endedReason !== undefined && !announceOnly) {
        if (endedReason === "held") roomNotify.advanceNoticeHeld(t, holdLabel);
        else if (endedReason === "withdrawn")
          roomNotify.advanceNoticeWithdrawn(t);
        else if (endedReason === "unmet") roomNotify.advanceNoticeUnmet(t);
      }
      setTimerState((current) =>
        applyTimerServerMessage(current, message, receivedAt),
      );
    },
    [holdLabel, t],
  );

  return {
    sharing,
    members,
    authorNames,
    phase,
    phaseRevision,
    isAdditionalWriting,
    rollbackTarget,
    rollbackRevision,
    decision,
    outcomePublished,
    completedHere,
    ideaMap,
    carryovers,
    timer: timerState.timer,
    timerServerOffsetMs: timerState.serverOffsetMs,
    timerUpdateVersion: timerState.timerUpdateVersion,
    completedVoterIds,
    progress,
    stepMinutes,
    ideaMapSettings,
    skippedSteps,
    flowSteps,
    boardMode,
    startPhase,
    demo,
    strokes,
    shapes,
    images,
    branches,
    leftBranches,
    continuation,
    prdCard,
    graphPositions,
    outcomeItemPositions,
    boardFeatures,
    noteStyle,
    aiSeats,
    writingInterviews,
    advanceNotice,
    advanceNoticeAnnouncement,
    applyMessage,
  };
}

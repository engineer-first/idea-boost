"use client";

import { useTranslations } from "next-intl";
// メンバー一覧・進行状態・タイマーのサーバーメッセージ適用の hook。
// ロビーとボードの両方で使う（ロビーはタイマーを表示しないが、状態の畳み込みは
// 共通のまま害がない）。畳み込みの実体は room-reducer.ts の純関数群。
// 入退出 toast（memberJoined / memberLeft）もここで出す — 両画面で同一の方針。
import { useCallback, useRef, useState } from "react";
import type { BoardBranch } from "@/contracts/board-branch";
import {
  type BoardFeatures,
  DEFAULT_BOARD_FEATURES,
} from "@/contracts/board-features";
import { type BoardMode, DEFAULT_BOARD_MODE } from "@/contracts/board-mode";
import type { BoardStroke } from "@/contracts/board-stroke";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import { DEFAULT_NOTE_STYLE, type NoteStyle } from "@/contracts/note-style";
import type { RoomPhase } from "@/contracts/phase";
import type {
  ServerMessage,
  SharingState,
  TimerState,
} from "@/contracts/room-protocol";
import type { SkippedSteps } from "@/contracts/skipped-steps";
import { DEFAULT_START_PHASE, type StartPhase } from "@/contracts/start-phase";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { countBand } from "@/lib/analytics/count-band";
import { roomStepKey, roomStepProperties } from "./room-analytics";
import { roomNotify } from "./room-notify";
import {
  type AdvanceNoticeClientState,
  applyAdoptionFocusServerMessage,
  applyAdvanceNoticeServerMessage,
  applyAuthorNamesServerMessage,
  applyBoardBranchServerMessage,
  applyBoardFeaturesServerMessage,
  applyBoardModeServerMessage,
  applyBoardStrokeServerMessage,
  applyCarryoverServerMessage,
  applyDecisionServerMessage,
  applyIdeaMapServerMessage,
  applyIdeaMapSettingsServerMessage,
  applyMemberServerMessage,
  applyNoteStyleServerMessage,
  applyOutcomePublishedServerMessage,
  applyPhaseProgressServerMessage,
  applyPhaseServerMessage,
  applySharingServerMessage,
  applySkippedStepsServerMessage,
  applyStartPhaseServerMessage,
  applyStepMinutesServerMessage,
  applyTimerServerMessage,
  applyVotingCompletionServerMessage,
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
  ideaMap: IdeaMapClientState;
  adoptionFocusNoteId: string | null;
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
  boardMode: BoardMode;
  // 始めるフェーズ（課題から／アイデアから）。
  startPhase: StartPhase;
  strokes: BoardStroke[];
  branches: BoardBranch[];
  boardFeatures: BoardFeatures;
  noteStyle: NoteStyle;
  // 進行中の予告と、残り時間の表示に使うサーバー時刻との差。
  advanceNotice: AdvanceNoticeClientState;
  applyMessage: (message: ServerMessage, receivedAt?: number) => void;
};

export function useRoomState(options: {
  // SSR 時にサーバーから取得した初期状態。再接続時の flicker を抑える。
  initialMembers: Member[];
  initialPhase: RoomPhase;
  // 外した本人かどうかで退出 toast の文言を言い分ける。
  currentUserId?: string;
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
  const [ideaMap, setIdeaMap] = useState<IdeaMapClientState>(
    INITIAL_IDEA_MAP_STATE,
  );
  const [adoptionFocusNoteId, setAdoptionFocusNoteId] = useState<string | null>(
    null,
  );
  const [carryovers, setCarryovers] = useState<Carryover[]>([]);
  const [completedVoterIds, setCompletedVoterIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<PhaseProgressState>(
    INITIAL_PHASE_PROGRESS,
  );
  const [stepMinutes, setStepMinutes] = useState<StepMinutesMap>({});
  const [skippedSteps, setSkippedSteps] = useState<SkippedSteps>([]);
  const [boardMode, setBoardMode] = useState<BoardMode>(DEFAULT_BOARD_MODE);
  const [startPhase, setStartPhase] = useState<StartPhase>(DEFAULT_START_PHASE);
  const [strokes, setStrokes] = useState<BoardStroke[]>([]);
  const [branches, setBranches] = useState<BoardBranch[]>([]);
  const [boardFeatures, setBoardFeatures] = useState<BoardFeatures>(
    DEFAULT_BOARD_FEATURES,
  );
  const [noteStyle, setNoteStyle] = useState<NoteStyle>(DEFAULT_NOTE_STYLE);
  const [ideaMapSettings, setIdeaMapSettings] = useState<IdeaMapSettings>(
    DEFAULT_IDEA_MAP_SETTINGS,
  );
  const [advanceNotice, setAdvanceNotice] = useState<AdvanceNoticeClientState>(
    INITIAL_ADVANCE_NOTICE,
  );
  const [timerState, setTimerState] = useState<TimerClientState>({
    timer: { status: "idle" },
    serverOffsetMs: 0,
    timerUpdateVersion: 0,
  });
  // ref を同期更新して、連続メッセージ（再レンダー前）でも最新 members を
  // 引けるようにする（member_left の名前解決に必要）。
  const membersRef = useRef<Member[]>(options.initialMembers);
  // 計測で同じステップを2度数えないよう、最後に見たステップを持つ（入り直しの snapshot でも合わせる）。
  const stepKeyRef = useRef(roomStepKey(options.initialPhase));
  // 完了は1つの画面で1度だけ数える（同時に押すと公開の知らせが2通届くことがある）。
  const completedCountedRef = useRef(false);
  const { currentUserId } = options;

  const applyMessage = useCallback(
    (message: ServerMessage, receivedAt = Date.now()) => {
      // member_joined / member_left は自分以外の参加者から届く通知。
      // 自分自身の参加・退出はサーバから届かない（broadcastToAllExcept）。
      if (message.type === "member_joined") {
        roomNotify.memberJoined(message.member.name, t);
      }
      if (message.type === "member_left") {
        // member_left は userId のみなので、除去前の members から名前を引く。
        const left = membersRef.current.find(
          (m) => m.userId === message.userId,
        );
        if (left && message.removedByUserId) {
          roomNotify.memberRemoved(
            left.name,
            message.removedByUserId === currentUserId,
            t,
          );
        } else if (left) {
          roomNotify.memberLeft(left.name, t);
        }
      }
      const nextMembers = applyMemberServerMessage(membersRef.current, message);
      membersRef.current = nextMembers;
      setMembers(nextMembers);
      // どのステップまで進んだか・完了したかを数える。入り直し（snapshot）は数えず、今のステップだけ合わせる。
      if (message.type === "snapshot")
        stepKeyRef.current = roomStepKey(message.phase);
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
      if (message.type === "outcome:published") setRollbackTarget(null);
      setDecision((current) => applyDecisionServerMessage(current, message));
      setOutcomePublished((current) =>
        applyOutcomePublishedServerMessage(current, message),
      );
      setIdeaMap((current) => applyIdeaMapServerMessage(current, message));
      setAdoptionFocusNoteId((current) =>
        applyAdoptionFocusServerMessage(current, message),
      );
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
      setBoardMode((current) => applyBoardModeServerMessage(current, message));
      setStartPhase((current) =>
        applyStartPhaseServerMessage(current, message),
      );
      setStrokes((current) => applyBoardStrokeServerMessage(current, message));
      setBranches((current) => applyBoardBranchServerMessage(current, message));
      setBoardFeatures((current) =>
        applyBoardFeaturesServerMessage(current, message),
      );
      setNoteStyle((current) => applyNoteStyleServerMessage(current, message));
      setAdvanceNotice((current) =>
        applyAdvanceNoticeServerMessage(current, message, receivedAt),
      );
      // 予告が進行以外で消えた理由を知らせる。誰が止めたかは届かない。
      if (message.type === "phase:notice" && message.notice === null) {
        if (message.reason === "held")
          roomNotify.advanceNoticeHeld(t, holdLabel);
        else if (message.reason === "withdrawn")
          roomNotify.advanceNoticeWithdrawn(t);
        else if (message.reason === "unmet") roomNotify.advanceNoticeUnmet(t);
      }
      setTimerState((current) =>
        applyTimerServerMessage(current, message, receivedAt),
      );
    },
    [currentUserId, holdLabel, t],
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
    ideaMap,
    adoptionFocusNoteId,
    carryovers,
    timer: timerState.timer,
    timerServerOffsetMs: timerState.serverOffsetMs,
    timerUpdateVersion: timerState.timerUpdateVersion,
    completedVoterIds,
    progress,
    stepMinutes,
    ideaMapSettings,
    skippedSteps,
    boardMode,
    startPhase,
    strokes,
    branches,
    boardFeatures,
    noteStyle,
    advanceNotice,
    applyMessage,
  };
}

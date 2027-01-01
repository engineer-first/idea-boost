"use client";

// ボード画面の進行レールと操作 HUD。

import {
  Check,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Flag,
  Lock,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Undo2,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useToasterCardLook } from "@/components/ui/sonner";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import { defaultStepKeyOf } from "@/contracts/flow-steps";
import {
  isIdeaMappingStep,
  isPersonalWritingStep,
  isPhaseStep,
  isResultStep,
  isSharingStep,
  isVotingStep,
  type RoomPhase,
} from "@/contracts/phase";
import type {
  Carryover,
  SharingState,
  TimerState,
} from "@/contracts/room-protocol";
import { canWaitForSharingGuide } from "@/contracts/sharing-guide";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { AiConnectButton } from "@/features/ai-connect";
import { SignOutControl } from "@/features/auth";
import {
  buildInviteMessage,
  CopyInviteButton,
  InviteUrlActions,
} from "@/features/invite";
import {
  MemberAvatar,
  MemberColorChip,
  MemberSelection,
  NOTE_COLOR_NAMES,
} from "@/features/room-members";
import { canRestartWriting } from "../logic/back-actions";
import type { RoomScreenConnectionStatus } from "../logic/connection-status";
import { useFreeBoardRoom } from "../logic/free-board-room-context";
import { isIdeaMapViewportStep } from "../logic/idea-value-feasibility-map";
import {
  INITIAL_PHASE_PROGRESS,
  type Member,
  type PhaseProgressState,
} from "../logic/room-reducer";
import { getStepGuideReferenceSlides } from "../logic/step-guide-copy";
import { getStepTimerDurationMs } from "../logic/step-minutes";
import { usePhoneStepBarBottom } from "../logic/use-phone-top-row";
import type { RoomEntryLockControls } from "../logic/use-room-entry-lock";
import { useRoomTimerSounds } from "../logic/use-room-timer-sounds";
import { useSharingReclaim } from "../logic/use-sharing-reclaim";
import { useStepBarFolded } from "../logic/use-step-bar-folded";
import {
  usePhoneBoard,
  useSharingAnnouncementVisible,
  useWideBoard,
} from "../logic/use-wide-board";
import { BoardContext } from "../molecules/board-context";
import { BoardFailureNotice } from "../molecules/board-failure-notice";
import { BoardHintButton } from "../molecules/board-hint-button";
import { BoardHomeCorner } from "../molecules/board-home-link";
import { useDemoLeadsNext } from "../molecules/demo-bar-context";
import {
  type FreeBoardDecideProps,
  type FreeBoardGroupingProps,
  type FreeBoardPresentationProps,
  FreeBoardSessionControl,
  type FreeBoardSessionControlProps,
} from "../molecules/free-board-session-control";
import {
  NextStepButton,
  type NextStepWaiting,
} from "../molecules/next-step-button";
import { NoticeFade } from "../molecules/notice-fade";
import { PhaseRollbackDialog } from "../molecules/phase-rollback-dialog";
import {
  PhaseStepTrail,
  type PhaseStepTrailRestartWriting,
} from "../molecules/phase-step-trail";
import { RoomConnectionNotice } from "../molecules/room-connection-notice";
import { RunoffStartButton } from "../molecules/runoff-start-button";
import { SharingAnnouncement } from "../molecules/sharing-announcement";
import { SharingPresenter } from "../molecules/sharing-presenter";
import { useBoardStartPhase } from "../molecules/skipped-steps-context";
import {
  type StepGuideController,
  StepOneOnboardingSlide,
} from "../molecules/step-one-onboarding-slide";
import {
  TimerSoundControl,
  TimerSoundVolume,
} from "../molecules/timer-sound-control";
import styles from "./room-board-header.module.css";
import { RoomTimer } from "./room-timer";
import { RoomTimerGauge } from "./room-timer-gauge";

const NO_STEP_MINUTES: StepMinutesMap = {};

export type RoomBoardHeaderProps = {
  children?: ReactNode;
  /** 先生のヒント。スマホ縦では吹き出しでなく、現在地の右のボタンからシートで出す。 */
  characterMessage?: string | null;
  /** スマホ縦で、ヒントのシートから「考えるヒント」を開く。無いステップでは渡さない。 */
  onOpenHelp?: () => void;
  /** 中央のステップの部品の裏からのぞくキャラクター。部品をたたんでいる間・誰かが発表している間は出さない。 */
  stepBarPeek?: ReactNode;
  hasMoveHistory?: boolean;
  onOpenFeedback?: (returnFocusTo: HTMLButtonElement | null) => void;
  hmwDecidedIssue: string | null;
  decidedHmw: string | null;
  issueReference?: Carryover | null;
  hmwReference?: Carryover | null;
  loginReturnHref?: string;
  inviteCode: string;
  inviteUrl: string;
  // 成果から続けたルームは元の成果を見返せる人だけが入れるので、招待を出さない（ADR 0044）。
  inviteAvailable?: boolean;
  phase: RoomPhase;
  phaseRevision?: number;
  rollbackTarget?: RoomPhase | null;
  onRollbackPhase?: () => void;
  /** 渡したとき、戻れる間は広い画面のステップバーの終えた「個人」から個人に戻って書き足せる。 */
  onRestartWriting?: () => void;
  /**
   * 渡したとき、決定のステップで「次のステップへ」の隣に決選投票を置く。押すと決選投票に使う付箋を選ぶ。
   * 下の台（通常・決定・除外）と競り合わないよう、台には置かない（2026-12-15 のオーナーの指摘）。
   */
  runoff?: { disabled: boolean; onStart: () => void };
  sharing?: SharingState | null;
  hasNoUnsharedNotes?: boolean;
  onSharingStart?: (durationMs: number) => void;
  onSharingAdvance?: (outcome: "done" | "passed") => void;
  /** 「次の人へ」を押し間違えた本人が、自分の番に戻す。 */
  onSharingReclaim?: () => void;
  /** 発表者の案内の中に並べる、聞く人のリアクション。 */
  sharingReactionChoices?: (disabled: boolean) => ReactNode;
  timer: TimerState;
  timerServerOffsetMs: number;
  timerUpdateVersion?: number;
  // 待機室で変えたステップの時間。ステップに入ったときのタイマーの長さに使う。
  stepMinutes?: StepMinutesMap;
  // ハイドレーション対策込みの「操作を止めるべきか」。判定は view の責務。
  isDisconnected: boolean;
  /** フェーズの変わり目の動きの間。ステップガイドは動きが終わってから開く。 */
  isPhaseTransitioning?: boolean;
  /**
   * 今のステップのガイドが済んだ（閉じた、または見たことがあって開かなかった）ときに、ステップの鍵を返す。
   * ガイドが全面を覆う間に出すと隠れる知らせを、閉じてから出すのに使う。
   */
  onStepGuideSettled?: (phaseKey: string) => void;
  connectionStatus: RoomScreenConnectionStatus;
  // 本人が直す必要のある失敗。接続の案内と同じ所に、閉じるか状態が届き直すまで出す。
  failureNotice?: {
    message: string;
    onDismiss: () => void;
    // info は失敗ではない案内（前のルームから抜けた）。
    tone?: "failure" | "info";
  } | null;
  members: Member[];
  // 自分の AI として入った席の数。名前も持ち主も出さず、人の数には入れない。
  aiSeatCount?: number;
  currentUserId: string;
  completedVoterIds?: ReadonlyArray<string>;
  // 自分がこの投票で 1 票でも入れたか。接続中が自分 1 人なら、それで投票がそろったとみなす（ADR 0037）。
  hasCastVote?: boolean;
  progress?: PhaseProgressState;
  // 進行中の予告があるか。予告の間は「次のステップへ」をもう一度押せない。
  advanceNoticeActive?: boolean;
  // 自分が「まって！」で予告を止めた後。準備ができたら自分で押すよう、次へを光らせる。
  nextEmphasized?: boolean;
  isNextPhasePending: boolean;
  onEditSelf?: () => void;
  roomName?: string | null;
  // ルームの状態が届いたか。届く前の null を「テーマ未設定」と区別する。
  roomNameLoaded?: boolean;
  onRenameRoom?: () => void;
  roomNameDisabled?: boolean;
  // 入室の締め切り。招待の中で、参加者なら誰でも切り替えられる。
  entryLock?: RoomEntryLockControls;
  onSelectMember?: (userId: string) => void;
  isRemovingMember?: boolean;
  // 「次のステップへ」を進められない状態（決定待ち・次ステップ未実装など）。
  // 判定は view の責務で、ここでは受け取った状態で無効化するだけ。
  isNextPhaseBlocked: boolean;
  hasCurrentDecision?: boolean;
  hasFinalDecision: boolean;
  // 流れの最後のステップか（完了のボタンを出す所）。渡さなければ今と同じく 3-5。
  isFinalStep?: boolean;
  outcomePublished: boolean;
  isLeaving: boolean;
  sessionKind?: "guest" | "account";
  signOutAction?: () => Promise<void>;
  onShowOutcome?: () => void;
  onPublishOutcome: () => void;
  onLeaveClick: () => void;
  onNextPhase: () => void;
  onTimerStart: (durationMs: number) => void;
  onTimerPause: () => void;
  onTimerResume: () => void;
  onTimerExtend: () => void;
  onTimerStop: () => void;
  /** フリーボードだけ：タイマーを始める前に戻す。 */
  onTimerReset?: () => void;
  /** フリーボードの投票モード。右上の「タイマー・投票・決定」から出入りする。 */
  freeVoting?: boolean;
  onFreeVoteToggle?: () => void;
  /** フリーボードの決定するモード。投票と同じく右上から出入りし、決めた付箋はそこで取り消せる。 */
  freeDecide?: FreeBoardDecideProps;
  /** フリーボードのグループ分けを使うか。投票と同じく右上の欄で切り替える。 */
  freeGrouping?: FreeBoardGroupingProps;
  /** フリーボードの発表（ADR 0048）。右上の欄から始め、やめる。 */
  freePresentation?: FreeBoardPresentationProps;
  /** キャラが差し出した道具から、右上の欄をその道具の節で開く頼み。 */
  freeToolRequest?: FreeBoardSessionControlProps["openRequest"];
  /** 発表中・発表の後に出す、今の発表者と順番の欄。 */
  freePresentationStatus?: ReactNode;
};

export function RoomBoardHeader({
  children,
  aiSeatCount = 0,
  hasCastVote = false,
  characterMessage,
  onOpenHelp,
  stepBarPeek,
  hasMoveHistory = false,
  onOpenFeedback,
  hmwDecidedIssue,
  decidedHmw,
  issueReference,
  hmwReference,
  loginReturnHref,
  inviteCode,
  inviteUrl,
  inviteAvailable = true,
  phase,
  phaseRevision = 0,
  rollbackTarget = null,
  onRollbackPhase,
  onRestartWriting,
  runoff,
  sharing = null,
  hasNoUnsharedNotes = false,
  onSharingStart,
  onSharingAdvance,
  onSharingReclaim,
  sharingReactionChoices,
  timer,
  timerServerOffsetMs,
  timerUpdateVersion = 0,
  stepMinutes = NO_STEP_MINUTES,
  isDisconnected,
  isPhaseTransitioning = false,
  onStepGuideSettled,
  connectionStatus,
  failureNotice,
  members,
  currentUserId,
  completedVoterIds = [],
  progress = INITIAL_PHASE_PROGRESS,
  advanceNoticeActive = false,
  nextEmphasized = false,
  isNextPhasePending,
  onSelectMember,
  onEditSelf,
  roomName,
  roomNameLoaded = true,
  onRenameRoom,
  roomNameDisabled,
  entryLock,
  isRemovingMember = false,
  isNextPhaseBlocked,
  hasFinalDecision,
  isFinalStep: finalStep,
  outcomePublished,
  isLeaving,
  signOutAction,
  sessionKind,
  onShowOutcome,
  onPublishOutcome,
  onLeaveClick,
  onNextPhase,
  onTimerStart,
  onTimerPause,
  onTimerResume,
  onTimerExtend,
  onTimerReset,
  freeVoting = false,
  onFreeVoteToggle,
  freeDecide,
  freeGrouping,
  freePresentation,
  freeToolRequest,
  freePresentationStatus,
}: RoomBoardHeaderProps) {
  const memberColorChipIdPrefix = useId();
  const t = useTranslations("app.boardHeader");
  const nextPhaseMessages = useTranslations("app.boardNextPhase");
  const contextMessages = useTranslations("app.boardContext");
  const sharingMessages = useTranslations("app.boardSharing");
  const locale = useLocale() === "en" ? "en" : "ja";
  const controlsAreaRef = useRef<HTMLDivElement>(null);
  const isIdeaMapWorkspaceStep =
    isPhaseStep(phase, 3, 2) || isIdeaMappingStep(phase);
  const freeBoardRoom = useFreeBoardRoom();
  const usesIdeaMapViewport = isIdeaMapViewportStep(phase, freeBoardRoom);
  useEffect(() => {
    const area = controlsAreaRef.current;
    const header = area?.closest<HTMLElement>(
      '[data-testid="board-header-row"]',
    );
    const board = header?.closest<HTMLElement>(
      '[data-testid="room-board-view-root"]',
    );
    if (!area || !header) return;
    function updateBoardLayoutOffsets(): void {
      const notice =
        connectionStatus === "open" && !failureNotice
          ? null
          : area?.querySelector<HTMLElement>(
              '[data-testid="board-connection-status"],[data-testid="board-failure-notice"]',
            );
      if (!header) return;
      const bottom = notice
        ? notice.getBoundingClientRect().bottom -
          header.getBoundingClientRect().top +
          8
        : 0;
      header.style.setProperty("--board-connection-guide-top", `${bottom}px`);
      // 付箋一覧にも案内の実寸を予約し、一覧の上端やスクロールを覆わない。
      const dockTop =
        notice && board
          ? notice.getBoundingClientRect().bottom -
            board.getBoundingClientRect().top +
            8
          : 0;
      board?.style.setProperty(
        "--board-connection-notice-bottom",
        `${dockTop}px`,
      );
      const location = header.querySelector<HTMLElement>(
        '[data-testid="board-location-card"]',
      );
      if (location) {
        header.style.setProperty(
          "--board-location-top",
          `${location.getBoundingClientRect().top}px`,
        );
        // 一覧はスロットの上に展開するため、周辺配置には常設部分の高さだけを使う。
        header.style.setProperty(
          "--board-location-height",
          `${location.parentElement?.getBoundingClientRect().height ?? 80}px`,
        );
      }
    }
    updateBoardLayoutOffsets();
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(updateBoardLayoutOffsets);
    observer?.observe(area);
    const location = header.querySelector<HTMLElement>(
      '[data-testid="board-location-card"]',
    );
    if (location?.parentElement) observer?.observe(location.parentElement);
    window.addEventListener("resize", updateBoardLayoutOffsets);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateBoardLayoutOffsets);
      header.style.removeProperty("--board-connection-guide-top");
      header.style.removeProperty("--board-location-top");
      header.style.removeProperty("--board-location-height");
      board?.style.removeProperty("--board-connection-notice-bottom");
    };
  }, [connectionStatus, failureNotice]);
  const activeSharing = isSharingStep(phase) ? sharing : null;
  const transitioning = activeSharing?.startsAt != null;
  const presenter =
    activeSharing?.currentIndex != null
      ? activeSharing.order[activeSharing.currentIndex]
      : null;
  const canStartSharing =
    presenter !== null || activeSharing?.status === "ready";
  const canAdvanceSharing = presenter !== null;
  const isLastPresenter =
    activeSharing?.status === "active" &&
    activeSharing.currentIndex !== null &&
    activeSharing.currentIndex === activeSharing.order.length - 1;
  const canCompleteSharing = activeSharing?.status === "complete";
  const sharingDuration = activeSharing?.durationMs ?? 180000;
  const [roomMenuOpen, setRoomMenuOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const canSelectMember = !outcomePublished && onSelectMember;
  const roomActionDisabled =
    isDisconnected || isNextPhasePending || isRemovingMember || isLeaving;
  const roomMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const roomMenuContentRef = useRef<HTMLDivElement>(null);
  const inviteContentRef = useRef<HTMLDivElement>(null);
  const feedbackOpening = useRef(false);
  // スマホ縦で「…」から参加者一覧を開くとき。メニューが閉じてフォーカスを戻すと一覧が外を
  // 押されたとみなして閉じるので、戻さずに閉じ終わってから一覧を開く。
  const membersOpening = useRef(false);
  useEffect(() => {
    if (!roomMenuOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        roomMenuTriggerRef.current?.contains(target) ||
        roomMenuContentRef.current?.contains(target) ||
        inviteContentRef.current?.contains(target) ||
        (target instanceof Element &&
          target.closest("[data-phase-rollback-dialog]"))
      )
        return;
      // ボードのパン開始はpointerdownの伝播を止めるため、その前に判定する。
      // 元のクリックやドラッグは消費せず、通常の操作へ渡す。
      setRoomMenuOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () =>
      document.removeEventListener(
        "pointerdown",
        handleOutsidePointerDown,
        true,
      );
  }, [roomMenuOpen]);
  const isCurrentVotingStep = isVotingStep(phase);
  const votingAlone =
    progress.connectedUserIds.length === 1 &&
    progress.connectedUserIds[0] === currentUserId;
  const votesAllUsed =
    progress.connectedUserIds.length > 0 &&
    progress.connectedUserIds.every((userId) =>
      completedVoterIds.includes(userId),
    );
  // 投票がそろったか。「次のステップへ」はそろう前でも押せ（ADR 0069）、そろうと目を向ける。
  const votingSettled = (votingAlone && hasCastVote) || votesAllUsed;
  const isManualProgressStep = phase.kind === "step";
  const sharingCompletionDisabled =
    activeSharing !== null &&
    (activeSharing.status !== "active" ||
      transitioning ||
      presenter?.userId !== currentUserId ||
      !onSharingAdvance);
  const canPublishOutcome =
    hasFinalDecision &&
    !isDisconnected &&
    !isRemovingMember &&
    !isNextPhasePending &&
    !advanceNoticeActive;
  // 共有で発表者が交代する「次の人へ」。発表者本人だけが押せる。
  const handOffDisabled = roomActionDisabled || sharingCompletionDisabled;
  const sharingTurnKey =
    activeSharing?.status === "active"
      ? `${inviteCode}:${currentUserId}:${phaseRevision}:${activeSharing.revision}`
      : null;
  const [dismissedSharingTurnKey, setDismissedSharingTurnKey] = useState<
    string | null
  >(null);
  if (
    dismissedSharingTurnKey !== null &&
    (!hasNoUnsharedNotes || dismissedSharingTurnKey !== sharingTurnKey)
  ) {
    setDismissedSharingTurnKey(null);
  }
  const showSharingCompletionCue =
    hasNoUnsharedNotes &&
    sharingTurnKey !== null &&
    !handOffDisabled &&
    dismissedSharingTurnKey !== sharingTurnKey;
  // 狭幅でも本人を省略しない。順番は操作中の状態で変えない。
  const hudMembers = isManualProgressStep
    ? [...members].sort(
        (a, b) =>
          Number(b.userId === currentUserId) -
          Number(a.userId === currentUserId),
      )
    : members;
  const showVotingCompletion =
    isCurrentVotingStep &&
    members.length > 0 &&
    votesAllUsed &&
    !isDisconnected;
  // 参加者の並びに出す完了の印は、投票で票を使い切った人だけ。
  const completedMemberIds = isCurrentVotingStep ? completedVoterIds : [];
  const completionLabel = t("votingComplete");
  const nextStepDisabled =
    isDisconnected ||
    isNextPhasePending ||
    isNextPhaseBlocked ||
    (activeSharing !== null && !canCompleteSharing) ||
    isRemovingMember ||
    (canCompleteSharing && isLeaving) ||
    advanceNoticeActive;
  // いつでも押せるステップでは光らせない。投票がそろった・採用が決まった・共有が一巡した
  // ステップと、自分が予告を止めた後だけ目を向ける。
  const nextStepEmphasized =
    nextEmphasized ||
    (isCurrentVotingStep && votingSettled) ||
    isResultStep(phase) ||
    canCompleteSharing;
  const timerSoundControls = useRoomTimerSounds({
    timer,
    serverOffsetMs: timerServerOffsetMs,
    timerUpdateVersion,
    votingCompletion: {
      roundKey:
        isCurrentVotingStep && phase.kind === "step"
          ? `phase-${phase.phase}`
          : null,
      // 音は票を使い切ったときだけ（1 人が 1 票で進めるときは鳴らさない）。
      isComplete: isCurrentVotingStep && votesAllUsed,
      isDisconnected,
    },
  });
  // 紹介・案内は種類から引く（並べ替えたルームで、位置の別の種類の紹介を出さない）。
  const guidePhaseKey =
    phase.kind === "step" ? defaultStepKeyOf(phase) : "lobby";
  const automaticStarterId = progress.connectedUserIds
    .filter((id) => members.some((member) => member.userId === id))
    .sort()[0];
  const isAutomaticStarter = automaticStarterId === currentUserId;
  const [readyGuidePhaseKey, setReadyGuidePhaseKey] = useState<string | null>(
    null,
  );
  const requestedTimerStart = useRef<string | null>(null);
  // 最初のステップ（1-1、アイデアから始めた部屋は 3-1）は、案内を閉じてからタイマーを始める。
  const startPhase = useBoardStartPhase();
  const handleGuidePhaseReady = useCallback(
    (readyPhaseKey: string) => {
      if (readyPhaseKey === guidePhaseKey) setReadyGuidePhaseKey(readyPhaseKey);
    },
    [guidePhaseKey],
  );
  useEffect(() => {
    if (isDisconnected) {
      requestedTimerStart.current = null;
      return;
    }
    if (
      (isPhaseStep(phase, startPhase, 1) &&
        readyGuidePhaseKey !== guidePhaseKey) ||
      phase.kind !== "step" ||
      !isAutomaticStarter ||
      isRemovingMember ||
      isNextPhasePending ||
      outcomePublished ||
      timer.status !== "idle"
    )
      return;
    const startKey = `${inviteCode}:${currentUserId}:${phaseRevision}:${guidePhaseKey}:${activeSharing?.revision ?? ""}`;
    if (requestedTimerStart.current === startKey) return;
    if (isSharingStep(phase)) {
      if (
        activeSharing?.status === "ready" &&
        !transitioning &&
        onSharingStart
      ) {
        requestedTimerStart.current = startKey;
        onSharingStart(sharingDuration);
      }
      return;
    }
    requestedTimerStart.current = startKey;
    onTimerStart(getStepTimerDurationMs(phase, stepMinutes));
  }, [
    guidePhaseKey,
    phase,
    isAutomaticStarter,
    readyGuidePhaseKey,
    inviteCode,
    currentUserId,
    phaseRevision,
    isDisconnected,
    isRemovingMember,
    isNextPhasePending,
    outcomePublished,
    timer.status,
    activeSharing,
    transitioning,
    onSharingStart,
    sharingDuration,
    onTimerStart,
    stepMinutes,
    startPhase,
  ]);
  const stepGuideRef = useRef<StepGuideController>(null);
  const trailGuideTriggerRef = useRef<HTMLButtonElement>(null);
  const phoneHintButtonRef = useRef<HTMLButtonElement>(null);
  const handleInitialOnboardingReady = useCallback(() => {
    handleGuidePhaseReady(`${startPhase}-1`);
    onStepGuideSettled?.(guidePhaseKey);
  }, [handleGuidePhaseReady, startPhase, onStepGuideSettled, guidePhaseKey]);
  const isPhaseOnePrivateNoteEntry = isPhaseStep(phase, startPhase, 1);
  const isPhaseThreePrivateNoteEntry = isPhaseStep(phase, 3, 1);
  const isFinalStep = finalStep ?? isPhaseStep(phase, 3, 5);
  // 自由に並べたルーム（RoomDO が種類を添える）は、最後のステップがどの種類でも完了で終える。
  const completesHere =
    isFinalStep &&
    (isResultStep(phase) ||
      (phase.kind === "step" && phase.stepKind !== undefined));
  const currentMember = members.find(
    (member) => member.userId === currentUserId,
  );
  const leaveLabel = t(isLeaving ? "leaving" : "leave");

  // 接続の状態を受け取る前と、自分が切れて手元の接続一覧が古い間は、発表者の切断と言わない。
  const isPresenterDisconnected =
    presenter !== null &&
    !isDisconnected &&
    progress.progressRevision > 0 &&
    !progress.connectedUserIds.includes(presenter.userId);
  // 交代の瞬間だけでなく発表中ずっと出し、誰の番かをボードを見たまま分かるようにする。
  const isWideBoard = useWideBoard();
  // 広い画面の上中央の部品は、たたんで盤面を広く使える。たたんだ間は次へを右上の操作欄へ移す。
  const [stepBarFolded, setStepBarFolded] = useStepBarFolded();
  const showsStepBar = isWideBoard && !stepBarFolded;
  const stepBarFoldRef = useRef<HTMLButtonElement>(null);
  // たたむ・開くを押したボタンは入れ替わって消えるので、入れ替わった先へフォーカスを移す。
  const stepBarToggledRef = useRef(false);
  useEffect(() => {
    if (!stepBarToggledRef.current) return;
    stepBarToggledRef.current = false;
    (stepBarFolded
      ? trailGuideTriggerRef.current
      : stepBarFoldRef.current
    )?.focus({ preventScroll: true });
  }, [stepBarFolded]);
  const toggleStepBar = (folded: boolean) => {
    stepBarToggledRef.current = true;
    setStepBarFolded(folded);
  };
  const isPhoneBoard = usePhoneBoard();
  // スマホ縦では、先生の吹き出しと「進め方」を現在地の右の小さなボタンにまとめる（A1）。
  const usesPhoneHint = isPhoneBoard && phase.kind === "step";
  // スマホ縦の上の帯（案 B）：PC と同じステップの並びと、右端の「→」を上に置く。
  // 下の「引き上げて 次へ」は使わない。
  const usesPhoneStepBar = isPhoneBoard && phase.kind === "step";
  const phoneStepBarRef = useRef<HTMLDivElement>(null);
  usePhoneStepBarBottom(phoneStepBarRef);
  // 自分の番の間は、進め方の案内を重ねない。1人目が案内を読み終えるのを待っている間だけは別。
  const isOwnSharingTurn =
    activeSharing?.status === "active" &&
    presenter?.userId === currentUserId &&
    !canWaitForSharingGuide(activeSharing);
  const stepGuide = (
    <StepOneOnboardingSlide
      controllerRef={stepGuideRef}
      // スマホ縦も上の帯の今のステップから進め方を開くので、閉じたらそこへ戻す（案 B）。
      alternateTriggerRef={trailGuideTriggerRef}
      phaseKey={guidePhaseKey}
      userId={currentUserId}
      isReady={!isDisconnected && !isPhaseTransitioning}
      covered={isOwnSharingTurn}
      onReady={handleInitialOnboardingReady}
    />
  );
  const showsNextStep =
    phase.kind === "step" &&
    !completesHere &&
    (!activeSharing || canCompleteSharing);
  // 投票・採用を待つ間は理由の文を出さず、押せない形だけで示す（2026-12-04 のオーナーの指摘）。
  const nextStepWaiting: NextStepWaiting | undefined = isDisconnected
    ? { kind: "connection" }
    : undefined;
  // 戻れる間は、上部のナビの「個人」から個人に戻って書き足せる（#2036）。
  // 広い画面はステップバーの「✓ 個人」を、狭い画面は現在地カードの左端を使う。下部には出さない。
  const restartWriting: PhaseStepTrailRestartWriting | undefined =
    onRestartWriting && canRestartWriting(phase, sharing)
      ? {
          // ステップ・接続が変わったら、開いていた確認を閉じる。
          resetKey: `${phase.kind === "step" ? phase.phase : 0}:${phaseRevision}:${connectionStatus}`,
          disabled: isDisconnected || isRemovingMember || isLeaving,
          pending: isNextPhasePending,
          onConfirm: onRestartWriting,
        }
      : undefined;
  // 決選投票の入口。広い画面は上中央の帯の矢印の左、狭い画面は右上の操作欄に置く。
  const runoffButton = (appearance: "band" | "label") =>
    runoff && phase.kind === "step" ? (
      <RunoffStartButton
        phaseNumber={phase.phase}
        appearance={appearance}
        disabled={runoff.disabled}
        onStart={runoff.onStart}
      />
    ) : null;
  const nextStepButton = (appearance: "label" | "arrow") => (
    <NextStepButton
      key={`${phase.kind === "step" ? `${phase.phase}-${phase.step}` : "lobby"}:${phaseRevision}:${isDisconnected}`}
      waiting={nextStepWaiting}
      disabled={nextStepDisabled}
      emphasized={nextStepEmphasized}
      appearance={appearance}
      onPress={onNextPhase}
    />
  );
  // 3-5 の完了。広い画面では上部中央の帯の矢印の位置に置き、矢印と違う色と「完了」の文字で、
  // 次のステップではなく完了だと分かるようにする（2026-12-04 のオーナーの指摘）。
  // 狭い画面はほかのステップの「次のステップへ」と同じ右上の操作欄に置く。
  // フリーボードから進んだ部屋も、決めたアイデアだけで完了し、成果はそのアイデアだけで組み立てる。
  // フリーボードは工程が無いので、アイデアを決めたらいつでも右上から完了できる。
  const showsFinalCompletion =
    completesHere || (phase.kind === "free" && hasFinalDecision);
  const demoLeadsNext = useDemoLeadsNext();
  const finalCompletionTone = demoLeadsNext ? "" : styles.finalCompletion;
  const finalCompletionControl = (appearance: "band" | "label") =>
    outcomePublished && hasFinalDecision ? (
      <Button
        type="button"
        className={
          appearance === "band"
            ? `h-10 shrink-0 gap-1.5 rounded-full px-4 text-sm ${styles.finalCompletion}`
            : "text-sm h-10 shrink-0 px-3"
        }
        onClick={onShowOutcome}
      >
        {t("viewOutcome")}
      </Button>
    ) : (
      // 確認の窓は挟まず、ほかのステップと同じ予告で止められるようにする（ADR 0072）。
      <Button
        type="button"
        className={
          appearance === "band"
            ? `h-10 shrink-0 gap-1.5 rounded-full pr-4 pl-3 text-sm font-bold ${finalCompletionTone}`
            : `text-sm h-10 shrink-0 gap-1.5 px-3 font-bold max-[900px]:px-2 max-[639px]:w-[116px] max-[639px]:whitespace-normal max-[639px]:leading-tight ${finalCompletionTone}`
        }
        // 通信が戻るのを待つ間は、矢印と同じく「再接続中…」と出す。
        aria-label={
          appearance === "band" && !isDisconnected
            ? t("publishOutcome")
            : undefined
        }
        variant={demoLeadsNext ? "outline" : "default"}
        data-final-completion="true"
        disabled={!canPublishOutcome}
        onClick={onPublishOutcome}
      >
        <Flag
          aria-hidden="true"
          className={
            appearance === "band" ? "size-4" : "size-4 max-[639px]:hidden"
          }
          strokeWidth={2.5}
        />
        {isDisconnected
          ? nextPhaseMessages("reconnecting")
          : t(appearance === "band" ? "finalComplete" : "publishOutcome")}
      </Button>
    );
  useToasterCardLook();
  // 広い画面の発表者の案内は中央のステップの部品の真下に置き、左の列（決定事項・ヒント・左上の
  // ヒントくん）にかかるときは右へずらす（#1680）。案内と左の列はどちらもこの見出しが持つので、ここで測る。
  const announcedPresenterId =
    activeSharing?.status === "active" ? (presenter?.userId ?? null) : null;
  useLayoutEffect(() => {
    const header = controlsAreaRef.current?.closest<HTMLElement>(
      '[data-testid="board-header-row"]',
    );
    if (!header || !isWideBoard || announcedPresenterId === null) return;
    const place = () => {
      const announcement = header.querySelector<HTMLElement>(
        '[data-testid="sharing-current-presenter"]',
      );
      const column = header.querySelector<HTMLElement>(
        '[data-testid="board-context-column"]',
      );
      const bar = header.querySelector<HTMLElement>(
        '[data-testid="board-step-bar"]',
      );
      if (!announcement || !column || !bar) return;
      const headerBounds = header.getBoundingClientRect();
      const barBounds = bar.getBoundingClientRect();
      const minCenter =
        column.getBoundingClientRect().right -
        headerBounds.left +
        12 +
        announcement.offsetWidth / 2;
      // 右のマイ付箋の欄にはかけない。左右どちらにも余地が無いときは右の欄を優先して避ける。
      const dock = header
        .closest<HTMLElement>('[data-testid="room-board-view-root"]')
        ?.querySelector<HTMLElement>('[data-testid="private-notes-dock"]');
      const dockBounds =
        dock && dock.getClientRects().length > 0
          ? dock.getBoundingClientRect()
          : undefined;
      const maxCenter = dockBounds
        ? dockBounds.left -
          headerBounds.left -
          12 -
          announcement.offsetWidth / 2
        : Number.POSITIVE_INFINITY;
      header.style.setProperty(
        "--board-sharing-announcement-center",
        `${Math.min(Math.max(barBounds.left - headerBounds.left + barBounds.width / 2, minCenter), maxCenter)}px`,
      );
    };
    place();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(header);
    // 案内の幅は、文字が遅れて届くと案内だけが広がる。案内とマイ付箋の欄の大きさが変わったときも
    // 置き直さないと、広がった案内が欄に重なったまま残る。
    for (const selector of [
      '[data-testid="board-step-bar"]',
      '[data-testid="sharing-current-presenter"]',
    ]) {
      const element = header.querySelector<HTMLElement>(selector);
      if (element) observer?.observe(element);
    }
    const dock = header
      .closest<HTMLElement>('[data-testid="room-board-view-root"]')
      ?.querySelector<HTMLElement>('[data-testid="private-notes-dock"]');
    if (dock) observer?.observe(dock);
    return () => {
      observer?.disconnect();
      header.style.removeProperty("--board-sharing-announcement-center");
    };
  }, [isWideBoard, announcedPresenterId]);
  // 共有の「次の人へ」。発表の順番の部品なので、案内が見える幅では「あなたの順番です」の中に
  // まとめ、発表者本人にだけ出す（2026-12-04 のオーナーの指摘）。案内が隠れるスマホ縦は、
  // 右上の操作欄で発表者と順番の表示の隣に置く。
  const handOffInAnnouncement = useSharingAnnouncementVisible();
  const handedOffRef = useRef(false);
  // 最後の人が渡すと案内ごと消え、フォーカスが body に落ちて次の Tab が画面の先頭から始まる。
  // 押した本人だけ、今のステップへ移す。隣の「次のステップへ」に置くと、続けて押して進めてしまう。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 番が替わったら、前の番で押した印を消す
  useEffect(() => {
    const finishedByMe = handedOffRef.current && canCompleteSharing;
    handedOffRef.current = false;
    if (finishedByMe && document.activeElement === document.body)
      trailGuideTriggerRef.current?.focus({ preventScroll: true });
  }, [canCompleteSharing, announcedPresenterId]);
  const handOffButton = (
    <Hint label={isLastPresenter ? t("finishPresentation") : t("passToNext")}>
      <Button
        type="button"
        variant="outline"
        className={`text-sm h-10 w-[132px] max-[900px]:w-[116px] max-[639px]:w-auto shrink-0 px-2 ${styles.handOffButton} ${handOffInAnnouncement ? "pointer-events-auto" : ""}`}
        data-sharing-completion-cue={showSharingCompletionCue || undefined}
        disabled={handOffDisabled}
        data-unavailable={handOffDisabled || undefined}
        onClick={() => {
          if (showSharingCompletionCue)
            setDismissedSharingTurnKey(sharingTurnKey);
          handedOffRef.current = true;
          onSharingAdvance?.("done");
        }}
      >
        <span className={styles.completionMark} aria-hidden="true">
          <Check className="size-3.5" strokeWidth={2.5} />
        </span>
        <span>{t("handOff")}</span>
      </Button>
    </Hint>
  );
  // 「次の人へ」を押し間違えたときの戻し方。押した直後の本人にだけ、同じ場所へ短い間出す。
  const canReclaimTurn = useSharingReclaim({
    sharing: activeSharing,
    timer,
    serverOffsetMs: timerServerOffsetMs,
    userId: currentUserId,
  });
  const reclaimButton =
    canReclaimTurn && onSharingReclaim ? (
      <Button
        type="button"
        variant="outline"
        className="pointer-events-auto h-10 shrink-0 px-3 text-sm"
        disabled={roomActionDisabled}
        onClick={onSharingReclaim}
      >
        <Undo2 aria-hidden="true" />
        {t("reclaimTurn")}
      </Button>
    ) : null;
  // フリーボードでも出す。流れが無いので自動では始めず、押した人が長さを選んで始め、時間切れの後も始め直せる。
  const showsTimer =
    !outcomePublished &&
    (phase.kind === "step" || phase.kind === "free") &&
    !canCompleteSharing;
  // 時間切れの予告の帯にも「＋1分」があるので、右上のものは見えなくする。
  // 下の書く欄がタイマーの高さを見て並ぶので、外さずに場所だけ残す。
  const hidesTimer = advanceNoticeActive && timer.status === "ended";
  const timerProps = {
    timer,
    serverOffsetMs: timerServerOffsetMs,
    disabled:
      isDisconnected || transitioning || isRemovingMember || isNextPhasePending,
    initialDurationMs: activeSharing
      ? sharingDuration
      : getStepTimerDurationMs(phase, stepMinutes),
    onStart:
      activeSharing?.status === "ready"
        ? (durationMs: number) => onSharingStart?.(durationMs)
        : onTimerStart,
    onResume: onTimerResume,
    onExtend: onTimerExtend,
  };
  // スマホ縦はタイマーを上端のゲージにするので、その高さだけ上の欄を下げる。
  const phoneGaugeOffset =
    isPhoneBoard && showsTimer && phase.kind !== "free"
      ? "max-[639px]:top-11"
      : "";
  // スマホ縦は順番の案内を出さず、今の発表者は上の帯の右端の顔で示す（案 B）。
  // 発表者の接続が切れたときだけは、聞く人がパスできるよう案内を出す。
  const sharingAnnouncement =
    activeSharing?.status === "active" &&
    presenter &&
    (!usesPhoneStepBar ||
      (isPresenterDisconnected && presenter.userId !== currentUserId)) ? (
      <SharingAnnouncement
        member={presenter}
        action={
          !handOffInAnnouncement
            ? undefined
            : presenter.userId === currentUserId
              ? handOffButton
              : (reclaimButton ?? undefined)
        }
        reactions={
          // スマホ縦は案内の幅が足りないので、道具の列のリアクションだけにする。
          handOffInAnnouncement
            ? sharingReactionChoices?.(isDisconnected)
            : undefined
        }
        isSelf={presenter.userId === currentUserId}
        isDisconnected={isPresenterDisconnected}
        onPass={
          canAdvanceSharing && onSharingAdvance
            ? () => onSharingAdvance("passed")
            : undefined
        }
        passDisabled={isDisconnected || transitioning || isRemovingMember}
      />
    ) : null;

  return (
    <TooltipProvider>
      <div
        data-testid="board-header-row"
        data-map-workspace={isIdeaMapWorkspaceStep || undefined}
        className={`pointer-events-none absolute inset-x-3 top-3 ${phoneGaugeOffset} bottom-[7.5rem] z-40 max-[639px]:z-[41] has-[[data-location-open=true]]:z-[60] grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 max-[900px]:grid-cols-[306px_minmax(0,1fr)] max-[639px]:grid-cols-1 max-[639px]:grid-rows-[auto_minmax(0,1fr)] max-[639px]:group-has-[[data-expanded=true]]/board:bottom-[calc(var(--board-private-dock-bottom,7.5rem)+var(--board-private-dock-height,20rem)+0.75rem)] max-[639px]:gap-2 ${isPhaseThreePrivateNoteEntry ? "min-[640px]:bottom-3" : ""} ${hasMoveHistory ? "max-[639px]:bottom-[var(--board-mobile-header-bottom)]" : isSharingStep(phase) ? "max-[639px]:bottom-[16rem]" : "max-[639px]:bottom-[11rem]"}`}
      >
        <div
          className={`pointer-events-none flex h-full w-full max-w-[360px] min-h-0 min-w-0 flex-col items-start gap-3 min-[900px]:pt-[var(--board-context-top,0px)] min-[900px]:max-[1200px]:max-w-[306px] max-[900px]:min-w-[306px] max-[639px]:relative max-[639px]:items-start max-[639px]:max-w-none max-[639px]:min-w-0 max-[639px]:h-auto max-[639px]:gap-2 ${
            // スマホ縦の上の帯の下は、ヒントと決定事項の札の 1 行だけ。欄の高さが足りなくても隠さない。
            usesPhoneStepBar
              ? "max-[639px]:[--board-location-height:0px]"
              : "max-[639px]:grid max-[639px]:grid-cols-[200px_minmax(0,1fr)] max-[639px]:grid-rows-[calc(var(--board-location-height,80px)+50px)_auto] max-[639px]:max-h-full max-[639px]:overflow-y-auto max-[639px]:has-[[data-location-open=true]]:overflow-visible max-[639px]:overscroll-contain"
          } ${
            // フリーボードは現在地の札が無く、スマホ縦の欄は空のまま上端に残るため、盤面の操作を吸わせない。
            // スマホ縦の上の帯（案 B）も、欄にはヒントと決定事項の札だけが残るので同じにする。
            phase.kind === "free" || usesPhoneStepBar
              ? ""
              : "max-[639px]:pointer-events-auto"
          }`}
          data-testid="board-context-column"
          data-board-fit-edge="top"
        >
          {/* フェーズの変わり目の動きの間は、運ばれてくる決定と重ならないよう隠し、着いたら現す。 */}
          <div
            data-phase-transitioning={isPhaseTransitioning || undefined}
            // 動きの始めは静かに隠し、終わりは運んだ物（PhaseTransitionOverlay）と同じ瞬間に入れ替わるよう待たずに出す。
            className={`min-w-0 shrink-0 ${
              // 右端の「…」（42px）の分を空ける。
              usesPhoneStepBar
                ? "w-[calc(100%-42px-0.25rem)]"
                : "w-full max-[640px]:max-w-[306px] max-[639px]:col-start-1 max-[639px]:row-start-1 max-[639px]:row-span-2 max-[639px]:w-[min(306px,calc(100vw-24px))]"
            } ${isPhaseTransitioning ? "opacity-0 transition-opacity duration-300 motion-reduce:transition-none" : ""}`}
          >
            <BoardContext
              initialDisclosureId={usesIdeaMapViewport ? null : undefined}
              phase={phase}
              outcomePublished={outcomePublished}
              hmwDecidedIssue={hmwDecidedIssue}
              decidedHmw={decidedHmw}
              issueReference={issueReference}
              hmwReference={hmwReference}
              roomName={
                isWideBoard && phase.kind === "step" ? undefined : roomName
              }
              roomNameLoading={!roomNameLoaded}
              locationOnNarrowOnly={phase.kind === "step"}
              locationActionOnly={usesPhoneStepBar}
              restartWriting={isWideBoard ? undefined : restartWriting}
              guideControl={
                phase.kind === "free" ? null : usesPhoneHint ? (
                  <>
                    {/* スマホ縦では「進め方」をヒントのシートから開く。案内そのもの（自動で開く
                        判定と画面）は置いたまま、ボタンだけ隠す。 */}
                    <span className="contents [&_[data-testid=step-one-onboarding-trigger]]:hidden">
                      {stepGuide}
                    </span>
                    <BoardHintButton
                      message={characterMessage ?? null}
                      buttonRef={phoneHintButtonRef}
                      hasGuide={() => stepGuideRef.current?.hasGuide() ?? false}
                      onOpenGuide={(from) => stepGuideRef.current?.open(from)}
                      onOpenHelp={onOpenHelp}
                    />
                  </>
                ) : (
                  stepGuide
                )
              }
            />
          </div>
          {!isIdeaMapWorkspaceStep ||
          (children !== null && children !== undefined) ? (
            // フェーズの変わり目の動きの間は、引いた盤面の名前（①課題など）に重ならないよう隠す。動きは足さない。
            <div
              className={`pointer-events-none flex min-h-0 w-full flex-1 max-[639px]:col-start-2 max-[639px]:row-start-2 max-[639px]:max-h-[140px] max-[639px]:has-[[data-open=true]]:min-h-[140px] max-[639px]:has-[[data-open=false]]:min-h-9 ${
                // スマホ縦は 1 行に収まらないので、閉じた札を出さずヒントのシートから開く。
                usesPhoneStepBar ? "has-[[data-open=false]]:hidden" : ""
              } ${isPhaseTransitioning ? "opacity-0" : ""}`}
              data-testid="board-help-slot"
            >
              {children}
            </div>
          ) : null}
        </div>
        {/* 発表者の案内は左上の列の外に置く。スマホ縦の列は縦にスクロールする領域なので、
            中に置くと列の外へ出た案内が切り取られて見えなくなる。 */}
        {/* 案内は盤面の上部を覆うので、どの幅でも全体表示（2 軸マップを含む）の上の占有に数える。
            数えないと、価値の高い付箋ほど案内の下に隠れる（#2468）。
            箱は作らず（contents）、幅が変わっても案内を作り直さない。 */}
        <div
          className="pointer-events-none contents"
          data-board-fit-edge={sharingAnnouncement ? "top" : undefined}
        >
          {sharingAnnouncement}
        </div>

        {/* 広い画面では、テーマ・ステップの帯・次への矢印を中央の 1 つの部品にまとめ、
            押せない間の理由を帯の下に小さく出す（#1680 案B）。位置は view が左上のヒントくんと
            右上の操作欄を避けて決める（--board-step-bar-*）。狭い画面では左上の現在地で示す。 */}
        {phase.kind === "step" && isWideBoard ? (
          <div
            className="pointer-events-none isolate absolute top-[var(--board-step-bar-top,4.25rem)] left-[var(--board-step-bar-left,calc(50%-16rem))] flex flex-col items-center gap-1 max-[900px]:hidden"
            data-testid="board-step-bar"
            data-board-fit-edge="top"
            data-board-fit-occupy="true"
          >
            {/* 発表者の案内は部品の真下に出て目を半分隠すので、誰かが発表している間はのぞかせない。 */}
            {stepBarFolded || announcedPresenterId !== null
              ? null
              : stepBarPeek}
            {stepBarFolded ? (
              // たたんだ間は、上端から下がる小さなつまみだけを残す（開く）。
              // 帯の今のステップの代わりに、進め方を閉じたときの戻り先にもする。
              <button
                ref={trailGuideTriggerRef}
                type="button"
                aria-label={t("unfoldStepBar")}
                aria-expanded={false}
                className="board-hud pointer-events-auto -mt-3 flex h-6 w-16 items-center justify-center rounded-b-xl border border-t-0 border-border bg-background text-muted-foreground shadow-tool hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                data-testid="board-step-bar-unfold"
                onClick={() => toggleStepBar(false)}
              >
                <ChevronDown aria-hidden="true" className="size-4" />
              </button>
            ) : (
              <div className="board-hud pointer-events-auto flex flex-col items-stretch rounded-2xl border border-border bg-background shadow-tool">
                {roomName !== undefined &&
                (roomName !== null || !roomNameLoaded) ? (
                  <p
                    data-testid="board-room-theme"
                    title={roomName ?? undefined}
                    aria-busy={!roomNameLoaded || undefined}
                    className="max-w-[32rem] truncate border-b border-border/60 px-4 pt-1.5 pb-1 text-center text-sm font-bold"
                  >
                    {!roomNameLoaded || roomName === null ? (
                      "\u00a0"
                    ) : (
                      <>
                        <span className="sr-only">
                          {contextMessages("themeLabel")}
                        </span>
                        {roomName}
                      </>
                    )}
                  </p>
                ) : null}
                <div className="flex items-end gap-3 px-2 pt-1">
                  <PhaseStepTrail
                    embedded
                    phase={phase}
                    restartWriting={restartWriting}
                    timeUp={
                      timer.status === "ended" &&
                      // 共有は発表者ごとの時間切れでは次へ進めない。一巡して終わったときだけ知らせる。
                      (activeSharing === null ||
                        activeSharing.status === "complete")
                    }
                    guideTriggerRef={trailGuideTriggerRef}
                    onOpenGuide={
                      !isDisconnected &&
                      getStepGuideReferenceSlides(guidePhaseKey).length > 0
                        ? () =>
                            stepGuideRef.current?.open(
                              trailGuideTriggerRef.current,
                            )
                        : undefined
                    }
                  />
                  {showsNextStep || showsFinalCompletion
                    ? runoffButton("band")
                    : null}
                  {showsNextStep
                    ? nextStepButton("arrow")
                    : showsFinalCompletion
                      ? finalCompletionControl("band")
                      : null}
                </div>
                <button
                  ref={stepBarFoldRef}
                  type="button"
                  aria-label={t("foldStepBar")}
                  aria-expanded={true}
                  className="mx-auto flex h-4 w-10 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                  data-testid="board-step-bar-fold"
                  onClick={() => toggleStepBar(true)}
                >
                  <ChevronUp aria-hidden="true" className="size-4" />
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* 狭幅の完了表示は操作行の外へ置く。結果でも同じ縦余白を保ち、現在地表示を動かさない。 */}
        <div
          ref={controlsAreaRef}
          className={`pointer-events-none flex min-w-0 flex-col items-end gap-2 ${usesPhoneStepBar ? "max-[639px]:relative max-[639px]:flex-row max-[639px]:flex-wrap max-[639px]:items-start" : ""} max-[900px]:max-w-[426px] max-[639px]:order-first max-[639px]:w-full ${isCurrentVotingStep || isResultStep(phase) ? "max-[900px]:pb-6 max-[639px]:pb-0" : ""}`}
        >
          {usesPhoneStepBar ? (
            <div
              ref={phoneStepBarRef}
              className="board-hud pointer-events-auto flex min-w-0 basis-full items-end gap-2 rounded-xl border border-border bg-background px-1.5 pt-1 pb-1.5 shadow-tool"
              data-testid="board-phone-step-bar"
              data-board-fit-edge="top"
            >
              {phase.kind === "step" ? (
                <PhaseStepTrail
                  embedded
                  phase={phase}
                  restartWriting={restartWriting}
                  timeUp={
                    timer.status === "ended" &&
                    (activeSharing === null ||
                      activeSharing.status === "complete")
                  }
                  guideTriggerRef={trailGuideTriggerRef}
                  onOpenGuide={
                    !isDisconnected &&
                    getStepGuideReferenceSlides(guidePhaseKey).length > 0
                      ? () =>
                          stepGuideRef.current?.open(
                            trailGuideTriggerRef.current,
                          )
                      : undefined
                  }
                />
              ) : null}
              <span className="ml-auto flex shrink-0 items-center gap-1">
                {/* 自分の発表の番は、「→」の場所に「次の人へ」を出す（案 B）。 */}
                {activeSharing && !canCompleteSharing && !handOffInAnnouncement
                  ? (reclaimButton ??
                    (presenter?.userId === currentUserId ? (
                      handOffButton
                    ) : presenter && activeSharing.status === "active" ? (
                      <span
                        role="img"
                        aria-label={sharingMessages("memberTurn", {
                          name: presenter.name,
                        })}
                        className="flex size-10 items-center justify-center"
                        data-testid="board-phone-presenter"
                      >
                        <MemberAvatar
                          name={presenter.name}
                          avatarId={presenter.avatarId}
                          color={presenter.color}
                          size={32}
                        />
                      </span>
                    ) : null))
                  : showsNextStep
                    ? nextStepButton("arrow")
                    : showsFinalCompletion
                      ? finalCompletionControl("band")
                      : null}
              </span>
            </div>
          ) : null}
          <fieldset
            className={`board-hud pointer-events-auto relative flex ${canCompleteSharing ? "min-h-14 flex-wrap" : "h-14"} min-w-0 max-w-full shrink-0 items-center justify-end gap-1 rounded-xl border border-border bg-background p-1.5 shadow-tool max-[900px]:h-auto max-[900px]:max-w-[426px] max-[900px]:flex-wrap ${usesPhoneStepBar ? "max-[639px]:absolute max-[639px]:top-[calc(100%+0.5rem)] max-[639px]:right-0 max-[639px]:z-10 max-[639px]:w-auto" : "max-[639px]:order-first max-[639px]:w-full"} max-[639px]:flex-nowrap max-[639px]:justify-start max-[639px]:gap-0 max-[639px]:p-1 max-[639px]:[&>button]:px-2`}
            aria-label={t("roomControls")}
            data-testid="board-control-hud"
            data-board-fit-edge="top"
          >
            <BoardHomeCorner className="size-10 shrink-0 min-[640px]:hidden" />
            {activeSharing && !canCompleteSharing ? (
              handOffInAnnouncement || usesPhoneStepBar ? null : (
                (reclaimButton ?? handOffButton)
              )
            ) : showVotingCompletion ? (
              <span
                className="shrink-0 max-[900px]:absolute max-[900px]:right-0 max-[900px]:top-full max-[900px]:mt-1 max-[900px]:rounded-full max-[900px]:bg-background max-[900px]:px-2"
                data-testid="vote-completion-indicator"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex max-w-20 items-center gap-1 overflow-hidden whitespace-nowrap text-xs font-semibold text-state-decided-text opacity-100 transition-[max-width,opacity] duration-[120ms] starting:max-w-0 starting:opacity-0 motion-reduce:transition-none"
                  data-testid="vote-completion-label"
                >
                  <Check className="size-3.5 shrink-0" />
                  {t("allReady")}
                </span>
                <span className="sr-only" role="status" aria-live="polite">
                  {t("allVotesComplete")}
                </span>
              </span>
            ) : null}
            {/* スマホ縦は発表の順番の帯を出さない。今の発表者は案内で、交代は上の帯の右端で示す（案 B）。 */}
            {activeSharing && !usesPhoneStepBar ? (
              <SharingPresenter
                connectedUserIds={
                  progress.progressRevision > 0
                    ? progress.connectedUserIds
                    : undefined
                }
                onEditSelf={outcomePublished ? undefined : onEditSelf}
                sharing={activeSharing}
                currentUserId={currentUserId}
                onSelectMember={canSelectMember ? onSelectMember : undefined}
                selectionDisabled={roomActionDisabled}
                members={members}
                onPassPresenter={
                  canAdvanceSharing && onSharingAdvance
                    ? () => onSharingAdvance("passed")
                    : undefined
                }
                passDisabled={
                  isDisconnected || transitioning || isRemovingMember
                }
              />
            ) : (
              <Popover open={membersOpen} onOpenChange={setMembersOpen}>
                {/* スマホ縦では参加者の顔（自分の顔も）を出さず、一覧は「…」のメニューから開く（案 B）。 */}
                {usesPhoneStepBar ? (
                  <PopoverAnchor asChild>
                    <span aria-hidden="true" className="h-10 w-0 shrink-0" />
                  </PopoverAnchor>
                ) : null}
                {usesPhoneStepBar ? null : (
                  <PopoverTrigger asChild>
                    <Hint label={t("openParticipants")}>
                      <Button
                        type="button"
                        variant="ghost"
                        className="text-sm h-10 gap-2 px-2 max-[900px]:w-[52px] max-[900px]:gap-0 max-[900px]:px-0"
                        data-member-menu-origin
                      >
                        {/* 「+2」も名前に含め、音声操作で見えている文字を言えば押せるようにする（人数は幅で変わる）。 */}
                        <span className="sr-only">
                          {aiSeatCount > 0
                            ? t("participantsCountWithAi", {
                                count: members.length,
                                ai: aiSeatCount,
                              })
                            : t("participantsCount", { count: members.length })}
                        </span>
                        <span className="flex items-center pl-2 max-[900px]:pl-0">
                          <span className="contents" aria-hidden="true">
                            {hudMembers.slice(0, 10).map((member, index) => (
                              <span
                                key={member.userId}
                                className={`relative ${
                                  index >= 3
                                    ? "hidden xl:inline-flex"
                                    : index >= 1
                                      ? "hidden lg:inline-flex"
                                      : "inline-flex"
                                } ${index > 0 ? "-ml-2" : ""}`}
                                style={{ zIndex: 10 - index }}
                              >
                                <MemberAvatar
                                  name={member.name}
                                  avatarId={member.avatarId}
                                  color={member.color}
                                  size={28}
                                  isMe={member.userId === currentUserId}
                                  isVotingComplete={completedMemberIds.includes(
                                    member.userId,
                                  )}
                                  completionLabel={completionLabel}
                                  isConnected={
                                    progress.progressRevision > 0
                                      ? progress.connectedUserIds.includes(
                                          member.userId,
                                        )
                                      : undefined
                                  }
                                />
                              </span>
                            ))}
                          </span>
                          <span
                            data-testid="member-overflow-indicator"
                            className={`relative z-20 -ml-1 size-7 shrink-0 items-center justify-center rounded-full border-2 border-background bg-muted text-xs font-semibold tabular-nums text-foreground ${
                              members.length > 10
                                ? "inline-flex"
                                : members.length > 3
                                  ? "inline-flex xl:hidden"
                                  : members.length > 1
                                    ? "inline-flex lg:hidden"
                                    : "hidden"
                            }`}
                          >
                            <span className="hidden xl:inline">
                              +{Math.max(0, members.length - 10)}
                            </span>
                            <span className="hidden lg:inline xl:hidden">
                              +{Math.max(0, members.length - 3)}
                            </span>
                            <span className="lg:hidden">
                              +{Math.max(0, members.length - 1)}
                            </span>
                          </span>
                          {aiSeatCount > 0 ? (
                            <span
                              data-testid="member-ai-seat-marks"
                              className="ml-1 inline-flex items-center max-[900px]:hidden"
                            >
                              {Array.from(
                                { length: aiSeatCount },
                                (_, index) => (
                                  <AiSeatMark
                                    // 席は名前を持たないので並びの位置で区別する。
                                    // biome-ignore lint/suspicious/noArrayIndexKey: 席の印は数だけを表す
                                    key={index}
                                    size={28}
                                    className={index > 0 ? "-ml-2" : ""}
                                  />
                                ),
                              )}
                            </span>
                          ) : null}
                        </span>
                      </Button>
                    </Hint>
                  </PopoverTrigger>
                )}
                <PopoverContent
                  className="w-72"
                  aria-label={t("participantsList")}
                >
                  <p className="mb-3 text-base font-semibold">
                    {t("participantsCount", { count: members.length })}
                  </p>
                  <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto p-1">
                    {members.map((member) => (
                      <li
                        key={member.userId}
                        data-testid={`member-row-${member.userId}`}
                        data-self={
                          member.userId === currentUserId ? "true" : undefined
                        }
                        className="flex min-w-0 items-center gap-2"
                      >
                        <MemberSelection
                          name={
                            member.userId === currentUserId &&
                            onEditSelf &&
                            !outcomePublished
                              ? t("participantRename", { name: member.name })
                              : member.name
                          }
                          action={
                            member.userId === currentUserId
                              ? undefined
                              : "remove"
                          }
                          className="flex min-h-11 w-full min-w-0 items-center gap-2 p-1"
                          describedBy={`${memberColorChipIdPrefix}-${member.userId}`}
                          disabled={roomActionDisabled}
                          onSelect={
                            member.userId === currentUserId &&
                            onEditSelf &&
                            !outcomePublished
                              ? () => {
                                  setMembersOpen(false);
                                  onEditSelf();
                                }
                              : canSelectMember &&
                                  member.userId !== currentUserId
                                ? () => {
                                    setMembersOpen(false);
                                    onSelectMember?.(member.userId);
                                  }
                                : undefined
                          }
                        >
                          <MemberAvatar
                            name={member.name}
                            avatarId={member.avatarId}
                            color={member.color}
                            size={32}
                            isMe={member.userId === currentUserId}
                            showColorRing
                            isVotingComplete={completedMemberIds.includes(
                              member.userId,
                            )}
                            completionLabel={completionLabel}
                            isConnected={
                              progress.progressRevision > 0
                                ? progress.connectedUserIds.includes(
                                    member.userId,
                                  )
                                : undefined
                            }
                          />
                          <span className="min-w-0 flex-1 break-words text-base">
                            {member.name}
                          </span>
                          {member.userId === currentUserId &&
                          onEditSelf &&
                          !outcomePublished ? (
                            <Pencil
                              className="size-3 shrink-0 text-muted-foreground"
                              aria-hidden
                            />
                          ) : null}
                          {members.filter((m) => m.name === member.name)
                            .length > 1 ? (
                            <span
                              aria-hidden="true"
                              className="shrink-0 text-xs text-muted-foreground"
                            >
                              {NOTE_COLOR_NAMES[member.color]}
                            </span>
                          ) : null}
                          {member.userId === currentUserId ? (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {t("you")}
                            </span>
                          ) : null}
                          <MemberColorChip
                            color={member.color}
                            id={`${memberColorChipIdPrefix}-${member.userId}`}
                          />
                        </MemberSelection>
                      </li>
                    ))}
                    {Array.from({ length: aiSeatCount }, (_, index) => (
                      <li
                        // biome-ignore lint/suspicious/noArrayIndexKey: 席は名前を持たず数だけを表す
                        key={index}
                        data-testid="ai-seat-row"
                        className="flex min-h-11 min-w-0 items-center gap-2 p-1"
                      >
                        <AiSeatMark size={32} />
                        <span className="min-w-0 flex-1 text-base">
                          {t("aiSeat")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
            )}

            {activeSharing?.status === "ready" && canStartSharing ? (
              <Button
                className="text-sm h-10 shrink-0"
                disabled={isDisconnected || isRemovingMember}
                onClick={() => onSharingStart?.(sharingDuration)}
              >
                {t("startFirstPresenter")}
              </Button>
            ) : null}
            {usesPhoneStepBar ? null : showsFinalCompletion &&
              (!showsStepBar || phase.kind === "free") ? (
              <>
                {runoffButton("label")}
                {finalCompletionControl("label")}
              </>
            ) : showsNextStep && !showsStepBar ? (
              <>
                {runoffButton("label")}
                {nextStepButton("label")}
              </>
            ) : null}

            {/* フリーボードの発表の今の人と順番（ADR 0048）。発表していないときは何も出ない。 */}
            {phase.kind === "free" ? freePresentationStatus : null}
            {/* フリーボードのタイマー・投票・決定は、時刻を出した札 1 つにし、押すと帯の右端にそろえた欄が開く。どれも工程ではなく、いつでも入って抜ける。閉じても残り時間と投票中・決定中が出る。
                showsTimer が偽になる共有の完了・成果の公開はフリーボードの間には起きないので、投票の入口が消えて抜けられなくなることはない。 */}
            {phase.kind === "free" && showsTimer ? (
              <FreeBoardSessionControl
                timer={timer}
                serverOffsetMs={timerServerOffsetMs}
                disabled={timerProps.disabled}
                voting={freeVoting}
                onStart={onTimerStart}
                onPause={onTimerPause}
                onResume={onTimerResume}
                onExtend={onTimerExtend}
                onReset={onTimerReset ?? (() => {})}
                onVoteToggle={onFreeVoteToggle ?? (() => {})}
                decide={freeDecide}
                grouping={freeGrouping}
                presentation={freePresentation}
                openRequest={freeToolRequest}
              />
            ) : null}
            {/* 自分の AI をつなぐ入口。進行（予告の帯・タイマー）の邪魔をしないよう、操作欄の中の小さなボタンにする。 */}
            {usesPhoneStepBar ? null : (
              <AiConnectButton
                from={phase.kind === "free" ? "free-board" : "board"}
                variant="hud"
              />
            )}
            <Popover open={roomMenuOpen} onOpenChange={setRoomMenuOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10 w-8 shrink-0 p-0"
                  aria-label={t("openRoomMenu")}
                  ref={roomMenuTriggerRef}
                  data-testid="room-menu-trigger"
                  // スマホ縦は参加者一覧を「…」から開くので、外す確認を閉じたらここへ戻す（案 B）。
                  data-member-menu-origin={usesPhoneStepBar || undefined}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              {/* 右端を操作欄の外枠＋円形タイマーの外枠（2px）まで広げ、開いたメニューの横からタイマーがはみ出さないようにする。 */}
              <PopoverContent
                ref={roomMenuContentRef}
                alignOffset={-9}
                className={
                  isPhaseOnePrivateNoteEntry ? "z-[70] w-80 p-2" : "w-80 p-2"
                }
                aria-label={t("roomMenu")}
                onCloseAutoFocus={(event) => {
                  if (membersOpening.current) {
                    event.preventDefault();
                    membersOpening.current = false;
                    setMembersOpen(true);
                    return;
                  }
                  if (!feedbackOpening.current) return;
                  event.preventDefault();
                  feedbackOpening.current = false;
                }}
              >
                {usesPhoneStepBar ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mb-1 h-10 w-full justify-start px-2 font-normal"
                    onClick={() => {
                      membersOpening.current = true;
                      setRoomMenuOpen(false);
                    }}
                  >
                    {aiSeatCount > 0
                      ? t("participantsCountWithAi", {
                          count: members.length,
                          ai: aiSeatCount,
                        })
                      : t("participantsCount", { count: members.length })}
                  </Button>
                ) : null}
                {/* スマホ縦の上の帯は「→」だけにし、決選投票はメニューから始める（案 B）。 */}
                {usesPhoneStepBar && (showsNextStep || showsFinalCompletion) ? (
                  <div className="mb-1 flex [&>*]:w-full">
                    {runoffButton("label")}
                  </div>
                ) : null}
                <div className="mb-1">
                  {!outcomePublished && onRenameRoom ? (
                    <Hint label={t("changeTheme")}>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-h-10 w-full items-center justify-between gap-2 px-2 py-2 text-left font-normal"
                        // aria-label は付けない。付けると今のテーマ名が読み上げから消える。
                        disabled={
                          isDisconnected || isLeaving || roomNameDisabled
                        }
                        onClick={() => {
                          setRoomMenuOpen(false);
                          onRenameRoom();
                        }}
                      >
                        <span className="min-w-0 flex-1 break-all whitespace-normal text-base leading-6">
                          <span className="text-muted-foreground">
                            {t("theme")}
                          </span>
                          <span className="font-medium">
                            {roomName ?? t("unsetTheme")}
                          </span>
                        </span>
                        <Pencil
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Button>
                    </Hint>
                  ) : (
                    <p className="min-w-0 break-all px-2 py-2 text-base leading-6">
                      <span className="text-muted-foreground">
                        {t("theme")}
                      </span>
                      <span className="font-medium">
                        {roomName ?? t("unsetTheme")}
                      </span>
                    </p>
                  )}
                </div>
                {currentMember ? (
                  <>
                    <MemberSelection
                      name={
                        onEditSelf
                          ? t("renameMember", { name: currentMember.name })
                          : currentMember.name
                      }
                      onSelect={
                        !outcomePublished && onEditSelf
                          ? () => {
                              setRoomMenuOpen(false);
                              onEditSelf();
                            }
                          : undefined
                      }
                      disabled={isDisconnected || isLeaving}
                      className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left"
                    >
                      <MemberAvatar
                        name={currentMember.name}
                        avatarId={currentMember.avatarId}
                        color={currentMember.color}
                        size={32}
                        isMe
                        isConnected={
                          progress.progressRevision > 0
                            ? progress.connectedUserIds.includes(
                                currentMember.userId,
                              )
                            : undefined
                        }
                      />
                      <span className="min-w-0 flex-1 break-words text-base font-medium">
                        {currentMember.name}
                      </span>
                      {onEditSelf && !outcomePublished ? (
                        <Pencil
                          className="size-3 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                      ) : null}
                    </MemberSelection>
                    <div
                      aria-hidden="true"
                      className="my-1 border-b border-border"
                    />
                  </>
                ) : null}

                <div className="flex flex-col gap-1">
                  <div className="relative flex h-10 items-center px-2 pr-12 text-base">
                    {t("timerSound")}
                    <TimerSoundControl {...timerSoundControls} />
                  </div>
                  {/* 音が鳴る間だけ、大きさを選べる。 */}
                  {timerSoundControls.enabled ? (
                    <TimerSoundVolume
                      volume={timerSoundControls.volume}
                      onVolumeChange={timerSoundControls.onVolumeChange}
                    />
                  ) : null}
                  {/* 成果公開後のルームには参加できないため招待を出さない。 */}
                  {!outcomePublished && inviteAvailable ? (
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-10 w-full justify-start gap-3 px-2 font-normal"
                        >
                          <UserPlus aria-hidden="true" className="size-4" />
                          {t("invite")}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        ref={inviteContentRef}
                        align="end"
                        className={
                          isPhaseOnePrivateNoteEntry ? "z-[70] w-80" : "w-80"
                        }
                        aria-label={t("inviteToRoom")}
                      >
                        <p className="mb-1 text-base font-semibold">
                          {t("inviteToRoom")}
                        </p>
                        <p className="mb-4 text-xs leading-5 text-muted-foreground">
                          {t("inviteDescription")}
                        </p>

                        <div
                          className="flex flex-col gap-4"
                          data-testid="board-view-invite"
                        >
                          <div className="min-w-0">
                            <span className="block text-xs text-muted-foreground">
                              {t("inviteCode")}
                            </span>
                            <CopyInviteButton
                              value={inviteCode}
                              itemLabel={t("inviteCode")}
                              className="mt-1"
                            />
                          </div>
                          {entryLock?.supported ? (
                            <EntryLockSwitch controls={entryLock} />
                          ) : null}
                          <div className="min-w-0">
                            <InviteUrlActions
                              value={inviteUrl}
                              message={buildInviteMessage({
                                roomName,
                                inviteCode,
                                inviteUrl,
                                locale,
                              })}
                            />
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>
                  ) : null}
                  {onOpenFeedback ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10 w-full justify-start gap-3 px-2 font-normal"
                      onClick={() => {
                        feedbackOpening.current = true;
                        setRoomMenuOpen(false);
                        onOpenFeedback(roomMenuTriggerRef.current);
                      }}
                    >
                      <MessageSquare aria-hidden="true" className="size-4" />
                      {t("feedback")}
                    </Button>
                  ) : null}
                  {rollbackTarget &&
                  onRollbackPhase &&
                  !isNextPhasePending &&
                  !outcomePublished ? (
                    <PhaseRollbackDialog
                      key={`${phaseRevision}:${isDisconnected}:${JSON.stringify(rollbackTarget)}`}
                      phase={phase}
                      target={rollbackTarget}
                      disabled={isDisconnected || isRemovingMember || isLeaving}
                      onConfirm={onRollbackPhase}
                    />
                  ) : null}
                  {outcomePublished ? (
                    <Button
                      variant="ghost"
                      className="h-10 w-full justify-start gap-3 px-2 font-normal"
                      asChild
                    >
                      <Link href="/home">{t("backHome")}</Link>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10 w-full justify-start gap-3 px-2 font-normal text-destructive hover:bg-destructive/10 hover:text-destructive"
                      disabled={isLeaving || isRemovingMember}
                      data-testid="leave-button"
                      onClick={() => {
                        setRoomMenuOpen(false);
                        onLeaveClick();
                      }}
                    >
                      <DoorOpen className="size-4" aria-hidden="true" />
                      {leaveLabel}
                    </Button>
                  )}
                  {signOutAction ? (
                    <SignOutControl
                      sessionKind={sessionKind}
                      signOutAction={signOutAction}
                      variant="ghost"
                      size="default"
                      className="h-auto min-h-11 w-full justify-start gap-3 whitespace-normal px-2 text-left font-normal"
                      icon={<LogOut className="size-4" aria-hidden="true" />}
                    />
                  ) : null}
                </div>
              </PopoverContent>
            </Popover>
          </fieldset>
          {showsTimer && phase.kind !== "free" ? (
            <div
              className="contents"
              style={hidesTimer ? { visibility: "hidden" } : undefined}
            >
              {isPhoneBoard ? (
                <RoomTimerGauge {...timerProps} />
              ) : (
                <RoomTimer
                  {...timerProps}
                  // 2軸マップはボードの上にあり、全体表示で右上のタイマーの下へ入れない。
                  fitEdge={usesIdeaMapViewport ? "right" : undefined}
                />
              )}
            </div>
          ) : null}
          {/* 通常の接続案内1行を予約し、同期完了で個人入力を動かさない。 */}
          {connectionStatus !== "open" ||
          failureNotice ||
          isPersonalWritingStep(phase) ? (
            <div
              data-testid="board-connection-slot"
              // 幅が狭いと中央上部のステップの並びが右へはみ出すため、接続の案内を前面に出す。
              // スマホ縦の個人ステップは、帯の下の 1 行の上に重ねる。段を作らないので、
              // 出入りしても下の付箋を書く場所は動かず、空のときの余白も残らない。右端の「…」は押せるまま残す。
              className={
                usesPhoneStepBar && isPersonalWritingStep(phase)
                  ? "absolute top-[calc(100%+0.5rem)] right-[calc(42px+0.25rem)] left-0 z-[11]"
                  : `relative z-[1] ${usesPhoneStepBar ? "max-[639px]:basis-full" : ""} ${
                      isPersonalWritingStep(phase)
                        ? "min-h-[38px] sm:min-h-0"
                        : ""
                    }`
              }
            >
              {connectionStatus !== "open" || failureNotice ? (
                <NoticeFade>
                  <RoomConnectionNotice
                    returnHref={loginReturnHref}
                    status={connectionStatus}
                    testId="board-connection-status"
                    look="card"
                    className="board-hud pointer-events-auto flex min-h-12 w-max max-w-full items-center gap-2.5 rounded-2xl border border-transparent bg-background px-3 py-3 shadow-tool min-[640px]:gap-3 min-[640px]:px-4 min-[640px]:max-[1099px]:max-w-62 min-[640px]:max-[1099px]:flex-wrap max-[639px]:w-full"
                  />
                  {connectionStatus === "open" && failureNotice ? (
                    <BoardFailureNotice
                      message={failureNotice.message}
                      onDismiss={failureNotice.onDismiss}
                      tone={failureNotice.tone}
                      // 中央のステップの部品と発表者の札に重ならないよう、狭い PC 幅では細くして折り返す。
                      look="card"
                      className="board-hud pointer-events-auto w-max max-w-full rounded-2xl border border-transparent bg-background px-3 py-3 shadow-tool min-[640px]:gap-3 min-[640px]:px-4 min-[640px]:max-w-62 min-[1100px]:max-w-96 max-[639px]:w-full"
                    />
                  ) : null}
                </NoticeFade>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </TooltipProvider>
  );
}

function EntryLockSwitch({ controls }: { controls: RoomEntryLockControls }) {
  const t = useTranslations("app.boardEntryLock");
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-3">
      <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm font-medium has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
        <span className="flex items-center gap-2">
          <Lock aria-hidden="true" className="size-4" />
          {t("label")}
        </span>
        <input
          type="checkbox"
          role="switch"
          data-testid="entry-lock-switch"
          className="size-5 accent-primary"
          checked={controls.locked}
          aria-checked={controls.locked}
          disabled={controls.disabled || controls.pending}
          aria-describedby={descriptionId}
          onChange={(event) => controls.setLocked(event.currentTarget.checked)}
        />
      </label>
      <p id={descriptionId} className="text-xs leading-5 text-muted-foreground">
        {controls.locked ? t("lockedDescription") : t("unlockedDescription")}
      </p>
      {controls.error ? (
        <p role="alert" className="text-xs leading-5 text-destructive">
          {controls.error}
        </p>
      ) : null}
    </div>
  );
}

// 自分の AI の席の印。付箋の AI の印（水色・右上の小さなひし形）と同じ形にそろえる。
function AiSeatMark({
  size,
  className = "",
}: {
  size: 28 | 32;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="ai-seat-mark"
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border-2 border-ai-seat bg-ai-seat-soft ring-2 ring-background ${className}`}
      style={{ width: size, height: size }}
    >
      <span className="size-2 rotate-45 bg-ai-seat" />
    </span>
  );
}

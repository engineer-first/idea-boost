"use client";

import { DoorOpen, Pencil, Play, Users } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type { DemoRoom } from "@/contracts/demo-room";
import { isLobby, type RoomPhase } from "@/contracts/phase";
import type { RecipeConsultCard } from "@/contracts/recipe-consult";
import type { AiSeat } from "@/contracts/room-protocol";
import type { RoomRecipeId } from "@/contracts/room-start-choice";
// WebSocket接続と操作の確定はroom-lobby.tsxが持ち、ここでは待機画面を組み立てる。
import {
  buildInviteMessage,
  CopyInviteButton,
  InviteUrlActions,
} from "@/features/invite";
import { withDemoLinkMark } from "@/lib/analytics/demo-session";
import type { RoomScreenConnectionStatus } from "../logic/connection-status";
import type { Member } from "../logic/room-reducer";
import type { BoardModeControls } from "../logic/use-board-mode";
import type { FlowStepsControls } from "../logic/use-flow-steps";
import type { IdeaMapSettingsControls } from "../logic/use-idea-map-settings";
import type { MemberRemovalControls } from "../logic/use-member-removal";
import type { NoteStyleControls } from "../logic/use-note-style";
import { usePrefersReducedMotion } from "../logic/use-prefers-reduced-motion";
import type { RecipeConsultControls } from "../logic/use-recipe-consult";
import type { RoomAvatarControls } from "../logic/use-room-avatar";
import type { RoomDisplayNameControls } from "../logic/use-room-display-name";
import type { RoomNameControls } from "../logic/use-room-name";
import type { SkippedStepsControls } from "../logic/use-skipped-steps";
import type { StartPhaseControls } from "../logic/use-start-phase";
import type { StepMinutesControls } from "../logic/use-step-minutes";
import { BoardCharacter } from "../molecules/board-character";
import { BoardFailureNotice } from "../molecules/board-failure-notice";
import { DemoInviteQr } from "../molecules/demo-invite-qr";
import { LeaveConfirmDialog } from "../molecules/leave-confirm-dialog";
import { LobbyFlowGuide } from "../molecules/lobby-flow-guide";
import { MemberRemoveDialog } from "../molecules/member-remove-dialog";
import {
  hasRecipeConsultContent,
  RecipeConsultPanel,
  RecipeSampleChips,
} from "../molecules/recipe-consult-panel";
import { RoomConnectionNotice } from "../molecules/room-connection-notice";
import { RoomDisplayNameDialog } from "../molecules/room-display-name-dialog";
import { RoomNameDialog } from "../molecules/room-name-dialog";
import { LobbyMembers } from "../organisms/lobby-members";
import styles from "./room-lobby-view.module.css";

export type RoomLobbyViewProps = {
  members: Member[];
  currentUserId: string;
  phase: RoomPhase;
  loginReturnHref?: string;
  inviteCode: string;
  inviteUrl: string;
  // 接続状態は Container 側で生成し、ここでは表示するだけ。
  connectionStatus: RoomScreenConnectionStatus;
  // 作っている途中。名前・顔・招待コードは、場所を保ったまま描かない。
  creating?: boolean;
  // 本人が直す必要のある失敗（開始の記録を保存できない など）。閉じるまで接続の案内の所に出す。
  failureNotice?: {
    message: string;
    onDismiss: () => void;
    // info は失敗ではない案内（前のルームから抜けた）。
    tone?: "failure" | "info";
  } | null;
  // 開始ボタンが処理中のとき true（多重押下防止）。Container が setTimeout などで
  // 制御する想定。
  isStarting: boolean;
  onStart: () => void;
  // 退出。
  onLeave: () => void;
  leaveFailure?: { message: string; onDismiss: () => void } | null;
  isLeaving: boolean;
  memberRemoval?: MemberRemovalControls;
  displayName?: RoomDisplayNameControls;
  roomName?: RoomNameControls;
  avatarChange?: RoomAvatarControls;
  // ステップの時間の打ち替え。渡さない画面（入室確認の背景など）では数字を文字で出す。
  stepMinutes?: StepMinutesControls;
  // 2軸の軸の名前と背景の型。渡さない画面では入口を出さない。
  ideaMapSettings?: IdeaMapSettingsControls;
  skippedSteps?: SkippedStepsControls;
  // ルームのステップの並びと、並べ替えを送る操作（ADR 0045）。並びを配らない旧サーバーでは並べ替えない。
  flowSteps?: FlowStepsControls;
  // 進め方（課題からアイデアまで／アイデアだけ出す／フリーボード）。渡さない画面では選ぶ欄を出さない。
  boardMode?: BoardModeControls;
  // 始めるフェーズ。渡さない画面や旧サーバーでは、アイデアだけ出すを選べない。
  startPhase?: StartPhaseControls;
  noteStyle?: NoteStyleControls;
  connectedUserIds?: readonly string[];
  // 進み方（本流・アイデアだけ出す・フリーボードなど）が決まったか。決まる前は、どれかの進み方に
  // 見える中身（全体の流れ・進み方の説明・選択肢）を描かない。既定は決まっている。
  settingsLoaded?: boolean;
  // 開始待ちの「AI に相談」。AI を使えない環境やサーバーでは state が null で欄を出さない。
  // 自分の AI を入れる空き席を押したとき（自分の AI をつなぐ画面を開く）。渡さない画面では空き席を出さない。
  onInviteAi?: () => void;
  // ルームに入った AI の席（ADR 0055）。参加メンバーの並びに AI として出す。
  aiSeats?: readonly AiSeat[];
  // キャラ（ひらめ）がこの端末で初めて名乗るとき。開始待ちのこの 1 回だけ名前を言う。
  introduceCharacter?: boolean;
  // 展示のデモのルーム。進行役の画面に、来た人が入る QR を大きく出す。
  demo?: DemoRoom | null;
  recipeConsult?: RecipeConsultControls & {
    apply: (
      recipeId: RoomRecipeId,
      axisLabels: RecipeConsultCard["axisLabels"],
    ) => void;
    applyDisabled: boolean;
    currentRecipeId: RoomRecipeId | null;
  };
};

export function RoomLobbyView({
  members,
  currentUserId,
  phase,
  loginReturnHref,
  inviteCode,
  inviteUrl,
  connectionStatus,
  creating = false,
  failureNotice,
  isStarting,
  onStart,
  onLeave,
  leaveFailure,
  isLeaving,
  memberRemoval,
  displayName,
  roomName,
  avatarChange,
  stepMinutes,
  ideaMapSettings,
  skippedSteps,
  flowSteps,
  connectedUserIds,
  recipeConsult,
  settingsLoaded = true,
  boardMode,
  startPhase,
  noteStyle,
  onInviteAi,
  aiSeats = [],
  introduceCharacter = false,
  demo,
}: RoomLobbyViewProps) {
  const locale = useLocale();
  const t = useTranslations("app.lobby");
  const tCharacter = useTranslations("app.character");
  const isRemovingMember = memberRemoval?.pending ?? false;
  const isDisconnected = connectionStatus !== "open";
  const isConnectionStopped =
    connectionStatus === "auth-required" || connectionStatus === "unavailable";
  const lobbyRef = useRef<HTMLDivElement>(null);
  const leaveButtonRef = useRef<HTMLButtonElement>(null);
  const avatarDescriptionId = useId();
  const membersTitleId = useId();
  const inviteTitleId = useId();
  const disabled =
    isDisconnected || isStarting || isLeaving || isRemovingMember;
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const memberTriggerRef = useRef<HTMLElement | null>(null);
  const guideRef = useRef<HTMLElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  // 種類や見本は流れの下で選ぶ。選んだら流れの先頭へ戻し、変わったことがその場で見えるようにする。
  // 自分が選んだときだけ動かし、ほかの人の変更では読んでいる所を動かさない。
  const showFlowTop = () => {
    const behavior = reducedMotion ? "auto" : "smooth";
    // PC では枠の中が、スマホでは画面全体が動く。
    guideRef.current?.scrollTo?.({ top: 0, behavior });
    guideRef.current?.scrollIntoView?.({ block: "start", behavior });
  };
  const [replacedCount, setReplacedCount] = useState(0);
  const applyRecipe: NonNullable<typeof recipeConsult>["apply"] = (
    ...recipe
  ) => {
    recipeConsult?.apply(...recipe);
    setReplacedCount((count) => count + 1);
    showFlowTop();
  };

  return (
    <div
      ref={lobbyRef}
      tabIndex={-1}
      className={styles.lobby}
      data-testid="room-lobby-view"
      data-creating={creating || undefined}
      data-phase={
        phase.kind === "step"
          ? `phase${phase.phase}-step${phase.step}`
          : phase.kind
      }
      data-member-density={members.length <= 10 ? "few" : "many"}
    >
      <div className={styles.content}>
        <header className={styles.header}>
          <div className={styles.roomTitle}>
            {/* 状態が届く前に「テーマ未設定」と仮表示しない。高さは保って見出しの跳ねを防ぐ。 */}
            <h1
              aria-busy={
                (roomName && !roomName.loaded) || (!roomName && !settingsLoaded)
                  ? true
                  : undefined
              }
            >
              {roomName ? (
                roomName.loaded ? (
                  <Hint label={t("editTheme")}>
                    <button
                      type="button"
                      className={styles.editRoomTrigger}
                      // aria-label は付けない。付けると見出しの読み上げからテーマ名が消える。
                      disabled={roomName.disabled || roomName.pending}
                      onClick={roomName.request}
                    >
                      <span>{roomName.name ?? t("unsetTheme")}</span>
                      <Pencil
                        className={`size-4 ${styles.editRoomIcon}`}
                        aria-hidden="true"
                      />
                    </button>
                  </Hint>
                ) : (
                  "\u00a0"
                )
              ) : settingsLoaded ? (
                t("roomFallback")
              ) : (
                "\u00a0"
              )}
            </h1>
          </div>
          <span
            className={styles.memberCount}
            data-testid="room-lobby-view-member-count"
          >
            <Users size={18} aria-hidden="true" />
            {t("memberCount", { count: members.length })}
          </span>
        </header>

        <div className={styles.connectionSlot}>
          <RoomConnectionNotice
            returnHref={loginReturnHref}
            status={connectionStatus}
            className={
              isConnectionStopped
                ? `${styles.connection} ${styles.connectionError}`
                : styles.connection
            }
            testId="lobby-connection-status"
          />
          {connectionStatus === "open" && failureNotice ? (
            <BoardFailureNotice
              message={failureNotice.message}
              onDismiss={failureNotice.onDismiss}
              tone={failureNotice.tone}
              className={styles.connection}
            />
          ) : null}
        </div>

        <section
          className={styles.stage}
          aria-labelledby={membersTitleId}
          data-density={members.length <= 4 ? "spacious" : "compact"}
        >
          <div className={styles.stageScroll}>
            <div className={styles.stageHeading}>
              <h2
                className={styles.stageTitle}
                id={membersTitleId}
                // 句の間にブラウザが空白を挟まないよう、名前は一続きで渡す。
                aria-label={
                  members.length <= 4
                    ? `${t("readyHeadingFirst")}${
                        locale === "en" ? " " : ""
                      }${t("readyHeadingSecond")}`
                    : undefined
                }
              >
                {members.length <= 4 ? (
                  // 幅が足りないときも「はじめよ／う。」のように語の途中で折り返さない。
                  <>
                    <span className="inline-block">
                      {t("readyHeadingFirst")}
                    </span>
                    <wbr />
                    {locale === "en" ? " " : null}
                    <span className="inline-block">
                      {t("readyHeadingSecond")}
                    </span>
                  </>
                ) : (
                  t("memberHeading")
                )}
              </h2>
              <div id={avatarDescriptionId} className={styles.avatarMessage}>
                {avatarChange?.error ? (
                  <p role="alert" className="text-destructive">
                    {avatarChange.error}
                  </p>
                ) : null}
              </div>
            </div>
            <LobbyMembers
              members={members}
              aiSeats={aiSeats}
              onInviteAi={onInviteAi}
              currentUserId={currentUserId}
              connectedUserIds={connectedUserIds}
              avatarChange={isLobby(phase) ? avatarChange : undefined}
              avatarDescriptionId={avatarDescriptionId}
              disabled={disabled}
              nameDisabled={displayName?.disabled || displayName?.pending}
              onEditSelf={displayName?.request}
              onSelectMember={
                memberRemoval
                  ? (userId) => {
                      memberTriggerRef.current =
                        document.activeElement instanceof HTMLElement
                          ? document.activeElement
                          : null;
                      memberRemoval.request(userId);
                    }
                  : undefined
              }
            />
          </div>
          {/* キャラは、この端末で初めての開始待ちで 1 回だけ名乗る。 */}
          {introduceCharacter ? (
            <div className={styles.character}>
              <BoardCharacter
                message={t("characterIntro", { name: tCharacter("name") })}
              />
            </div>
          ) : null}
        </section>

        <section
          className={styles.inviteShelf}
          data-testid="room-lobby-view-invite"
          aria-labelledby={inviteTitleId}
        >
          {/* 見出しは読み上げだけに残す。アイコンと2行の見出しは文字が多く「AIっぽい」と
              感じられた（2026-12-03 オーナーの指摘）。コードとコピー・共有の操作で伝わる。 */}
          <h2 className="sr-only" id={inviteTitleId}>
            {`${t("inviteHeadingFirst")}${locale === "en" ? " " : ""}${t("inviteHeadingSecond")}`}
          </h2>
          <div className={styles.inviteCode}>
            <span>{t("inviteCode")}</span>
            <CopyInviteButton value={inviteCode} itemLabel={t("inviteCode")} />
          </div>
          <div className={styles.inviteUrl}>
            <InviteUrlActions
              value={inviteUrl}
              message={buildInviteMessage({
                roomName: roomName?.name,
                inviteCode,
                inviteUrl,
                locale: locale === "en" ? "en" : "ja",
              })}
              layout="inline"
            />
          </div>
          <Button
            type="button"
            onClick={onStart}
            disabled={disabled}
            data-testid="start-phase-button"
            size="lg"
            className={styles.start}
          >
            <Play size={20} aria-hidden="true" className="fill-current" />
            {isStarting ? t("starting") : t("start")}
          </Button>
        </section>

        {/* PC では左の列に置く。時間の打ち替えは開始より後でよいので、読み上げ・Tab の順も開始の後。 */}
        {demo ? (
          // 展示のデモは流れが決まっているので、選ぶ欄の代わりに来た人が入る QR を大きく出す。
          <div
            className={`${styles.guide} ${styles.demoGuide}`}
            data-facilitator={demo.isFacilitator}
          >
            <DemoInviteQr
              inviteUrl={withDemoLinkMark(inviteUrl)}
              className={styles.demoQr}
            />
          </div>
        ) : (
          <LobbyFlowGuide
            ref={guideRef}
            layout="timeline"
            replacedCount={replacedCount}
            className={styles.guide}
            loading={!settingsLoaded}
            stepMinutes={stepMinutes?.stepMinutes}
            onStepMinutesChange={stepMinutes?.change}
            stepMinutesDisabled={
              !stepMinutes || stepMinutes.disabled || isStarting || isLeaving
            }
            ideaMapSettings={ideaMapSettings?.ideaMapSettings}
            onIdeaMapSettingsChange={ideaMapSettings?.change}
            ideaMapSettingsDisabled={
              !ideaMapSettings ||
              ideaMapSettings.disabled ||
              isStarting ||
              isLeaving
            }
            skippedSteps={skippedSteps?.skippedSteps}
            onSkipToggle={skippedSteps?.toggle}
            flowSteps={flowSteps?.flowSteps}
            onArrange={flowSteps?.arrange}
            skipDisabled={
              !skippedSteps ||
              skippedSteps.disabled ||
              // 並べ替えを受け付けない旧サーバーでは、外す操作だけを見る。
              (!!flowSteps?.flowSteps && flowSteps.disabled) ||
              isStarting ||
              isLeaving
            }
            boardMode={boardMode?.boardMode}
            onBoardModeChange={
              boardMode &&
              ((mode) => {
                boardMode.change(mode);
                showFlowTop();
              })
            }
            boardModeDisabled={
              !boardMode || boardMode.disabled || isStarting || isLeaving
            }
            startPhase={startPhase?.startPhase}
            onStartPhaseChange={
              startPhase &&
              ((phase) => {
                startPhase.change(phase);
                showFlowTop();
              })
            }
            startPhaseDisabled={
              !startPhase || startPhase.disabled || isStarting || isLeaving
            }
            noteStyle={noteStyle?.noteStyle}
            onNoteStyleChange={noteStyle?.change}
            noteStyleDisabled={
              !noteStyle || noteStyle.disabled || isStarting || isLeaving
            }
            consult={
              recipeConsult?.state &&
              hasRecipeConsultContent({
                ...recipeConsult,
                state: recipeConsult.state,
              }) ? (
                <RecipeConsultPanel
                  state={recipeConsult.state}
                  pending={recipeConsult.pending}
                  failed={recipeConsult.failed}
                  disabled={recipeConsult.disabled}
                  applyDisabled={
                    recipeConsult.applyDisabled || isStarting || isLeaving
                  }
                  currentRecipeId={recipeConsult.currentRecipeId}
                  onConsult={recipeConsult.consult}
                  onApply={applyRecipe}
                />
              ) : null
            }
            recipes={
              recipeConsult?.state ? (
                <RecipeSampleChips
                  applyDisabled={
                    recipeConsult.applyDisabled || isStarting || isLeaving
                  }
                  currentRecipeId={recipeConsult.currentRecipeId}
                  onApply={applyRecipe}
                />
              ) : null
            }
          />
        )}

        <footer className={styles.footer}>
          <details className={styles.privacy}>
            <summary>{t("privacySummary")}</summary>
            <p>
              {t("privacyDescription")}{" "}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                {t("privacyLink")}
              </Link>
            </p>
          </details>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setLeaveDialogOpen(true)}
            disabled={isLeaving}
            ref={leaveButtonRef}
            data-testid="leave-button"
            className={styles.leave}
          >
            <DoorOpen size={16} aria-hidden="true" />
            {isLeaving ? t("leaving") : t("leave")}
          </Button>
        </footer>
      </div>

      {roomName ? <RoomNameDialog controls={roomName} /> : null}
      {displayName ? <RoomDisplayNameDialog controls={displayName} /> : null}
      {memberRemoval ? (
        <MemberRemoveDialog
          {...memberRemoval}
          onClosed={() => {
            if (memberTriggerRef.current?.isConnected)
              memberTriggerRef.current.focus();
            else lobbyRef.current?.focus();
          }}
        />
      ) : null}
      <LeaveConfirmDialog
        open={leaveDialogOpen && !isRemovingMember}
        onOpenChange={setLeaveDialogOpen}
        onConfirm={onLeave}
        isLeaving={isLeaving}
        failure={leaveFailure}
        onClosed={() => leaveButtonRef.current?.focus()}
      />
    </div>
  );
}

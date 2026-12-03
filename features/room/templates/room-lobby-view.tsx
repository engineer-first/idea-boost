"use client";

import { DoorOpen, Pencil, Play, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToasterPosition } from "@/components/ui/sonner";

import { isLobby, type RoomPhase } from "@/contracts/phase";
// WebSocket接続と操作の確定はroom-lobby.tsxが持ち、ここでは待機画面を組み立てる。
import {
  buildInviteMessage,
  CopyInviteButton,
  InviteUrlActions,
} from "@/features/invite";
import type { RoomScreenConnectionStatus } from "../logic/connection-status";
import type { Member } from "../logic/room-reducer";
import type { MemberRemovalControls } from "../logic/use-member-removal";
import type { RoomAvatarControls } from "../logic/use-room-avatar";
import type { RoomDisplayNameControls } from "../logic/use-room-display-name";
import type { RoomNameControls } from "../logic/use-room-name";
import { LeaveConfirmDialog } from "../molecules/leave-confirm-dialog";
import { LobbyFlowGuide } from "../molecules/lobby-flow-guide";
import { MemberRemoveDialog } from "../molecules/member-remove-dialog";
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
  // 開始ボタンが処理中のとき true（多重押下防止）。Container が setTimeout などで
  // 制御する想定。
  isStarting: boolean;
  onStart: () => void;
  // 退出。
  onLeave: () => void;
  isLeaving: boolean;
  memberRemoval?: MemberRemovalControls;
  displayName?: RoomDisplayNameControls;
  roomName?: RoomNameControls;
  avatarChange?: RoomAvatarControls;
  connectedUserIds?: readonly string[];
};

export function RoomLobbyView({
  members,
  currentUserId,
  phase,
  loginReturnHref,
  inviteCode,
  inviteUrl,
  connectionStatus,
  isStarting,
  onStart,
  onLeave,
  isLeaving,
  memberRemoval,
  displayName,
  roomName,
  avatarChange,
  connectedUserIds,
}: RoomLobbyViewProps) {
  const locale = useLocale();
  const t = useTranslations("app.lobby");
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
  // 右下の「スタート」「退出する」を通知で隠さないよう、この画面では上中央に出す。
  useToasterPosition("top-center");

  return (
    <div
      ref={lobbyRef}
      tabIndex={-1}
      className={styles.lobby}
      data-testid="room-lobby-view"
      data-phase={
        isLobby(phase) ? "lobby" : `phase${phase.phase}-step${phase.step}`
      }
      data-member-density={members.length <= 10 ? "few" : "many"}
    >
      <div className={styles.content}>
        <header className={styles.header}>
          <div className={styles.roomTitle}>
            {/* 状態が届く前に「テーマ未設定」と仮表示しない。高さは保って見出しの跳ねを防ぐ。 */}
            <h1 aria-busy={roomName && !roomName.loaded ? true : undefined}>
              {roomName ? (
                roomName.loaded ? (
                  <button
                    type="button"
                    className={styles.editRoomTrigger}
                    // aria-label は付けない。付けると見出しの読み上げからテーマ名が消える。
                    title={t("editTheme")}
                    disabled={roomName.disabled || roomName.pending}
                    onClick={roomName.request}
                  >
                    <span>{roomName.name ?? t("unsetTheme")}</span>
                    <Pencil
                      className={`size-4 ${styles.editRoomIcon}`}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  "\u00a0"
                )
              ) : (
                t("roomFallback")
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
            {members.length === 0 ? (
              <p className={styles.empty}>{t("waiting")}</p>
            ) : (
              <LobbyMembers
                members={members}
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
            )}
          </div>
        </section>

        <section
          className={styles.inviteShelf}
          data-testid="room-lobby-view-invite"
          aria-labelledby={inviteTitleId}
        >
          <div className={styles.inviteHeading}>
            <span className={styles.inviteIcon}>
              <UserPlus size={24} aria-hidden="true" />
            </span>
            <div>
              <h2
                className={styles.inviteTitle}
                id={inviteTitleId}
                // <wbr> の前後に空白を挟まないよう、名前は一続きで渡す。
                aria-label={`${t("inviteHeadingFirst")}${
                  locale === "en" ? " " : ""
                }${t("inviteHeadingSecond")}`}
              >
                {/* 狭い列でも「招／待」と語の途中で折り返さない。 */}
                {t("inviteHeadingFirst")}
                <wbr />
                {locale === "en" ? " " : null}
                {t("inviteHeadingSecond")}
              </h2>
            </div>
          </div>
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

        {/* PC では左の列に置く。操作を持たないので、読み上げ・Tab の順は開始の後でよい。 */}
        <LobbyFlowGuide className={styles.guide} />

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
        onClosed={() => leaveButtonRef.current?.focus()}
      />
    </div>
  );
}

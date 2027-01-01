"use client";

import {
  DoorOpen,
  Lock,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { SignOutControl } from "@/features/auth";
import {
  buildInviteMessage,
  CopyInviteButton,
  InviteUrlActions,
} from "@/features/invite";
import { MemberAvatar, MemberSelection } from "@/features/room-members";
import type { Member } from "../logic/room-reducer";
import type { RoomEntryLockControls } from "../logic/use-room-entry-lock";
import type { useRoomTimerSounds } from "../logic/use-room-timer-sounds";
import { TimerSoundControl, TimerSoundVolume } from "./timer-sound-control";

export type RoomMenuProps = {
  /** 右下に書く欄が出ているステップ。欄より手前に開く。 */
  overComposer: boolean;
  /** 渡したとき（スマホ縦）、参加者の一覧をこのメニューから開く。メニューが閉じ終わってから呼ぶ。 */
  onOpenMembers?: () => void;
  memberCount: number;
  aiSeatCount: number;
  /** 決選投票を始めるボタンの行（スマホ縦）。 */
  runoff?: ReactNode;
  /** 前のフェーズへ戻すボタン。 */
  rollback?: ReactNode;
  roomName?: string | null;
  onRenameRoom?: () => void;
  renameDisabled: boolean;
  self: Member | undefined;
  /** 自分がつながっているか。まだ分からない間は undefined。 */
  selfConnected: boolean | undefined;
  selfDisabled: boolean;
  onEditSelf?: () => void;
  sound: ReturnType<typeof useRoomTimerSounds>;
  inviteAvailable: boolean;
  inviteCode: string;
  inviteUrl: string;
  entryLock?: RoomEntryLockControls;
  onOpenFeedback?: (returnFocusTo: HTMLButtonElement | null) => void;
  /** 成果を公開した後か。退出の代わりにホームへ戻る道を出すだけで、招待や名前の変更を出さない判断は渡す側がする。 */
  published: boolean;
  isLeaving: boolean;
  leaveDisabled: boolean;
  onLeave: () => void;
  signOutAction?: () => Promise<void>;
  sessionKind?: "guest" | "account";
};

/** 右上の「…」。テーマ・自分の名前・音・招待・感想・退出など、進行ではないルームの操作をまとめる。 */
export function RoomMenu({
  overComposer,
  onOpenMembers,
  memberCount,
  aiSeatCount,
  runoff,
  rollback,
  roomName,
  onRenameRoom,
  renameDisabled,
  self,
  selfConnected,
  selfDisabled,
  onEditSelf,
  sound,
  inviteAvailable,
  inviteCode,
  inviteUrl,
  entryLock,
  onOpenFeedback,
  published,
  isLeaving,
  leaveDisabled,
  onLeave,
  signOutAction,
  sessionKind,
}: RoomMenuProps) {
  const t = useTranslations("app.boardHeader");
  const locale = useLocale() === "en" ? "en" : "ja";
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const inviteContentRef = useRef<HTMLDivElement>(null);
  const feedbackOpening = useRef(false);
  // スマホ縦で「…」から参加者一覧を開くとき。メニューが閉じてフォーカスを戻すと一覧が外を
  // 押されたとみなして閉じるので、戻さずに閉じ終わってから一覧を開く。
  const membersOpening = useRef(false);
  useEffect(() => {
    if (!open) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        triggerRef.current?.contains(target) ||
        contentRef.current?.contains(target) ||
        inviteContentRef.current?.contains(target) ||
        (target instanceof Element &&
          target.closest("[data-phase-rollback-dialog]"))
      )
        return;
      // ボードのパン開始はpointerdownの伝播を止めるため、その前に判定する。
      // 元のクリックやドラッグは消費せず、通常の操作へ渡す。
      setOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () =>
      document.removeEventListener(
        "pointerdown",
        handleOutsidePointerDown,
        true,
      );
  }, [open]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="h-10 w-8 shrink-0 p-0"
          aria-label={t("openRoomMenu")}
          ref={triggerRef}
          data-testid="room-menu-trigger"
          // スマホ縦は参加者一覧を「…」から開くので、外す確認を閉じたらここへ戻す（案 B）。
          data-member-menu-origin={onOpenMembers ? true : undefined}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      {/* 右端を操作欄の外枠＋円形タイマーの外枠（2px）まで広げ、開いたメニューの横からタイマーがはみ出さないようにする。 */}
      <PopoverContent
        ref={contentRef}
        alignOffset={-9}
        className={overComposer ? "z-[70] w-80 p-2" : "w-80 p-2"}
        aria-label={t("roomMenu")}
        onCloseAutoFocus={(event) => {
          if (membersOpening.current) {
            event.preventDefault();
            membersOpening.current = false;
            onOpenMembers?.();
            return;
          }
          if (!feedbackOpening.current) return;
          event.preventDefault();
          feedbackOpening.current = false;
        }}
      >
        {onOpenMembers ? (
          <Button
            type="button"
            variant="ghost"
            className="mb-1 h-10 w-full justify-start px-2 font-normal"
            onClick={() => {
              membersOpening.current = true;
              setOpen(false);
            }}
          >
            {aiSeatCount > 0
              ? t("participantsCountWithAi", {
                  count: memberCount,
                  ai: aiSeatCount,
                })
              : t("participantsCount", { count: memberCount })}
          </Button>
        ) : null}
        {/* スマホ縦の上の帯は「→」だけにし、決選投票はメニューから始める（案 B）。 */}
        {runoff}
        <div className="mb-1">
          {onRenameRoom ? (
            <Hint label={t("changeTheme")}>
              <Button
                type="button"
                variant="ghost"
                className="h-auto min-h-10 w-full items-center justify-between gap-2 px-2 py-2 text-left font-normal"
                // aria-label は付けない。付けると今のテーマ名が読み上げから消える。
                disabled={renameDisabled}
                onClick={() => {
                  setOpen(false);
                  onRenameRoom();
                }}
              >
                <span className="min-w-0 flex-1 break-all whitespace-normal text-base leading-6">
                  <span className="text-muted-foreground">{t("theme")}</span>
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
              <span className="text-muted-foreground">{t("theme")}</span>
              <span className="font-medium">{roomName ?? t("unsetTheme")}</span>
            </p>
          )}
        </div>
        {self ? (
          <>
            <MemberSelection
              name={
                onEditSelf ? t("renameMember", { name: self.name }) : self.name
              }
              onSelect={
                onEditSelf
                  ? () => {
                      setOpen(false);
                      onEditSelf();
                    }
                  : undefined
              }
              disabled={selfDisabled}
              className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left"
            >
              <MemberAvatar
                name={self.name}
                avatarId={self.avatarId}
                color={self.color}
                size={32}
                isMe
                isConnected={selfConnected}
              />
              <span className="min-w-0 flex-1 break-words text-base font-medium">
                {self.name}
              </span>
              {onEditSelf ? (
                <Pencil
                  className="size-3 shrink-0 text-muted-foreground"
                  aria-hidden
                />
              ) : null}
            </MemberSelection>
            <div aria-hidden="true" className="my-1 border-b border-border" />
          </>
        ) : null}

        <div className="flex flex-col gap-1">
          <div className="relative flex h-10 items-center px-2 pr-12 text-base">
            {t("timerSound")}
            <TimerSoundControl {...sound} />
          </div>
          {/* 音が鳴る間だけ、大きさを選べる。 */}
          {sound.enabled ? (
            <TimerSoundVolume
              volume={sound.volume}
              onVolumeChange={sound.onVolumeChange}
            />
          ) : null}
          {/* 成果公開後のルームには参加できないため招待を出さない。 */}
          {inviteAvailable ? (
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
                className={overComposer ? "z-[70] w-80" : "w-80"}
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
                setOpen(false);
                onOpenFeedback(triggerRef.current);
              }}
            >
              <MessageSquare aria-hidden="true" className="size-4" />
              {t("feedback")}
            </Button>
          ) : null}
          {rollback}
          {published ? (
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
              disabled={leaveDisabled}
              data-testid="leave-button"
              onClick={() => {
                setOpen(false);
                onLeave();
              }}
            >
              <DoorOpen className="size-4" aria-hidden="true" />
              {t(isLeaving ? "leaving" : "leave")}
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

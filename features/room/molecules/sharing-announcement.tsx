"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { MemberAvatar } from "@/features/room-members";
import { useWideBoard } from "../logic/use-wide-board";
import { Hirame } from "./hirame";
import styles from "./sharing-announcement.module.css";

export type SharingAnnouncementProps = {
  member: ProtocolMember;
  /** 発表者が自分のとき、主色の淡い面で強調し「あなたの順番です」と示す。 */
  isSelf?: boolean;
  /**
   * 聞く人から見て発表者の接続が切れているとき、名前の行を接続切れの知らせに替える。
   * 戻らない発表者を待って止まらないよう、右上の順番のメニューを開かずにパスできる（#1431）。
   */
  isDisconnected?: boolean;
  /** 接続切れのときだけ、案内の行の代わりに「パスする」を出す。 */
  onPass?: () => void;
  passDisabled?: boolean;
  /**
   * 発表の順番の操作（発表者本人の「次の人へ」）。案内の右に並べ、
   * 誰の番かの知らせと交代の操作を 1 つの部品にまとめる（2026-12-04 のオーナーの指摘）。
   */
  action?: ReactNode;
  /** 聞く人が送るリアクションのボタン。「リアクションを送ろう」の案内の右に並べ、探さずに押せるようにする。 */
  reactions?: ReactNode;
  /** ひらめの今の一言。広い画面では、名前の下の 1 行でひらめが言う。 */
  hostMessage?: string | null;
};

/**
 * 共有ステップで今の発表者をボード中央上部に出し続ける。
 * 右上の順番の小さな表示だけでは誰の番か気づきにくいため（#661）。
 * 広い幅では中央上部のステップの部品（テーマ・ステップの帯・次へ）の真下に置く。
 * iPad 幅（640〜900px）では中央だと右のマイ付箋の欄（幅 15rem）に届くため、欄の左に右寄せする。
 * スマホ縦（640px 未満）ではタイマーの段のすぐ下に全幅で置き、マイ付箋の欄はその下から始める。
 * 広い画面ではひらめがこの札に乗って司会をし、吹き出しの一言も名前の下の行で言う。知らせと吹き出しが
 * 別々に出ると付箋を隠し、読む場所も 2 か所になるため（左上のひらめは board-character.module.css で外す）。
 * 名前の下に発表者と聞く人それぞれの今することを1行で添え、
 * ステップガイドを開かなくても入った直後から動けるようにする（#1388）。
 */
export function SharingAnnouncement({
  member,
  isSelf = false,
  isDisconnected = false,
  onPass,
  passDisabled = false,
  action,
  reactions,
  hostMessage = null,
}: SharingAnnouncementProps) {
  const isHosted = useWideBoard();
  const t = useTranslations("app.boardSharing");
  const showsDisconnected = isDisconnected && !isSelf;
  const showsPass = showsDisconnected && onPass !== undefined;
  const showsReactions =
    reactions !== undefined && !isSelf && !showsDisconnected;
  const rootRef = useRef<HTMLDivElement>(null);
  const passedFromButtonRef = useRef(false);
  const usedActionRef = useRef<Element | null>(null);
  // 押した「パスする」が送信中に押せなくなったり、番が移って消えたりすると、
  // フォーカスが body に落ちて次の Tab が画面の先頭から始まる。押した本人だけ中央の表示へ移す（#1453）。
  // 右の操作（「次の人へ」）も同じく、押したボタンが消えたら中央の表示へ移す。
  // 同じ場所に「自分の番に戻す」が替わりに出ても、続けて押して番を戻さないよう、そのボタンへは移さない。
  useEffect(() => {
    const actionGone =
      usedActionRef.current !== null && !usedActionRef.current.isConnected;
    const passGone =
      passedFromButtonRef.current && !(showsPass && !passDisabled);
    if (!actionGone && !passGone) return;
    if (actionGone) usedActionRef.current = null;
    if (passGone) passedFromButtonRef.current = false;
    const root = rootRef.current;
    const active = document.activeElement;
    if (!root) return;
    if (active === null || active === document.body || root.contains(active)) {
      root.focus({ preventScroll: true });
    }
  });
  const instruction = isSelf ? t("selfInstruction") : t("listenerInstruction");
  const passButton = showsPass ? (
    // 枠は押せない層（pointer-events-none）なので、ボタンだけ押せるようにする。
    // 接続が切れた人のパスは確認を挟まない（順番のメニューの「パス」と同じ）。
    <Button
      type="button"
      variant="secondary"
      className="pointer-events-auto min-h-11 px-3 text-sm"
      aria-label={t("passMember", { name: member.name })}
      disabled={passDisabled}
      onClick={() => {
        passedFromButtonRef.current = true;
        onPass?.();
      }}
    >
      {t("pass")}
    </Button>
  ) : null;
  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      data-testid="sharing-current-presenter"
      data-board-fit-occupy="true"
      data-self={isSelf || undefined}
      data-hosted-by-hirame={isHosted || undefined}
      className={`pointer-events-none absolute outline-none focus-visible:ring-3 focus-visible:ring-ring/50 left-[var(--board-sharing-announcement-center,var(--board-step-bar-center,50%))] top-[var(--board-step-bar-bottom,112px)] z-[41] flex ${isHosted ? `gap-3 py-1.5 pr-3.5 pl-2 ${passButton && action ? styles.bothControls : ""}` : `gap-4 px-4 py-3 ${action || showsReactions ? "max-w-[min(34rem,calc(100%-24px))]" : "max-w-[min(28rem,calc(100%-24px))]"}`} -translate-x-1/2 items-center rounded-xl border text-base font-semibold shadow-tool max-[900px]:top-[156px] min-[640px]:max-[900px]:left-auto min-[640px]:max-[900px]:right-[calc(15rem+0.75rem)] min-[640px]:max-[900px]:max-w-[min(28rem,calc(100%-15rem-0.75rem))] min-[640px]:max-[900px]:translate-x-0 max-[639px]:left-0 max-[639px]:top-[calc(var(--board-timer-row-bottom,10rem)-var(--board-header-row-top,0.75rem))] max-[639px]:w-full max-[639px]:max-w-none max-[639px]:translate-x-0 ${isSelf ? "border-primary bg-primary-soft text-primary-strong" : "border-border bg-background"}`}
    >
      {isHosted ? (
        <span aria-hidden="true" className={styles.host}>
          <Hirame mood={isSelf ? "happy" : "idle"} className="h-auto w-full" />
        </span>
      ) : null}
      {/* live region は残したまま中身だけ差し替え、交代を確実に読み上げる。
          発表者が替わったら中身を出し直し、登場の動きで交代に気づけるようにする。
          右の「次の人へ」は読み上げの対象に含めない。 */}
      <div
        role="status"
        aria-live="polite"
        className={`flex min-w-0 flex-col items-start ${isHosted ? styles.hostedText : "gap-1"} ${isHosted && passButton ? styles.wideText : ""}`}
      >
        <span
          key={member.userId}
          className={`${styles.announcement} flex min-w-0 items-center ${isHosted ? "gap-2" : "gap-3"}`}
        >
          <MemberAvatar
            name={member.name}
            avatarId={member.avatarId}
            color={member.color}
            size={isHosted ? 24 : 32}
          />
          <span className="min-w-0 break-words [word-break:auto-phrase]">
            {isSelf
              ? t("yourTurn")
              : showsDisconnected
                ? t("memberDisconnected", { name: member.name })
                : t("memberTurn", { name: member.name })}
          </span>
        </span>

        {isHosted ? (
          <>
            {/* 一言は左上のひらめの読み上げ用の枠（board-character.tsx）が読むので、ここでは読まない。 */}
            {hostMessage ? (
              <span
                key={hostMessage}
                aria-hidden="true"
                className={`${styles.hostedLine} ${isSelf ? "text-primary-strong" : "text-muted-foreground"}`}
              >
                {hostMessage}
              </span>
            ) : null}
            {showsDisconnected ? null : (
              <span
                className={
                  hostMessage
                    ? "sr-only"
                    : `${styles.hostedLine} ${isSelf ? "text-primary-strong" : "text-muted-foreground"}`
                }
              >
                {instruction}
              </span>
            )}
          </>
        ) : passButton ? (
          <span className="pl-11">{passButton}</span>
        ) : showsDisconnected ? null : (
          // 左の余白はアバター（32px）と間隔（gap-3）の和で、名前の書き出しに揃える。
          // 900px 未満では、この行で案内を広げず名前の幅で折り返し、狭い画面で案内を細く保つ。
          <span
            className={`pl-11 text-sm font-normal [word-break:auto-phrase] max-[900px]:self-stretch max-[900px]:[contain:inline-size] ${isSelf ? "text-primary-strong" : "text-muted-foreground"}`}
          >
            {instruction}
          </span>
        )}
      </div>
      {isHosted && passButton ? (
        <div
          className={`${styles.hostedControls} ${action ? styles.fitControls : styles.narrowControls}`}
        >
          {passButton}
        </div>
      ) : null}
      {/* 押し間違えた「次の人へ」を戻せるのは短い間だけなので、接続切れの「パスする」と並べて残す。 */}
      {action ? (
        <div
          className={
            isHosted
              ? `${styles.hostedControls} ${passButton ? styles.fitControls : ""}`
              : "shrink-0"
          }
          onClickCapture={(event) => {
            usedActionRef.current =
              event.target instanceof Element
                ? event.target.closest("button")
                : null;
          }}
        >
          {action}
        </div>
      ) : showsReactions ? (
        // 名前付きのカーソルがボタンの上に見えると、誰の反応かが分かってしまう。
        <div
          className={`pointer-events-auto flex shrink-0 items-center gap-0.5 ${isHosted ? styles.hostedControls : ""}`}
          data-cursor-private="true"
        >
          {reactions}
        </div>
      ) : null}
    </div>
  );
}

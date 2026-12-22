"use client";

import "./sticky-note.css";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { createPortal } from "react-dom";
import { Hint } from "@/components/ui/tooltip";
import { NOTE_HEIGHT, NOTE_WIDTH } from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { cn } from "@/lib/utils";
import {
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  type DecidedNotePlacement,
} from "../logic/decided-note-placement";
import { getNoteShadow } from "../logic/note-shadow";

/**
 * 決定するモードで、押せば決定できる付箋に出す「はんこのカーソル」の出し方。
 * pointer: マウスの位置に付いて動く。keyboard: 付箋の中央に置く。
 * touch: タップした所に置き、もう一度のタップを待つ。
 */
export type DecideHintKind = "pointer" | "keyboard" | "touch";

export type NoteGrab = "still" | "movable" | "pressed" | "held";

export type StickyNoteProps = {
  ref?: React.Ref<HTMLDivElement>;
  noteId: string;
  isLifted?: boolean;
  isSelected?: boolean;
  isDecided?: boolean;
  /** board: 拡大して右上へ、reference: 拡大せず内側の右下へはんこを表示する。 */
  decisionPresentation?: "board" | "reference";
  /** large: 参照表示のはんこを、大きな札に合わせて大きくする（成果の盤面の主役の札）。押し方の動きは変えない。 */
  stampSize?: "large";
  /** stamp: 決めた後から見返す札。緑の枠と持ち上がりは付けず、押された形のはんこだけで示す。読み上げは札の見出しに任せる。 */
  decidedLook?: "frame" | "stamp";
  /** 盤面で採用したときに広げる起点とはんこの角。周りに重ならないよう盤面側が選ぶ。 */
  decisionPlacement?: DecidedNotePlacement;
  /** 渡すと、盤面の決定はんこが「確定を取り消す」ボタンになる（参照表示では無効）。 */
  onStampClick?: () => void;
  stampDisabled?: boolean;
  isAdoptionFocused?: boolean;
  /** 押せば決定できる付箋に、決定のはんこと同じ形の小さなはんこを出す。 */
  decideHint?: DecideHintKind | null;
  color?: NoteColor | null;
  children: React.ReactNode;
  /** 付箋の角に枠をまたいで貼る票の札。中身の切り抜きの外に描き、採用の拡大にも付いていく。 */
  voteBadge?: React.ReactNode;
  /**
   * 票の札を描く置き場（付箋と同じ位置にある、どの付箋より前の層）。渡すと札をそこへ描き、
   * 付箋の重なり順で隠れないようにする。採用の拡大は同じ起点で付いていく。
   */
  voteBadgeLayer?: HTMLElement;
  /** 前の層に描く札の枠に付けるクラス（除外した付箋の弱め方など、付箋本体と同じ見た目にする）。 */
  voteBadgeLayerClassName?: string;
  height?: number;
  /** ふきだし型で、本文の長さに合わせて狭めた幅。付箋型は付箋の幅のまま。 */
  width?: number;
  /** bubble: 角を丸め、作者色の濃い枠で囲んだふきだしの形で描く（しっぽは付けない）。 */
  shape?: NoteStyle;
  /** 参加者がつないだ AI が書いた付箋（ADR 0055）。作者色の代わりに AI の席の水色・点線の枠・角丸・右上のひし形で描く。 */
  aiAuthored?: boolean;
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
  /** 手ざわり（NoteCard だけ）。movable は掴める付箋、pressed は押している間、held は自分が掴んで動かしている間。 */
  grab?: NoteGrab;
  /** 押した点（付箋の左上からの %）。大きさを変える軸にする。 */
  grabOrigin?: string;
  "data-editing"?: boolean;
  "data-vote-drop-target"?: boolean;
  "data-excluded"?: boolean;
};

// RoomBoard の molecule。共有ボードとマイ付箋で共通利用する付箋の見た目だけを担う。
export function StickyNote({
  ref,
  noteId,
  isLifted = false,
  isSelected = false,
  isDecided = false,
  decisionPresentation = "board",
  stampSize,
  decidedLook = "frame",
  decisionPlacement = DEFAULT_DECIDED_NOTE_PLACEMENT,
  onStampClick,
  stampDisabled = false,
  isAdoptionFocused = false,
  decideHint = null,
  color = "yellow",
  children,
  voteBadge = null,
  voteBadgeLayer,
  voteBadgeLayerClassName,
  height = NOTE_HEIGHT,
  width = NOTE_WIDTH,
  shape = "sticky",
  aiAuthored = false,
  className,
  style,
  testId,
  grab,
  grabOrigin,
  "data-editing": dataEditing,
  "data-vote-drop-target": dataVoteDropTarget,
  "data-excluded": dataExcluded,
}: StickyNoteProps) {
  const t = useTranslations("app.boardStickyNote");
  const decidedNoteOrigin = `${decisionPlacement.originX * 100}% ${decisionPlacement.originY * 100}%`;
  const isFramed = isDecided && decidedLook === "frame";
  const voteLayer =
    voteBadge === null ? null : (
      <div
        data-slot="sticky-note-vote-layer"
        className="sticky-note-vote-layer pointer-events-none absolute inset-0 z-20"
      >
        {voteBadge}
      </div>
    );
  const grabStyle =
    grab === undefined
      ? {}
      : {
          ["--note-grab-origin" as string]: grabOrigin,
          ["--note-lifted-shadow" as string]: getNoteShadow(noteId, {
            isLifted: true,
          }),
        };
  return (
    <div
      ref={ref}
      data-slot="sticky-note"
      data-testid={testId}
      data-note-id={noteId}
      data-grab={grab}
      data-selected={isSelected || undefined}
      data-decided={isDecided || undefined}
      data-decision-presentation={decisionPresentation}
      data-stamp-size={
        decisionPresentation === "reference" ? stampSize : undefined
      }
      data-stamp-corner={
        decisionPresentation === "board"
          ? decisionPlacement.stampCorner
          : undefined
      }
      data-adoption-focused={isAdoptionFocused || undefined}
      data-editing={dataEditing || undefined}
      data-vote-drop-target={dataVoteDropTarget || undefined}
      data-excluded={dataExcluded || undefined}
      data-note-style={shape === "bubble" ? "bubble" : undefined}
      data-ai-authored={aiAuthored || undefined}
      className={cn(
        "sticky-note relative isolate flex flex-col",
        shape === "bubble" || aiAuthored ? "rounded-xl" : "rounded-note",
        className,
      )}
      style={{
        width,
        height,
        ["--decided-note-origin" as string]: decidedNoteOrigin,
        ...grabStyle,
        ...style,
        color:
          color === null || aiAuthored
            ? "var(--foreground)"
            : NOTE_COLOR_STYLES[color].foregroundColor,
      }}
    >
      {/* 座標・投票・操作面は外側の固定サイズを使い、紙面と中身を同じ原点で拡大する。 */}
      <div
        data-slot="sticky-note-paper"
        className={cn(
          "sticky-note-paper pointer-events-none absolute inset-0 -z-10",
          shape === "bubble" || aiAuthored ? "rounded-xl" : "rounded-note",
        )}
        style={{
          backgroundColor: aiAuthored
            ? "var(--ib-color-ai-seat-soft)"
            : color === null
              ? "var(--background)"
              : NOTE_COLOR_STYLES[color].backgroundColor,
          boxShadow:
            dataExcluded && !isSelected
              ? "none"
              : [
                  ...(isSelected
                    ? [
                        "0 0 0 1px var(--ib-color-surface)",
                        "0 0 0 3px var(--ib-color-state-select)",
                      ]
                    : []),
                  dataExcluded || (shape === "bubble" && !isFramed && !isLifted)
                    ? "0 0 0 0 transparent"
                    : isFramed
                      ? "0 6px 4px -4px rgba(15,23,42,.35),0 26px 32px -10px rgba(15,23,42,.38)"
                      : getNoteShadow(noteId, { isLifted }),
                ].join(", "),
          // 色に rgb(from …) を使うため、一括指定ではなく幅・線種・色に分けて書く。
          // ふきだしは紙の影を付けず、hidane のように同じ系統の濃い枠で白い盤面から形を浮かせる。
          borderWidth: dataExcluded
            ? 1
            : shape === "bubble" || aiAuthored
              ? 2
              : undefined,
          borderStyle:
            dataExcluded || aiAuthored
              ? "dashed"
              : shape === "bubble"
                ? "solid"
                : undefined,
          borderColor: dataExcluded
            ? "rgb(from var(--ib-color-state-excluded) r g b / 75%)"
            : aiAuthored
              ? "var(--ib-color-ai-seat)"
              : shape === "bubble"
                ? bubbleBorderColor(color)
                : undefined,
          outline: isFramed
            ? "4px solid var(--ib-color-state-decided)"
            : isAdoptionFocused
              ? "3px dashed var(--ib-color-state-focus)"
              : "4px solid transparent",
          outlineOffset: 4,
        }}
      />
      {aiAuthored ? (
        // AI が書いた印。名前や文言は付けず、右上の枠の上に小さなひし形だけを置く（本文に重ねない）。
        <span
          aria-hidden="true"
          data-slot="sticky-note-ai-mark"
          className="pointer-events-none absolute -top-1 right-3 z-20 size-2 rotate-45 rounded-[1px] bg-ai-seat ring-2 ring-background"
        />
      ) : null}
      {voteLayer === null
        ? null
        : voteBadgeLayer === undefined
          ? voteLayer
          : createPortal(
              // 札の層では、付箋と同じ大きさの枠に札を描き、採用の拡大（sticky-note.css）を合わせる。
              // 札を押した先の付箋が分かるよう、付箋の ID も付ける。
              <div
                data-slot="sticky-note-vote-frame"
                data-note-id={noteId}
                data-grab={grab}
                data-decided={isDecided || undefined}
                data-decision-presentation={decisionPresentation}
                data-excluded={dataExcluded || undefined}
                className={cn(
                  "sticky-note pointer-events-none relative",
                  voteBadgeLayerClassName,
                )}
                style={{
                  width,
                  height,
                  ["--decided-note-origin" as string]: decidedNoteOrigin,
                  ...grabStyle,
                }}
              >
                {voteLayer}
              </div>,
              voteBadgeLayer,
            )}
      {/* はんこは中身のクリップ領域から分け、本文・投票シールより前面に描く。 */}
      <div
        data-slot="sticky-note-stamp-layer"
        className="sticky-note-stamp-layer pointer-events-none absolute inset-0 z-30"
      >
        {onStampClick && decisionPresentation === "board" ? (
          <Hint label={isDecided ? t("undo") : undefined}>
            <button
              type="button"
              aria-label={t("stampAria")}
              aria-hidden={!isDecided || undefined}
              tabIndex={isDecided ? 0 : -1}
              disabled={stampDisabled || !isDecided}
              className="sticky-note-stamp sticky-note-stamp-action"
              // 盤面のパン・範囲選択へ押下が渡らないようにする。
              onPointerDown={(event) => event.stopPropagation()}
              onClick={onStampClick}
            >
              {t("decision")}
            </button>
          </Hint>
        ) : decidedLook === "stamp" ? (
          isDecided ? (
            <span aria-hidden="true" className="sticky-note-stamp">
              {t("decision")}
            </span>
          ) : null
        ) : (
          <span
            role="status"
            aria-label={
              decisionPresentation === "reference"
                ? t("adopted")
                : t("issueDecision")
            }
            aria-hidden={!isDecided || undefined}
            className="sticky-note-stamp"
          >
            {t("decision")}
          </span>
        )}
        {decideHint !== null && !isDecided ? (
          // 当たり判定は付箋全体なので、これは押せることの手がかりだけを担う。
          // 読み上げは当たり判定の名前に任せる。位置は盤面が --decide-cursor-x/y で渡す
          // （渡さなければ付箋の中央）。押し方の文言（「クリックで決定」など）は添えない。
          <span
            aria-hidden="true"
            data-testid="decide-stamp-cursor"
            data-kind={decideHint}
            className="decide-stamp-cursor"
          >
            <span className="decide-stamp-cursor-mark">{t("decision")}</span>
          </span>
        ) : null}
      </div>
      <div
        data-slot="sticky-note-content"
        className="sticky-note-content relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-note"
      >
        {children}
      </div>
    </div>
  );
}

// ふきだしの枠の色。作者色の濃い色（accentColor）を地に少し寄せ、枠が文字より目立たないようにする。
export function bubbleBorderColor(color: NoteColor | null): string {
  if (color === null) return "var(--border)";
  const { accentColor, backgroundColor } = NOTE_COLOR_STYLES[color];
  return `color-mix(in oklab, ${accentColor} 65%, ${backgroundColor})`;
}

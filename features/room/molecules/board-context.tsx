"use client";

import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { NOTE_HEIGHT, NOTE_LEGACY_FONT_SIZE } from "@/contracts/board";
import { isPhaseStep, type RoomPhase } from "@/contracts/phase";
import type { Carryover } from "@/contracts/room-protocol";
import { DotVoteSticker } from "@/features/dot-vote";
import { StickyNote } from "@/features/notes";
import { useFreeBoardRoom } from "../logic/free-board-room-context";
import { isIdeaMapViewportStep } from "../logic/idea-value-feasibility-map";
import { usePhoneBoard } from "../logic/use-wide-board";
import styles from "./board-context.module.css";
import { BoardHomeCorner } from "./board-home-link";
import { BoardLocation } from "./board-location";
import { BoardSheet } from "./board-sheet";
import type { PhaseStepTrailRestartWriting } from "./phase-step-trail";

export type BoardContextProps = {
  initialDisclosureId?: "hmw" | "issue" | null;
  phase: RoomPhase;
  outcomePublished?: boolean;
  hmwDecidedIssue: string | null;
  decidedHmw: string | null;
  issueReference?: Carryover | null;
  hmwReference?: Carryover | null;
  // 現在地カードの中、現在地ボタンの右に並べる操作（「進め方」）。
  guideControl?: ReactNode;
  // 広い画面では現在のステップと「進め方」を中央のステップバーで示すため、現在地カードごと出さない。
  locationOnNarrowOnly?: boolean;
  locationActionOnly?: boolean;
  // 渡したときは、現在地カードの左端に「↶ 個人」を出して個人に戻って書き足せる。
  restartWriting?: PhaseStepTrailRestartWriting;
  // 作業中に「テーマ何だっけ」とメニューを開かずに済むよう常に見せる。渡さない画面では出さない。
  roomName?: string | null;
  // ルームの状態が届く前は高さだけ保つ。テーマが無いと分かったら出さない。
  roomNameLoading?: boolean;
};

export function BoardContext({
  initialDisclosureId,
  phase,
  outcomePublished,
  hmwDecidedIssue,
  decidedHmw,
  issueReference,
  hmwReference,
  guideControl,
  locationOnNarrowOnly,
  locationActionOnly,
  restartWriting,
  roomName,
  roomNameLoading = false,
}: BoardContextProps) {
  const t = useTranslations("app.boardContext");
  const usesIdeaMapViewport = isIdeaMapViewportStep(phase, useFreeBoardRoom());
  // 2軸マップのステップは、前のステップで開いたカードを持ち越さず閉じて入る。
  // 開いたカードがマップの左上と縦軸の「高」を隠すため。
  const phaseKey =
    phase.kind !== "step"
      ? "lobby"
      : usesIdeaMapViewport
        ? `${phase.phase}-${phase.step}`
        : String(phase.phase);
  const defaultInitialId =
    phase.kind === "step" && !usesIdeaMapViewport
      ? phase.phase === 3
        ? "hmw"
        : phase.phase === 2
          ? "issue"
          : null
      : null;
  const initialId =
    initialDisclosureId === undefined ? defaultInitialId : initialDisclosureId;
  const [openState, setOpenState] = useState<{
    phaseKey: string;
    id: string | null;
  }>({ phaseKey, id: initialId });
  if (openState.phaseKey !== phaseKey) {
    setOpenState({ phaseKey, id: initialId });
  }
  const openDisclosureId =
    openState.phaseKey === phaseKey ? openState.id : initialId;
  // スマホ縦では決定事項を小さな札だけにし、押すと下のシートで全文を読む（A1）。
  // 盤面の上に本文のカードを広げず、付箋の場所を残す。
  const isPhoneBoard = usePhoneBoard();
  // スマホ縦の上の帯があるときは、ヒントと決定事項の札を帯のすぐ下の 1 行に並べ、
  // 下の付箋を書く場所・盤面を広く残す。
  const usesPhoneRow = isPhoneBoard && locationActionOnly === true;
  // アイデアマップの広い幅では、札の帯に見出しと本文を1行で並べる。
  const showsInlineContent = usesIdeaMapViewport && !isPhoneBoard;
  // 開いたシートはステップが変わるか広い幅になったら閉じ、狭い幅へ戻っても勝手に開き直さない。
  const [sheetState, setSheetState] = useState<{
    phaseKey: string;
    id: string;
  } | null>(null);
  if (
    sheetState !== null &&
    (sheetState.phaseKey !== phaseKey || !isPhoneBoard)
  ) {
    setSheetState(null);
  }
  const sheetDisclosureId =
    isPhoneBoard && sheetState?.phaseKey === phaseKey ? sheetState.id : null;
  const id = useId();
  const disclosures = [
    {
      id: "hmw",
      label: t("decidedQuestion"),
      votePhase: 2 as const,
      content: decidedHmw,
      reference: hmwReference,
    },
    {
      id: "issue",
      label: t("decidedChallenge"),
      votePhase: 1 as const,
      content: hmwDecidedIssue,
      reference: issueReference,
    },
  ].filter((item) => item.content !== null);

  return (
    <header
      data-testid="board-context-hud"
      data-hmw-writing={isPhaseStep(phase, 2, 1) || undefined}
      className={`pointer-events-none min-w-0 shrink-0 ${usesPhoneRow ? "flex h-[50px] items-center gap-1" : ""}`}
    >
      <BoardLocation
        phase={phase}
        outcomePublished={outcomePublished}
        action={guideControl}
        narrowOnly={locationOnNarrowOnly}
        actionOnly={locationActionOnly}
        restartWriting={restartWriting}
      />
      {/* テーマを付けていないルームでは「テーマ未設定」を出さない（2026-12-03 オーナーの指摘）。
          2 行になるときは文節で折り、行の長さをそろえる（末尾の数文字だけが次の行に落ちないように）。 */}
      <div className="flex items-start gap-1.5 empty:hidden max-[639px]:hidden">
        <BoardHomeCorner className="board-hud pointer-events-auto mt-2 size-9 rounded-xl border border-border bg-background shadow-tool" />
        {roomName !== undefined && (roomName !== null || roomNameLoading) ? (
          <p
            data-testid="board-room-theme"
            title={roomName ?? undefined}
            aria-busy={roomNameLoading || undefined}
            className="board-hud pointer-events-auto mt-2 line-clamp-2 w-fit max-w-full min-w-0 break-words text-balance [word-break:auto-phrase] rounded-xl border border-border bg-background px-3 py-1 text-sm shadow-tool max-[639px]:hidden"
          >
            {roomNameLoading || roomName === null ? (
              "\u00a0"
            ) : (
              <>
                <span className="text-muted-foreground">{t("themeLabel")}</span>
                <span className="font-medium">{roomName}</span>
              </>
            )}
          </p>
        ) : null}
      </div>
      {disclosures.length > 0 ? (
        <div
          className={`${styles.references} board-hud pointer-events-auto ${usesPhoneRow ? "flex min-w-0 gap-1" : isPhoneBoard ? "flex w-[200px] flex-wrap gap-2 pt-2" : usesIdeaMapViewport ? "grid w-full grid-cols-2 items-stretch gap-2 pt-2 max-[639px]:grid-cols-1" : "w-[200px] space-y-2 pt-2"}`}
          data-layout={usesIdeaMapViewport ? "map-workspace" : "stacked"}
          data-testid="board-context-references"
        >
          {disclosures.map((disclosure) => {
            // スマホ縦では、開いているのは下のシートだけ。広い幅の既定の展開は使わない。
            const isOpen = isPhoneBoard
              ? sheetDisclosureId === disclosure.id
              : openDisclosureId === disclosure.id;
            const triggerId = `${id}-${disclosure.id}-trigger`;
            const contentId = `${id}-${disclosure.id}-content`;
            const note = (
              <StickyNote
                noteId={
                  disclosure.reference?.noteId ?? `reference-${disclosure.id}`
                }
                color={disclosure.reference?.color ?? null}
                isDecided
                decisionPresentation="reference"
                // 中身に合わせて伸ばし、長い本文だけを上限の中でスクロールさせる。
                style={{ height: "auto", minHeight: NOTE_HEIGHT }}
                // 票の札は付箋の下の辺からはみ出すので、枠で切れないよう下に空きを取る。
                className={`${styles.referenceNote} max-h-60 ${
                  disclosure.reference?.dotVotes ? "mb-5" : ""
                }`}
                // 票の札は盤面の付箋と同じ右下に、下の辺にまたがせて貼る。右下の内側には
                // はんこ（右から 8px、幅 44px、傾きの分だけ広い）が入るので、盤面と同じくその左へずらす
                // （参照欄の枠で右が切れないよう、横には出さない）。
                voteBadge={
                  disclosure.reference?.dotVotes ? (
                    <span className="absolute right-15 -bottom-5 flex gap-1">
                      <DotVoteSticker
                        kind="subjective"
                        phase={disclosure.votePhase}
                        state="result"
                        count={disclosure.reference.dotVotes.subjective}
                        jitterSeed={disclosure.reference.noteId}
                      />
                      <DotVoteSticker
                        kind="objective"
                        phase={disclosure.votePhase}
                        state="result"
                        count={disclosure.reference.dotVotes.objective}
                        jitterSeed={disclosure.reference.noteId}
                      />
                    </span>
                  ) : null
                }
              >
                <section
                  data-testid={`board-reference-${disclosure.id}-content`}
                  tabIndex={isOpen ? 0 : -1}
                  aria-label={t("contentLabel", { label: disclosure.label })}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  style={{
                    fontSize:
                      disclosure.reference?.fontSize ?? NOTE_LEGACY_FONT_SIZE,
                    lineHeight: 1.5,
                  }}
                >
                  <p className="whitespace-pre-wrap break-words">
                    {disclosure.content}
                  </p>
                </section>
                {/* 内側の右下に傾けて押すはんこ（44px）が本文にかからないよう、下に空きを取る。 */}
                <div aria-hidden="true" className="h-15 shrink-0" />
              </StickyNote>
            );
            const trigger = (
              <button
                id={triggerId}
                type="button"
                // 帯に本文も見せるときは、見えている文字を見える順で読み上げ名に含める（WCAG 2.5.3）。
                aria-label={
                  showsInlineContent
                    ? `${disclosure.label} ${disclosure.content}`
                    : undefined
                }
                aria-expanded={isOpen}
                aria-haspopup={isPhoneBoard ? "dialog" : undefined}
                aria-controls={isPhoneBoard ? undefined : contentId}
                className={`flex min-h-9 ${isPhoneBoard ? "w-auto max-w-full gap-1 px-1.5" : "w-full gap-1.5 px-2"} cursor-pointer items-center rounded-lg bg-background py-1.5 text-left text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
                onClick={
                  isPhoneBoard
                    ? () => setSheetState({ phaseKey, id: disclosure.id })
                    : usesIdeaMapViewport
                      ? undefined
                      : () =>
                          setOpenState({
                            phaseKey,
                            id: isOpen ? null : disclosure.id,
                          })
                }
              >
                {disclosure.id === "hmw" || disclosure.id === "issue" ? (
                  <Check
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                ) : null}
                <span
                  className={
                    usesIdeaMapViewport
                      ? // 本文が1文字と「…」も入らない幅では、文字の一部だけを見せず、
                        // 本文を次の行へ送って高さ1行の外へ隠す。
                        "flex h-5 min-w-0 flex-1 flex-wrap items-center gap-x-1 overflow-hidden"
                      : "flex min-w-0 flex-1 items-center gap-1"
                  }
                >
                  {/* 英語の見出しは帯の幅に収まらないことがある。枠の端で文字を
                      切らず「…」で省く（日本語の見出しは幅が足りて縮まない）。 */}
                  <span className="min-w-0 max-w-full truncate">
                    {disclosure.label}
                  </span>
                  {showsInlineContent ? (
                    <span
                      className="min-w-[2em] flex-1 basis-0 truncate font-normal text-muted-foreground"
                      title={disclosure.content ?? undefined}
                    >
                      {disclosure.content}
                    </span>
                  ) : null}
                </span>
                {isPhoneBoard ? (
                  <ChevronRight
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                ) : (
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-3.5 shrink-0 text-muted-foreground ${isOpen ? "rotate-180" : ""}`}
                  />
                )}
              </button>
            );

            return (
              <section
                key={disclosure.id}
                className={
                  isPhoneBoard
                    ? "min-w-0"
                    : usesIdeaMapViewport
                      ? "relative min-w-0"
                      : "w-[200px]"
                }
                data-testid={
                  disclosure.id === "hmw" || disclosure.id === "issue"
                    ? `board-reference-${disclosure.id}`
                    : `board-context-${disclosure.id}`
                }
                data-open={isOpen}
              >
                {isPhoneBoard ? (
                  <>
                    {trigger}
                    {sheetDisclosureId === disclosure.id ? (
                      <BoardSheet
                        label={disclosure.label}
                        testId={`board-reference-${disclosure.id}-sheet`}
                        onClose={() => setSheetState(null)}
                      >
                        {/* 決定の枠は付箋の外に描くので、上の端が切れないよう空きを取る。 */}
                        <div className="flex justify-center pt-3 pb-1">
                          {note}
                        </div>
                      </BoardSheet>
                    ) : null}
                  </>
                ) : usesIdeaMapViewport ? (
                  <Popover
                    open={isOpen}
                    onOpenChange={(open) =>
                      setOpenState({
                        phaseKey,
                        id: open ? disclosure.id : null,
                      })
                    }
                  >
                    <PopoverTrigger asChild>{trigger}</PopoverTrigger>
                    <PopoverContent
                      id={contentId}
                      aria-labelledby={triggerId}
                      side="bottom"
                      align="start"
                      sideOffset={8}
                      collisionPadding={8}
                      onInteractOutside={(event) => {
                        const originalTarget =
                          event.detail.originalEvent.target;
                        if (
                          originalTarget instanceof Element &&
                          originalTarget.closest(
                            '[data-testid="board-scroller"], [data-testid="board-location-card"]',
                          )
                        )
                          event.preventDefault();
                      }}
                      className="z-[60] w-[216px] max-w-[calc(100vw-1rem)] border-0 bg-transparent p-2 shadow-none"
                      data-testid={`board-reference-${disclosure.id}-popover`}
                    >
                      {note}
                    </PopoverContent>
                  </Popover>
                ) : (
                  <>
                    {trigger}
                    <section
                      id={contentId}
                      aria-labelledby={triggerId}
                      aria-hidden={!isOpen}
                      inert={!isOpen}
                      hidden={!isOpen}
                      data-open={isOpen}
                      className={styles.disclosure}
                    >
                      <div className={`${styles.disclosureInner} p-2 -mx-2`}>
                        {note}
                      </div>
                    </section>
                  </>
                )}
              </section>
            );
          })}
        </div>
      ) : null}
    </header>
  );
}

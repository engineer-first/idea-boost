"use client";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { NOTE_WIDTH } from "@/contracts/board";
import type { CompletedBoard } from "@/contracts/completed-rooms";
import { DEFAULT_IDEA_MAP_SETTINGS } from "@/contracts/idea-map-settings";
import { resolveIdeaMapAxisLabels } from "@/features/room";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getPaperShadow } from "@/lib/paper-shadow";
import {
  layoutCompletedBoard,
  type PlacedCompletedNote,
} from "./completed-board-layout";
import { type BoardFit, useBoardFit } from "./use-board-fit";

// 全文の欄の幅。狭い画面では盤面の下端いっぱいに出す。
const DETAIL_WIDTH = 320;
const NARROW = 560;

/**
 * 見返す場面の盤面。付箋は読み上げられる文字の並びとして描き、押すとその場に全文を出す。
 * 置き場の大きさに合わせて縮めるので、親が高さと幅を決める。
 */
export function CompletedBoardView({
  board,
  insetTop = 0,
}: {
  board: CompletedBoard;
  /** 盤面の上端に重ねて置く物の高さ。付箋をその下に描く。 */
  insetTop?: number;
}) {
  const t = useTranslations("app.completedRoomDetail.board");
  const locale = useLocale() === "en" ? "en" : "ja";
  const layout = useMemo(() => layoutCompletedBoard(board), [board]);
  const stageRef = useRef<HTMLDivElement>(null);
  const fit = useBoardFit(stageRef, layout.bounds, 16, insetTop);
  const [openId, setOpenId] = useState<string | null>(null);
  const noteRefs = useRef(new Map<string, HTMLButtonElement>());
  const detailId = useId();
  // 場面が替わったら、前の場面の全文を閉じる。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 盤面が替わったときだけ閉じる
  useEffect(() => setOpenId(null), [board]);
  const open = layout.notes.find((n) => n.note.id === openId) ?? null;
  const axes = layout.map
    ? resolveIdeaMapAxisLabels(
        board.ideaMapSettings ?? DEFAULT_IDEA_MAP_SETTINGS,
        locale,
      )
    : null;
  const close = () => {
    if (!openId) return;
    noteRefs.current.get(openId)?.focus();
    setOpenId(null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && openId) {
      event.stopPropagation();
      close();
    }
  };
  const metaOf = (placed: PlacedCompletedNote) => [
    ...(placed.adopted ? [t("adopted")] : []),
    ...(placed.note.excluded ? [t("excluded")] : []),
    ...placed.groups.map((name) => t("group", { name })),
  ];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape で全文を閉じる受け口。操作そのものは付箋のボタンが持つ
    <div
      ref={stageRef}
      className="relative size-full overflow-hidden"
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        // 付箋と全文の外を押したら閉じる。
        if (!(event.target as HTMLElement).closest("[data-keep-detail]"))
          setOpenId(null);
      }}
    >
      {layout.notes.length === 0 ? (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-base text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            transform: `translate(${fit.offsetX}px, ${fit.offsetY}px) scale(${fit.scale})`,
          }}
        >
          {layout.axes && axes ? (
            <>
              <div
                aria-hidden="true"
                className="absolute bg-border"
                style={{
                  left: layout.axes.yLabel.x - 1.5,
                  top: layout.axes.lineTop,
                  width: 3,
                  height: layout.axes.lineBottom - layout.axes.lineTop,
                }}
              />
              <div
                aria-hidden="true"
                className="absolute bg-border"
                style={{
                  left: layout.axes.lineLeft,
                  top: layout.axes.xLabel.y - 1.5,
                  width: layout.axes.lineRight - layout.axes.lineLeft,
                  height: 3,
                }}
              />
              <p
                className="absolute -translate-x-1/2 text-lg font-bold whitespace-nowrap text-muted-foreground"
                style={{
                  left: layout.axes.yLabel.x,
                  top: layout.axes.yLabel.y + 8,
                }}
              >
                <span aria-hidden="true">↑ {axes.y}</span>
                <span className="sr-only">{t("axisY", { name: axes.y })}</span>
              </p>
              <p
                className="absolute w-max max-w-48 -translate-y-1/2 text-lg font-bold text-muted-foreground"
                style={{
                  left: layout.axes.xLabel.x,
                  top: layout.axes.xLabel.y,
                }}
              >
                <span aria-hidden="true">{axes.x} →</span>
                <span className="sr-only">{t("axisX", { name: axes.x })}</span>
              </p>
            </>
          ) : null}
          {layout.groups.map((group) => (
            <div
              key={group.id}
              aria-hidden="true"
              className="absolute rounded-xl border-2 border-primary/40 bg-primary/5"
              style={{
                left: group.x,
                top: group.y,
                width: group.width,
                height: group.height,
              }}
            >
              <span className="absolute top-1 left-2 max-w-[calc(100%-1rem)] truncate text-sm">
                {group.name}
              </span>
            </div>
          ))}
          <ul>
            {layout.notes.map((placed) => {
              const { note } = placed;
              const meta = metaOf(placed);
              const expanded = openId === note.id;
              return (
                <li
                  key={note.id}
                  className="absolute"
                  style={{
                    left: placed.x,
                    top: placed.y,
                    width: NOTE_WIDTH,
                    height: placed.height,
                    zIndex: placed.adopted ? 2 : undefined,
                  }}
                >
                  <button
                    ref={(element) => {
                      if (element) noteRefs.current.set(note.id, element);
                      else noteRefs.current.delete(note.id);
                    }}
                    type="button"
                    data-keep-detail
                    aria-expanded={expanded}
                    aria-controls={expanded ? detailId : undefined}
                    onClick={() => setOpenId(expanded ? null : note.id)}
                    className="flex size-full flex-col items-start justify-start overflow-hidden rounded-[2px] p-2 text-left whitespace-pre-wrap break-words focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none"
                    style={{
                      fontSize: note.fontSize,
                      lineHeight: "1.5",
                      backgroundColor:
                        NOTE_COLOR_STYLES[note.color].backgroundColor,
                      color: NOTE_COLOR_STYLES[note.color].foregroundColor,
                      boxShadow: note.excluded
                        ? undefined
                        : getPaperShadow(note.id),
                      opacity: note.excluded ? 0.55 : undefined,
                      border: note.excluded
                        ? "1px dashed rgb(from var(--ib-color-state-excluded) r g b / 75%)"
                        : "1px solid var(--color-border)",
                      outline: placed.adopted
                        ? "4px solid var(--ib-color-state-decided)"
                        : undefined,
                      outlineOffset: placed.adopted ? 4 : undefined,
                    }}
                  >
                    {note.content}
                    {meta.length ? (
                      <span className="sr-only">（{meta.join("、")}）</span>
                    ) : null}
                  </button>
                  {placed.adopted ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-5 -right-5 grid size-10 place-items-center rounded-full border-[3px] border-state-decided bg-background text-state-decided-text shadow-md"
                    >
                      <Check className="size-6" strokeWidth={3} />
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {open ? (
        <NoteDetail
          id={detailId}
          label={t("fullText")}
          placed={open}
          meta={metaOf(open)}
          fit={fit}
          insetTop={insetTop}
        />
      ) : null}
    </div>
  );
}

function NoteDetail({
  id,
  label,
  placed,
  meta,
  fit,
  insetTop,
}: {
  id: string;
  label: string;
  placed: PlacedCompletedNote;
  meta: readonly string[];
  fit: BoardFit;
  /** 盤面の上に重なる札の高さ。全文をその下に収める。 */
  insetTop: number;
}) {
  const top = Math.max(8, insetTop);
  const narrow = fit.width > 0 && fit.width < NARROW;
  const noteLeft = fit.offsetX + placed.x * fit.scale;
  const noteRight = noteLeft + NOTE_WIDTH * fit.scale;
  const noteTop = fit.offsetY + placed.y * fit.scale;
  const noteBottom = noteTop + placed.height * fit.scale;
  let position: React.CSSProperties;
  if (narrow || fit.width === 0) {
    position = { left: 8, right: 8, bottom: 8, maxHeight: "60%" };
  } else {
    const right = noteRight + 12;
    const left =
      right + DETAIL_WIDTH + 8 <= fit.width
        ? right
        : Math.max(8, noteLeft - 12 - DETAIL_WIDTH);
    const lower = noteTop > fit.height / 2;
    position = lower
      ? {
          left,
          width: DETAIL_WIDTH,
          bottom: Math.max(8, fit.height - noteBottom),
          maxHeight: Math.min(noteBottom, fit.height) - top,
        }
      : {
          left,
          width: DETAIL_WIDTH,
          top: Math.max(top, noteTop),
          maxHeight: fit.height - Math.max(top, noteTop) - 8,
        };
  }
  return (
    <div
      id={id}
      role="dialog"
      aria-label={label}
      data-keep-detail
      className="absolute z-10 overflow-y-auto rounded-xl border bg-background p-4 shadow-tool"
      style={position}
    >
      <p className="text-base leading-7 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {placed.note.content}
      </p>
      {meta.length ? (
        <ul className="mt-3 flex flex-wrap gap-2 text-xs">
          {meta.map((item) => (
            <li
              key={item}
              className="rounded-full border px-2 py-1 text-muted-foreground [overflow-wrap:anywhere]"
            >
              {item}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

"use client";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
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
import { cn } from "@/lib/utils";
import {
  layoutCompletedBoard,
  type PlacedCompletedNote,
} from "./completed-board-layout";
import { type BoardFit, useBoardFit } from "./use-board-fit";

// 全文の欄の幅。狭い画面では盤面の下端いっぱいに出す。
const DETAIL_WIDTH = 320;
const NARROW = 560;
// 全文の欄を盤面の端に寄せても残す高さ。
const DETAIL_MIN_HEIGHT = 96;
// 2 軸の盤面をこれより小さくは縮めない倍率（16px の付箋で文字がおよそ 11px）。
// 収まらない分は、盤面の中で動かして見る。
const MIN_MAP_SCALE = 0.7;
// 端に留めた軸の名前を、盤面の縁から離す幅。
const PINNED_EDGE = 48;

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
  const scrollRef = useRef<HTMLDivElement>(null);
  const fit = useBoardFit(
    stageRef,
    layout.bounds,
    16,
    insetTop,
    layout.map ? MIN_MAP_SCALE : 0,
  );
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  // 縮めきれず、盤面の中で動かして見るか。
  const pinned =
    layout.map &&
    (fit.contentWidth > fit.width || fit.contentHeight > fit.height);
  // 真ん中に出したときの盤面の幅。幅が変わったら出し直す。
  // スマホでアドレスバーが出入りして高さだけ変わったときは、見ている所を保つ。
  const centered = useRef(0);
  // 動かして見る盤面は、はじめに軸の交わる所を真ん中に出す。
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (
      centered.current === fit.width ||
      !scroller ||
      !layout.axes ||
      !fit.width
    )
      return;
    if (fit.contentWidth <= fit.width && fit.contentHeight <= fit.height)
      return;
    centered.current = fit.width;
    scroller.scrollLeft =
      fit.offsetX + layout.axes.yLabel.x * fit.scale - fit.width / 2;
    scroller.scrollTop =
      fit.offsetY +
      layout.axes.xLabel.y * fit.scale -
      (fit.height + insetTop) / 2;
  }, [fit, layout.axes, insetTop]);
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
      {pinned && layout.axes && axes ? (
        // 動かして見る盤面では、どちらの軸かが分かるよう、軸の名前を盤面の端に留める。
        // 縮めずに描くので、留めた名前は付箋の文字に合わせて小さめ（text-sm）にする。
        // 読み上げで付箋より先に軸の名前が届くよう、付箋の並びより前に置く。
        <>
          <p
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-md bg-canvas/85 px-2 text-sm font-bold whitespace-nowrap text-muted-foreground"
            style={{
              left: clamp(
                fit.offsetX + layout.axes.yLabel.x * fit.scale - scroll.left,
                PINNED_EDGE,
                fit.width - PINNED_EDGE,
              ),
              top: insetTop + 4,
            }}
          >
            <AxisName label={t("axisY", { name: axes.y })}>↑ {axes.y}</AxisName>
          </p>
          <p
            className="pointer-events-none absolute right-2 z-10 max-w-48 -translate-y-1/2 rounded-md bg-canvas/85 px-2 text-sm font-bold text-muted-foreground"
            style={{
              top: clamp(
                fit.offsetY + layout.axes.xLabel.y * fit.scale - scroll.top,
                insetTop + PINNED_EDGE,
                fit.height - PINNED_EDGE / 2,
              ),
            }}
          >
            <AxisName label={t("axisX", { name: axes.x })}>{axes.x} →</AxisName>
          </p>
        </>
      ) : null}
      {layout.notes.length === 0 ? (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-base text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div
          ref={scrollRef}
          className={cn(
            "absolute inset-0",
            pinned ? "overflow-auto" : "overflow-hidden",
          )}
          onScroll={(event) =>
            setScroll({
              left: event.currentTarget.scrollLeft,
              top: event.currentTarget.scrollTop,
            })
          }
        >
          <div
            className="relative"
            style={{
              width: fit.contentWidth || undefined,
              height: fit.contentHeight || undefined,
            }}
          >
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
                  {pinned ? null : (
                    <>
                      <p
                        className="absolute -translate-x-1/2 text-lg font-bold whitespace-nowrap text-muted-foreground"
                        style={{
                          left: layout.axes.yLabel.x,
                          top: layout.axes.yLabel.y + 8,
                        }}
                      >
                        <AxisName label={t("axisY", { name: axes.y })}>
                          ↑ {axes.y}
                        </AxisName>
                      </p>
                      <p
                        className="absolute w-max max-w-48 -translate-y-1/2 text-lg font-bold text-muted-foreground"
                        style={{
                          left: layout.axes.xLabel.x,
                          top: layout.axes.xLabel.y,
                        }}
                      >
                        <AxisName label={t("axisX", { name: axes.x })}>
                          {axes.x} →
                        </AxisName>
                      </p>
                    </>
                  )}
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
          </div>
        </div>
      )}
      {open ? (
        <NoteDetail
          id={detailId}
          label={t("fullText")}
          placed={open}
          meta={metaOf(open)}
          fit={{
            ...fit,
            offsetX: fit.offsetX - scroll.left,
            offsetY: fit.offsetY - scroll.top,
          }}
          insetTop={insetTop}
        />
      ) : null}
    </div>
  );
}

function AxisName({
  label,
  children,
}: {
  /** 読み上げる軸の名前（「縦軸：価値（上ほど高い）」など）。 */
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <span aria-hidden="true">{children}</span>
      <span className="sr-only">{label}</span>
    </>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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
    // 盤面を動かして付箋が端の外へ出ても、全文の欄は盤面の中に収める。
    const left = clamp(
      right + DETAIL_WIDTH + 8 <= fit.width
        ? right
        : noteLeft - 12 - DETAIL_WIDTH,
      8,
      fit.width - DETAIL_WIDTH - 8,
    );
    const lower = noteTop > fit.height / 2;
    if (lower) {
      const bottom = clamp(
        fit.height - noteBottom,
        8,
        fit.height - top - DETAIL_MIN_HEIGHT,
      );
      position = {
        left,
        width: DETAIL_WIDTH,
        bottom,
        maxHeight: fit.height - bottom - top,
      };
    } else {
      const detailTop = clamp(noteTop, top, fit.height - 8 - DETAIL_MIN_HEIGHT);
      position = {
        left,
        width: DETAIL_WIDTH,
        top: detailTop,
        maxHeight: fit.height - detailTop - 8,
      };
    }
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

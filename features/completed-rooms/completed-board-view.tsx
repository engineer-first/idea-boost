"use client";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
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
// 盤面を縦に伸ばしても、全文の欄は画面に収まる高さまでにする。
const VIEWPORT_LIMIT = "70dvh";
// 全文の欄を盤面の端に寄せても残す高さ。
const DETAIL_MIN_HEIGHT = 96;
// 2 軸の盤面で、押さずに付箋の文字が読める倍率（16px の付箋で文字が 12px）。
// 1 画面に収めるとこれより小さくなるときは、盤面を縦に伸ばす。
const READABLE_MAP_SCALE = 0.75;
// 幅に合わせるとこれより小さくなる 2 軸の盤面（スマホ・付箋がとても多いとき）は、
// 読める倍率で描き、はみ出す分は盤面を横に動かして見る。
const PAN_BELOW_SCALE = 0.6;

/**
 * 見返す場面の盤面。付箋は読み上げられる文字の並びとして描き、押すとその場に全文を出す。
 * 幅は親に合わせ、1 画面の高さは CSS 変数 --completed-board-screen で親が決める。
 * 2 軸の盤面は、1 画面では付箋が読めない大きさになるとき、盤面ごと縦に伸ばす（盤面の中では動かさない）。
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
  // 2 軸の盤面は、横に並べる置き方と、付箋が多いときに幅を狭める置き方から、大きく描ける方を選ぶ。
  const layouts = useMemo(() => {
    const wide = layoutCompletedBoard(board);
    return wide.map
      ? [wide, layoutCompletedBoard(board, { compact: "narrow" })]
      : [wide];
  }, [board]);
  const bounds = useMemo(() => layouts.map((l) => l.bounds), [layouts]);
  const stageRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const fit = useBoardFit(stageRef, screenRef, bounds, {
    insetTop,
    readable: layouts[0].map ? READABLE_MAP_SCALE : 0,
    panBelow: layouts[0].map ? PAN_BELOW_SCALE : 0,
  });
  const layout = layouts[fit.choice] ?? layouts[0];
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
  // 全文を出している間の Escape は、全文だけを閉じる。全面に重ねて開いた面（Dialog）は
  // 文書で Escape を受けて閉じるので、それより先に window で受けて止める。
  useEffect(() => {
    if (!openId) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // 盤面を含まない別の層（メニュー・ポップオーバーなど）に入力の位置があるときは、その層へ渡す。
      const layer = document.activeElement?.closest(
        '[role="dialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]',
      );
      if (layer && stageRef.current && !layer.contains(stageRef.current))
        return;
      event.preventDefault();
      event.stopPropagation();
      noteRefs.current.get(openId)?.focus();
      setOpenId(null);
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () =>
      window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [openId]);
  // 横に動かして見る盤面は、開いたとき軸の交わる所（なければ真ん中）を出す。
  const panRef = useRef<HTMLDivElement>(null);
  const [panX, setPanX] = useState(0);
  const panning = fit.contentWidth > fit.width;
  const centerX = layout.axes
    ? fit.offsetX + layout.axes.yLabel.x * fit.scale
    : fit.contentWidth / 2;
  useLayoutEffect(() => {
    const pan = panRef.current;
    if (!pan || !panning) return;
    pan.scrollLeft = Math.max(0, centerX - fit.width / 2);
    setPanX(pan.scrollLeft);
  }, [panning, centerX, fit.width]);
  const metaOf = (placed: PlacedCompletedNote) => [
    ...(placed.adopted ? [t("adopted")] : []),
    ...(placed.note.excluded ? [t("excluded")] : []),
    ...placed.groups.map((name) => t("group", { name })),
  ];
  return (
    <div
      ref={stageRef}
      data-board-stage
      className="relative h-[var(--completed-board-screen,520px)] w-full"
      style={fit.grown ? { height: fit.height } : undefined}
      onPointerDown={(event) => {
        // 付箋と全文の外を押したら閉じる。
        if (!(event.target as HTMLElement).closest("[data-keep-detail]"))
          setOpenId(null);
      }}
    >
      <div
        ref={screenRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute inset-x-0 top-0 h-[var(--completed-board-screen,520px)]"
      />
      {layout.notes.length === 0 ? (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-base text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div
          ref={panRef}
          className={cn(
            "absolute inset-0 overflow-y-hidden",
            panning ? "overflow-x-auto" : "overflow-x-hidden",
          )}
          onScroll={(event) => setPanX(event.currentTarget.scrollLeft)}
        >
          <div
            data-board-pan
            className="relative h-full"
            style={{ width: panning ? fit.contentWidth : "100%" }}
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
                          // 除外した付箋は押すと全文が出る部品なので、文字ごと薄めない。
                          // 地の色だけを面の白へ寄せて淡くし、本文は全色共通の暗色のまま 4.5:1 以上を保つ。
                          backgroundColor: note.excluded
                            ? `color-mix(in oklab, ${NOTE_COLOR_STYLES[note.color].backgroundColor} 55%, var(--ib-color-surface))`
                            : NOTE_COLOR_STYLES[note.color].backgroundColor,
                          color: NOTE_COLOR_STYLES[note.color].foregroundColor,
                          boxShadow: note.excluded
                            ? undefined
                            : getPaperShadow(note.id),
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
          fit={fit}
          panX={panning ? panX : 0}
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
  panX,
  insetTop,
}: {
  id: string;
  label: string;
  placed: PlacedCompletedNote;
  meta: readonly string[];
  fit: BoardFit;
  /** 盤面を横に動かした量。 */
  panX: number;
  /** 盤面の上に重なる札の高さ。全文をその下に収める。 */
  insetTop: number;
}) {
  const top = Math.max(8, insetTop);
  const narrow = fit.width > 0 && fit.width < NARROW;
  const noteLeft = fit.offsetX - panX + placed.x * fit.scale;
  const noteRight = noteLeft + NOTE_WIDTH * fit.scale;
  const noteTop = fit.offsetY + placed.y * fit.scale;
  const noteBottom = noteTop + placed.height * fit.scale;
  let position: React.CSSProperties;
  if (fit.width === 0 || (narrow && !fit.grown)) {
    position = {
      left: 8,
      right: 8,
      bottom: 8,
      maxHeight: `min(60%, ${VIEWPORT_LIMIT})`,
    };
  } else if (narrow) {
    // 縦に伸ばした狭い盤面では、盤面の下端は画面の外にあるので、押した付箋の上か下に出す。
    const lower = noteTop > fit.height / 2;
    position = lower
      ? {
          left: 8,
          right: 8,
          bottom: clamp(
            fit.height - noteTop + 8,
            8,
            fit.height - top - DETAIL_MIN_HEIGHT,
          ),
          maxHeight: `min(${Math.max(DETAIL_MIN_HEIGHT, noteTop - 8 - top)}px, ${VIEWPORT_LIMIT})`,
        }
      : {
          left: 8,
          right: 8,
          top: clamp(noteBottom + 8, top, fit.height - 8 - DETAIL_MIN_HEIGHT),
          maxHeight: `min(${Math.max(DETAIL_MIN_HEIGHT, fit.height - noteBottom - 16)}px, ${VIEWPORT_LIMIT})`,
        };
  } else {
    const right = noteRight + 12;
    // 全文の欄は盤面の中に収める。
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
        maxHeight: `min(${fit.height - bottom - top}px, ${VIEWPORT_LIMIT})`,
      };
    } else {
      const detailTop = clamp(noteTop, top, fit.height - 8 - DETAIL_MIN_HEIGHT);
      position = {
        left,
        width: DETAIL_WIDTH,
        top: detailTop,
        maxHeight: `min(${fit.height - detailTop - 8}px, ${VIEWPORT_LIMIT})`,
      };
    }
  }
  // 縦に伸ばした盤面では、全文の下が画面の外や下に重ねた物（経緯の帯）の裏に入りうるので、見える所まで面を動かす。
  const ref = useRef<HTMLDivElement>(null);
  const noteId = placed.note.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 出す付箋が替わったときにも動かす
  useEffect(() => {
    if (fit.grown) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [fit.grown, noteId]);
  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-label={label}
      data-keep-detail
      className="absolute z-10 scroll-mt-2 scroll-mb-[calc(var(--completed-board-cover,0px)+8px)] overflow-y-auto rounded-xl border bg-background p-4 shadow-tool"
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

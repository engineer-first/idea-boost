"use client";

import { ListMinus, ListPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CandidateAction } from "../logic/use-candidate-action";

const CANDIDATE_ACTION_WIDTH_PX = 80;
const CANDIDATE_ACTION_HEIGHT_PX = 44;
const CANDIDATE_MENU_WIDTH_PX = 160;
const CANDIDATE_MENU_HEIGHT_PX = 50;
const VIEWPORT_EDGE_MARGIN_PX = 8;
const TABBABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

type CandidateActionPlacement = "top" | "bottom";

type FloatingPosition = {
  left: number;
  top: number;
  placement: CandidateActionPlacement;
};

type CandidateOverlayLayout = {
  action: FloatingPosition;
  anchor: {
    height: number;
    left: number;
    top: number;
    width: number;
  };
  menu: FloatingPosition;
};

const NOTE_LABEL_CONTENT_MAX_CHARS = 20;

// 読み上げの名前に添える本文。改行と連続する空白を1つにまとめ、長ければ先頭だけにする。
function summarizeNoteContentForLabel(content: string): string | null {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (normalized === "") return null;
  const chars = Array.from(normalized);
  if (chars.length <= NOTE_LABEL_CONTENT_MAX_CHARS) return normalized;
  return `${chars.slice(0, NOTE_LABEL_CONTENT_MAX_CHARS - 1).join("")}…`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function getFloatingPosition(
  anchor: DOMRect,
  viewport: { height: number; width: number },
  floating: { height: number; width: number },
): FloatingPosition {
  const canFitBelow =
    anchor.bottom + floating.height <=
    viewport.height - VIEWPORT_EDGE_MARGIN_PX;
  const placement: CandidateActionPlacement = canFitBelow ? "bottom" : "top";
  const preferredTop =
    placement === "bottom" ? anchor.bottom : anchor.top - floating.height;

  return {
    left: clamp(
      anchor.left,
      VIEWPORT_EDGE_MARGIN_PX,
      viewport.width - floating.width - VIEWPORT_EDGE_MARGIN_PX,
    ),
    top: clamp(
      preferredTop,
      VIEWPORT_EDGE_MARGIN_PX,
      viewport.height - floating.height - VIEWPORT_EDGE_MARGIN_PX,
    ),
    placement,
  };
}

/**
 * 候補の操作（除外・戻す）を付箋の外の最前面へ出す。付箋の位置は、操作が見えている間（tracking）
 * だけ測って追従する（画面の大きさ・スクロール・付箋の大きさ）。見えていない間は透明で押せないので
 * 位置を測らない。決定のステップへ切り替わったとき、付箋の数だけ測って全部をもう一度描き直さないため。
 * 位置の状態はこの層だけが持ち、測り直して描き直すのもこの層だけにする。
 */
function CandidateOverlayPortal({
  anchorRef,
  tracking,
  children,
}: {
  anchorRef: RefObject<HTMLDivElement | null>;
  tracking: boolean;
  children: (layout: CandidateOverlayLayout | null) => ReactNode;
}): ReactNode {
  const [layout, setLayout] = useState<CandidateOverlayLayout | null>(null);
  const update = useCallback(() => {
    const anchor = anchorRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const viewport = {
      height: window.innerHeight,
      width: window.innerWidth,
    };
    const nextLayout: CandidateOverlayLayout = {
      action: getFloatingPosition(anchor, viewport, {
        height: CANDIDATE_ACTION_HEIGHT_PX,
        width: CANDIDATE_ACTION_WIDTH_PX,
      }),
      anchor: {
        height: anchor.height,
        left: anchor.left,
        top: anchor.top,
        width: anchor.width,
      },
      menu: getFloatingPosition(anchor, viewport, {
        height: CANDIDATE_MENU_HEIGHT_PX,
        width: CANDIDATE_MENU_WIDTH_PX,
      }),
    };
    setLayout((current) =>
      isSameCandidateOverlayLayout(current, nextLayout) ? current : nextLayout,
    );
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!tracking) return;
    update();
    const anchor = anchorRef.current;
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (anchor) observer?.observe(anchor);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer?.disconnect();
    };
  }, [anchorRef, tracking, update]);

  useLayoutEffect(() => {
    if (tracking) update();
  });

  if (typeof document === "undefined") return null;
  return createPortal(children(layout), document.body);
}

function isSameCandidateOverlayLayout(
  left: CandidateOverlayLayout | null,
  right: CandidateOverlayLayout,
): boolean {
  return (
    left?.action.left === right.action.left &&
    left.action.top === right.action.top &&
    left.action.placement === right.action.placement &&
    left.menu.left === right.menu.left &&
    left.menu.top === right.menu.top &&
    left.menu.placement === right.menu.placement &&
    left.anchor.left === right.anchor.left &&
    left.anchor.top === right.anchor.top &&
    left.anchor.width === right.anchor.width &&
    left.anchor.height === right.anchor.height
  );
}

function getNextTabbableElement(current: HTMLElement): HTMLElement | null {
  const candidates = Array.from(
    current.ownerDocument.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR),
  ).filter(
    (candidate) =>
      !candidate.hasAttribute("data-candidate-action") &&
      candidate.getAttribute("tabindex") !== "-1" &&
      candidate.getAttribute("aria-hidden") !== "true" &&
      candidate.closest("[hidden], [inert]") === null,
  );
  const currentIndex = candidates.indexOf(current);
  return currentIndex < 0 ? null : (candidates[currentIndex + 1] ?? null);
}

/** 候補の操作（除外・戻す）のボタンと、右クリック・Shift+F10 で開くメニュー。付箋の四隅にも印を出す。 */
export function CandidateActionOverlay({
  action,
  noteId,
  content,
  excluded,
  noteRef,
  surfaceRef,
}: {
  action: CandidateAction;
  noteId: string;
  content: string;
  excluded: boolean | undefined;
  noteRef: RefObject<HTMLDivElement | null>;
  surfaceRef: RefObject<HTMLButtonElement | null>;
}): ReactNode {
  const t = useTranslations("app.boardStickyNote");
  if (!action.available) return null;
  return (
    <CandidateOverlayPortal
      anchorRef={noteRef}
      tracking={action.visible || action.menuOpen}
    >
      {(candidateOverlayLayout) => (
        <>
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed z-[39] transition-opacity ${
              action.visible ? "opacity-100" : "opacity-0"
            }`}
            style={{
              height: candidateOverlayLayout?.anchor.height,
              left: candidateOverlayLayout?.anchor.left,
              top: candidateOverlayLayout?.anchor.top,
              width: candidateOverlayLayout?.anchor.width,
            }}
          >
            <span
              data-testid="candidate-target-corner"
              className="absolute left-0 top-0 size-3 border-state-select border-l-2 border-t-2"
            />
            <span
              data-testid="candidate-target-corner"
              className="absolute right-0 top-0 size-3 border-state-select border-r-2 border-t-2"
            />
            <span
              data-testid="candidate-target-corner"
              className="absolute bottom-0 left-0 size-3 border-state-select border-b-2 border-l-2"
            />
            <span
              data-testid="candidate-target-corner"
              className="absolute bottom-0 right-0 size-3 border-state-select border-b-2 border-r-2"
            />
          </div>
          <Button
            ref={action.buttonRef}
            type="button"
            variant="outline"
            size="lg"
            // ボタンは付箋の数だけ支援技術に並ぶため、名前に本文の先頭を添えて区別する。
            // メニューは開いた付箋の1つだけなので、見える文言のままにする。
            aria-label={t(excluded ? "restoreActionFor" : "excludeActionFor", {
              content: summarizeNoteContentForLabel(content) ?? t("noContent"),
            })}
            data-candidate-action="true"
            data-candidate-action-note-id={noteId}
            data-placement={candidateOverlayLayout?.action.placement}
            // 処理中は disabled にしない。disabled にするとキーボードのフォーカスが外れる。
            // 二重押下は action.press が止める。
            disabled={action.disabled}
            aria-disabled={action.pending || undefined}
            aria-busy={action.pending}
            tabIndex={action.visible ? 0 : -1}
            {...action.button}
            onKeyDown={(event) => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                action.dismiss();
                return;
              }
              if (event.key !== "Tab") return;
              if (event.shiftKey) {
                event.preventDefault();
                surfaceRef.current?.focus({ preventScroll: true });
                return;
              }
              const surface = surfaceRef.current;
              if (!surface) return;
              const nextFocus = getNextTabbableElement(surface);
              if (!nextFocus) return;
              event.preventDefault();
              nextFocus.focus();
            }}
            onClick={(event) => {
              event.stopPropagation();
              action.press(event);
            }}
            // ほかの道具（メニュー・HUD）と同じ白い浮遊ボタンにし、
            // 除外の意味は文字とアイコンの危険色だけで伝える（DESIGN.md「ボタン」）。
            // 送信中も文言・透明度をチラつかせず、当たり判定を保ったまま二重押下だけ防ぐ。
            className={cn(
              "fixed z-40 gap-1 px-1 text-xs font-bold shadow-tool transition-opacity",
              excluded
                ? "text-foreground"
                : "text-danger-text hover:bg-danger-soft hover:text-danger-text",
              action.visible
                ? "pointer-events-auto opacity-100 disabled:pointer-events-auto"
                : "pointer-events-none opacity-0",
            )}
            style={{
              height: CANDIDATE_ACTION_HEIGHT_PX,
              left: candidateOverlayLayout?.action.left,
              top: candidateOverlayLayout?.action.top,
              width: CANDIDATE_ACTION_WIDTH_PX,
            }}
          >
            {excluded ? (
              <ListPlus aria-hidden="true" className="size-4" />
            ) : (
              <ListMinus aria-hidden="true" className="size-4" />
            )}
            {t(excluded ? "restore" : "exclude")}
          </Button>
          {action.menuOpen ? (
            <div
              role="menu"
              data-candidate-menu="true"
              aria-label={t("candidateActions")}
              className="fixed z-[41] min-w-36 rounded-lg border border-border bg-popover p-1 shadow-tool"
              style={{
                left: candidateOverlayLayout?.menu.left,
                top: candidateOverlayLayout?.menu.top,
                width: CANDIDATE_MENU_WIDTH_PX,
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                event.stopPropagation();
                action.closeMenu();
              }}
            >
              <button
                ref={action.menuItemRef}
                type="button"
                role="menuitem"
                onClick={(event) => {
                  event.stopPropagation();
                  action.press(event);
                }}
                className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-base font-semibold text-foreground outline-none hover:bg-muted focus:bg-muted"
              >
                {excluded ? (
                  <ListPlus aria-hidden="true" className="size-4" />
                ) : (
                  <ListMinus aria-hidden="true" className="size-4" />
                )}
                {t(excluded ? "restoreAction" : "excludeAction")}
              </button>
            </div>
          ) : null}
        </>
      )}
    </CandidateOverlayPortal>
  );
}

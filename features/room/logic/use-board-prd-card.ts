import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ClientMessage } from "@/contracts/room-protocol";
import { unionBounds } from "./board-minimap";
import type { CanvasBounds } from "./canvas-camera";
import { prdCardSpot } from "./outcome-rim";
import {
  type PrdCardRect,
  prdCardRect,
  prdCardRevealRect,
  type SizedPrdCard,
} from "./prd-card-size";
import { usePendingValues } from "./use-pending-values";
import type { RoomBoardInteractions } from "./use-room-board-interactions";

/** 企画書の開き方。盤面の上の札・盤面の横・全画面。どれも同じ 1 つの文書を開く。 */
export type PrdView = "board" | "side" | "full";

/** 引きずって離した札を、届くまで離した所に見せておくための鍵（札は部屋に 1 枚だけ）。 */
const PRD_CARD_KEY = "prd";
const samePrdCard = (a: SizedPrdCard, b: SizedPrdCard) =>
  a.x === b.x && a.y === b.y && a.width === b.width;
// 横の企画書の欄が右から入り終えるまで（prd-side-panel の 240ms）待つ時間。
const PRD_SIDE_SETTLE_MS = 260;

/** 盤面に置いた企画書の札の、いま見せる位置と大きさ。 */
export function usePrdCardPlace(saved: SizedPrdCard | null) {
  // 引きずって離したら、届くまで動かした位置・変えた幅で描く（離した直後に元へ戻って見えない）。
  const cards = useMemo(
    () => new Map<string, SizedPrdCard>(saved ? [[PRD_CARD_KEY, saved]] : []),
    [saved],
  );
  const held = usePendingValues(cards, samePrdCard);
  const card = saved ? (held.shownOf(PRD_CARD_KEY, saved) ?? saved) : null;
  // 札の高さは中身が決め、札が測って知らせる（決まった幅で組んだ大きさ）。
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  const bounds = useMemo(
    () => (card ? prdCardRect(card, contentHeight) : null),
    [card, contentHeight],
  );
  return {
    card,
    bounds,
    setContentHeight,
    hold: (moved: SizedPrdCard) => held.hold([[PRD_CARD_KEY, moved]]),
  };
}

/** 企画書の札を盤面に置く・札へ寄る・横や全画面で開く。 */
export function useBoardPrdCard({
  bounds,
  area,
  outcomeRim,
  pathTagRects,
  isPhoneBoard,
  sideAvailable,
  boardScrollerRef,
  onFitBounds,
  revealWorldCenter,
  stitchPromptOpen,
  setStitchPromptOpen,
  getPlacementArea,
  getObstacles,
  send,
}: {
  /** 置いてある札。まだ置いていなければ null。 */
  bounds: PrdCardRect | null;
  /** 地図の「企画書」の区画。 */
  area: CanvasBounds | undefined;
  outcomeRim: CanvasBounds | null;
  pathTagRects: readonly CanvasBounds[];
  isPhoneBoard: boolean;
  /** 盤面の横に欄を並べられる幅か。 */
  sideAvailable: boolean;
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  onFitBounds: RoomBoardInteractions["onFitBounds"];
  revealWorldCenter: RoomBoardInteractions["revealWorldCenter"];
  /** 画面の指示の欄。右の欄は 1 つなので、企画書の横の欄と同時に開かない。 */
  stitchPromptOpen: boolean;
  setStitchPromptOpen: (open: boolean) => void;
  /** いま見えていて、物を置ける所。 */
  getPlacementArea: () => CanvasBounds | null;
  getObstacles: () => readonly CanvasBounds[];
  send: (message: ClientMessage) => unknown;
}) {
  const [view, setView] = useState<PrdView>("board");
  const [sideHost, setSideHost] = useState<HTMLDivElement | null>(null);
  // 画面の指示の欄を開いたら、横の PRD は盤面の札へ戻す。
  useEffect(() => {
    if (stitchPromptOpen)
      setView((current) => (current === "side" ? "board" : current));
  }, [stitchPromptOpen]);
  const revealPending = useRef(false);
  // 札へ寄るときは札の頭へ寄る。縦に長い札を丸ごと入れると、文字が読めない倍率まで引いてしまう。
  // スマホ縦は札を全画面で開いて読むので、盤面では丸ごと入れる。
  const head = useMemo(
    () => (bounds ? prdCardRevealRect(bounds, !isPhoneBoard) : null),
    [bounds, isPhoneBoard],
  );
  const reveal = useCallback(
    (rect: PrdCardRect) =>
      revealWorldCenter?.({
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
      }),
    [revealWorldCenter],
  );
  const fitOrReveal = useCallback(
    (rect: PrdCardRect) => {
      if (onFitBounds) onFitBounds(rect, { smooth: true });
      else reveal(rect);
    },
    [onFitBounds, reveal],
  );
  // 横に開いたら、欄の左に成果と道の札が収まるように寄せる（決めた事を見ながら書く）。
  const [fitAfterSide, setFitAfterSide] = useState<CanvasBounds | null>(null);
  useEffect(() => {
    if (!fitAfterSide || view !== "side" || !sideHost) return;
    // 地図と書く欄が欄の左へ寄り終えてから、残った所に合わせる。
    const timer = window.setTimeout(() => {
      const viewport = boardScrollerRef.current?.getBoundingClientRect();
      const map = boardScrollerRef.current
        ?.closest('[data-testid="room-board-view-root"]')
        ?.querySelector('[data-testid="board-map-hud"]')
        ?.getBoundingClientRect();
      onFitBounds?.(fitAfterSide, {
        smooth: true,
        clearOf:
          viewport && map
            ? {
                x: map.x - viewport.x,
                y: map.y - viewport.y,
                width: map.width,
                height: map.height,
              }
            : undefined,
      });
      setFitAfterSide(null);
    }, PRD_SIDE_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [fitAfterSide, view, sideHost, onFitBounds, boardScrollerRef]);
  const changeView = useCallback(
    (next: PrdView) => {
      // 右の欄は 1 つなので、横に並べるときは画面の指示の欄を閉じる。
      if (next === "side") {
        setStitchPromptOpen(false);
        setFitAfterSide(
          sideAvailable && outcomeRim
            ? unionBounds([outcomeRim, ...pathTagRects])
            : null,
        );
      }
      // 盤面で開くときは、札の頭が読める倍率（100% まで）で札の所へ寄る。盤面全体を小さく見ていても読める。
      // スマホは全画面を閉じるだけなので、押す前に見ていた所を動かさない（地図も無く、戻る道が無い）。
      if (next === "board" && head && !isPhoneBoard) fitOrReveal(head);
      setView(next);
    },
    [
      setStitchPromptOpen,
      head,
      isPhoneBoard,
      fitOrReveal,
      sideAvailable,
      outcomeRim,
      pathTagRects,
    ],
  );
  // 置いた札（または、ほかの人が先に置いていた札）が届いたら、札の頭が丸ごと見える所へ寄る。
  // 区画へ寄る途中の倍率のまま中央へ動かすと、札が画面の端で切れる。
  useEffect(() => {
    if (!head || !revealPending.current) return;
    revealPending.current = false;
    fitOrReveal(head);
  }, [head, fitOrReveal]);
  // 札は成果の台紙にも重ねない（台紙の「成果」のつまみの操作が隠れて押せなくなる）。
  const place = (areas: readonly CanvasBounds[]) => {
    const spot = prdCardSpot(areas, [
      ...getObstacles(),
      ...(outcomeRim ? [outcomeRim] : []),
    ]);
    if (!spot) return;
    revealPending.current = !isPhoneBoard;
    send({
      type: "prd-card:place",
      x: Math.round(spot.x),
      y: Math.round(spot.y),
    });
  };
  const press = () => {
    // スマホ縦は盤面の札が小さいので、そのまま全画面で開く。盤面は動かさず、閉じたら押す前の見え方に戻る。
    if (isPhoneBoard) setView("full");
    if (head) {
      if (!isPhoneBoard) reveal(head);
      return;
    }
    const visible = getPlacementArea();
    if (!visible) return;
    // 見えている所に空きがあればそこ、無ければ道の札から置くときと同じ企画書の区画に置く。
    place(area ? [visible, area] : [visible]);
  };
  return {
    view,
    changeView,
    /** 横の欄を閉じる。見ている所は動かさない。 */
    closeSide: () => setView("board"),
    sideHost,
    setSideHost,
    /** 札の道具を押した。置いてあれば寄り、無ければ見えている所に置く。 */
    press,
    /** 道の札から来た。まだ無ければ、移る先の区画に置く。 */
    start: () => {
      if (head || !area) {
        press();
        return;
      }
      // スマホ縦は盤面の札が小さいので、道具から置くときと同じく全画面で開く。
      if (isPhoneBoard) setView("full");
      // 移る先の空いた PRD の区画に、付箋・画面と重ならないように置く（見えている所が動き終わるのを待たない）。
      place([area]);
    },
  };
}

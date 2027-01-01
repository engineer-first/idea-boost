"use client";

import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  GraphCardPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import {
  GRAPH_ROOT_ID,
  type GraphAnchor,
  type GraphContextItem,
  type GraphPlaceKind,
} from "@/contracts/outcome-graph";
import { useAiConnect } from "@/features/ai-connect";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { pickBand } from "@/lib/analytics/count-band";
import {
  askContext,
  askParents,
  IDEA_ANCHOR,
  isIdeaAsk,
  placeAskCard,
} from "../logic/board-ask";
import { claudeStartUrl } from "../logic/claude-start-url";
import {
  graphBoardLayout,
  graphBoardPosition,
  graphPositionMap,
  placeGraphChildOnBoard,
} from "../logic/continuation-graph-layout";
import { graphComposerMode } from "../logic/graph-composer-mode";
import {
  canContinueFrom,
  GRAPH_CARD_HEIGHT,
  GRAPH_CARD_WIDTH,
  GRAPH_STEP_Y,
  TOUCH_CARD_HEIGHT,
} from "../logic/outcome-graph-layout";
import { besideTagsX } from "../logic/outcome-rim";
import type { CardRequestsControls } from "../logic/use-card-requests";
import { useGraphSelection } from "../logic/use-graph-selection";
import { useOutcomeGraph } from "../logic/use-outcome-graph";
import { useTouchCounts } from "../logic/use-touch-counts";
import type { useTouchScreens } from "../logic/use-touch-screens";
import { type AskChip, AskChips } from "../molecules/ask-chips";
import { BoardAskBubble } from "../molecules/board-ask-bubble";
import { GraphAnswerDialog } from "../molecules/graph-answer-dialog";
import { ContinuationGraphLayer } from "../organisms/continuation-graph-layer";
import { useTouchExtras } from "./use-touch-extras";

type Rect = { x: number; y: number; width: number; height: number };

type GraphObstacle = Rect & { id: string };
const NO_OBSTACLES: GraphObstacle[] = [];

/** 直している画面案は見込みより背が高いので、物を置くときは盤面のカードの今の背も測る。 */
export const measureGraphCards = (cards: readonly GraphObstacle[]) =>
  cards.map((box) => ({
    ...box,
    height: Math.max(
      box.height,
      document.querySelector<HTMLElement>(
        `[data-board-pick="${CSS.escape(`graph:${box.id}`)}"]`,
      )?.offsetHeight ?? 0,
    ),
  }));
const NO_AREAS = { mockup: NO_OBSTACLES, ai: NO_OBSTACLES };
const NO_CARDS: never[] = [];

export type ContinuationGraphOptions = {
  /** 元の成果のルーム。カードの中身はこのルームのグラフの API で読み書きする。出さないときは null。 */
  originRoomId: string | null;
  continuation: RoomContinuation | null;
  /** 続きのルームで動かしたカードの位置。 */
  positions: readonly GraphCardPosition[];
  /** Google でログインしているか。自分の Claude で実行できるのはログインした人だけ。 */
  signedIn: boolean;
  disabled?: boolean;
  getZoom: () => number;
  /** 盤面での位置を続きのルームへ送る。元の成果の位置は変えない。 */
  onMove: (cardId: string, x: number, y: number) => void;
  /** 一緒に選んでいる、カードのほかの物（付箋・貼った画面・PRD とまとめマップ・次に試すことの札）。 */
  others?: BoardAskOthers;
  /** カードを押して選んだ。add でなければ、ほかの物の選びを外す。 */
  onGraphPick?: (add: boolean) => void;
  /** 場所を変えない物（次の道の札）。頼んだカードはこの右へよける。 */
  reserved?: readonly Rect[];
  /** 触れる画面案（ADR 0074）。画面案のあるカードは、文章の代わりに触れる画面で出す。 */
  touch?: Pick<ReturnType<typeof useTouchScreens>, "cardIds" | "controlsOf">;
  /** 本人がつないだ自分の AI への、カードの依頼（ADR 0075）。 */
  ai?: { listening: boolean; requests: CardRequestsControls };
  /** カードへの線だけを描く、札より下の層の置き場。 */
  edgeHost?: HTMLElement | null;
};

/** 続きのキャンバスで、カードと一緒に選んで AI に渡す物。 */
export type BoardAskOthers = {
  chips: readonly AskChip[];
  /** 選んだ物の枠（板の座標）。頼む欄と、頼んだカードの置き場所を決める。 */
  boxes: readonly Rect[];
  /** 頼むときに添える中身。 */
  context: () => GraphContextItem[];
  /** 頼んだカードへの線を出す、選んだ物の鍵。 */
  anchors: readonly GraphAnchor[];
  /** 鍵の物の今の枠（板の座標）。消えた物は null。頼んだカードへの線をここから出す。 */
  anchorBox: (key: GraphAnchor) => Rect | null;
  /** 頼んだカードを置くときに避ける物。 */
  obstacles: readonly Rect[];
  /** 札の × で外す。 */
  remove: (key: string) => void;
  /** まとめて選ぶのをやめる。 */
  clear: () => void;
  /** 変わると頼む欄の入力欄へ移る（キーボードで選んだとき）。 */
  focusKey: number;
};

export type ContinuationGraph = {
  /** 板の座標に置く層。 */
  layer: ReactNode;
  /**
   * 選んだ物のそばに出す、先に頼む欄。選んでいなければ null。
   * カードの枠には pick（data-board-pick）を付け、盤面が描いた高さで測り直す（回答で背が伸びるため）。
   */
  actions: {
    boxes: (Rect & { pick?: string })[];
    /** この欄から置いたカードの枠。欄の下に隠さない。 */
    placed: (Rect & { pick: string })[];
    node: ReactNode;
  } | null;
  /** 画面や PRD の札を置くときに避ける、カードの枠。 */
  obstacles: GraphObstacle[];
  /** 右下の地図の区画。成果に足した画面のカードと、それ以外（AI と PRD）のカードの枠。 */
  areas: { mockup: Rect[]; ai: Rect[] };
  /** 選んでいるカード。範囲選択・札の × から差し替える。 */
  selection: { selected: readonly string[]; replace: (ids: string[]) => void };
  /** 決めた内容（根）の先に頼む欄を、板のこの点に出す（地図の空いた AI の区画から）。置いたカードもここに置く。 */
  askFromRoot: (point: { x: number; y: number }) => void;
  /** カードに答えが入ったと届いた。間隔を待たずに読み直す。 */
  reload: () => void;
};

/**
 * 続きのキャンバスに、元の成果の AI と PRD のカードを出す（ADR 0059）。
 * 中身は元の成果の API で読み書きし（見られる人の確かめはそちら）、盤面の位置だけを続きのルームが持つ。
 */
export function useContinuationGraph({
  originRoomId,
  continuation,
  positions,
  signedIn,
  disabled = false,
  getZoom,
  onMove,
  others,
  onGraphPick,
  reserved = NO_OBSTACLES,
  touch,
  ai,
  edgeHost,
}: ContinuationGraphOptions): ContinuationGraph {
  const t = useTranslations("app.outcomeGraph");
  // ログインすると同じ本人のまま Google がつながり、この盤面へ戻る（ADR 0023）。
  const aiConnect = useAiConnect();
  const openSignIn =
    !signedIn && aiConnect ? () => aiConnect.open("free-board") : undefined;
  const state = useOutcomeGraph(originRoomId);
  const graph = state.graph;
  const cards = graph?.cards ?? NO_CARDS;
  const { selected, setSelected, onSelect, byId, numberOf, path, only } =
    useGraphSelection(cards, []);
  const [reading, setReading] = useState(false);
  // キーボードでカードを選んだら、頼む欄の入力欄へ移る。
  const [focusKey, setFocusKey] = useState(0);
  // ほかの物と一緒に頼んだときは選んだままにし、置いたカードを実行する入口を出す。
  const [placedId, setPlacedId] = useState<string | null>(null);
  // 欄を閉じるまでに置いたカード。いちばん新しい 1 枚が見える所まで、盤面を寄せる。
  const [placedHere, setPlacedHere] = useState<readonly string[]>([]);
  // 決めた内容の先に頼むときの、欄を出す点（地図の空いた AI の区画から）。何かを選んだらやめる。
  const [rootAsk, setRootAsk] = useState<{ x: number; y: number } | null>(null);
  const othersCount = others?.chips.length ?? 0;
  const runUrl = (cardId: string) =>
    claudeStartUrl(t("runPrompt", { roomId: originRoomId ?? "", cardId }));
  const listening = signedIn && ai?.listening === true;
  const askAi = (cardId: string) =>
    listening && ai.requests.ask({ kind: "card", cardId });
  const count = useTouchCounts(cards, touch?.cardIds);
  const touchExtras = useTouchExtras({
    originRoomId,
    signedIn,
    onConnect: openSignIn,
    touch,
    ai,
    count,
  });
  const graphMode = graphComposerMode({
    selected,
    byId,
    signedIn,
    runUrl,
    onSignIn: openSignIn ? async () => openSignIn() : undefined,
    ...(listening ? { listening: { ask: askAi } } : {}),
    requestOf: (cardId) => {
      const request = ai?.requests.pendingCard(cardId);
      if (!request) return null;
      return request.status === "waiting"
        ? { onCancel: () => ai?.requests.cancel(request.id) }
        : {};
    },
  });
  // ほかの物も選んでいるときは、選んだカードがどれも続けられれば書く欄を出す。
  const mode: typeof graphMode =
    othersCount === 0 ||
    graphMode.kind === "compose" ||
    selected.length === 0 ||
    selected.every((id) => canContinueFrom(id, byId))
      ? othersCount === 0
        ? graphMode
        : { kind: "compose" }
      : { kind: "blocked" };
  const layout = useMemo(() => graphBoardLayout(continuation), [continuation]);
  const positionMap = useMemo(() => graphPositionMap(positions), [positions]);
  const placed = useMemo(
    () =>
      layout
        ? new Map(
            cards.map((card) => [
              card.id,
              graphBoardPosition(card, positionMap, layout),
            ]),
          )
        : new Map<string, { x: number; y: number }>(),
    [cards, positionMap, layout],
  );
  // 選んだカードがほかの人の操作で無くなったら、選ぶのをやめる。
  const shown = selected.filter((id) => byId.has(id));
  if (shown.length !== selected.length) setSelected(shown);

  // 盤面のほかの所を押すか Escape で、選ぶのをやめる。Shift・⌘ を押したままなら、ほかの物と一緒に選ぶので外さない。
  const selecting = selected.length > 0;
  if (rootAsk && (selecting || othersCount > 0)) setRootAsk(null);
  const askingRoot = rootAsk !== null && !selecting && othersCount === 0;
  const asking = selecting || othersCount > 0 || askingRoot;
  const clearOthers = others?.clear;
  if (!asking && placedId !== null) setPlacedId(null);
  if (!asking && placedHere.length > 0) setPlacedHere([]);
  useEffect(() => {
    if (!asking) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-graph-keep]"))
        return;
      if (event.shiftKey || event.metaKey || event.ctrlKey) return;
      setSelected([]);
      setRootAsk(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      // 画面案の文を書き終える Escape では、選びを外さない。
      if (event.key !== "Escape" || event.defaultPrevented || reading) return;
      // 日本語の変換を取り消す Escape では閉じない（Safari は変換の後に 229 で届く）。
      if (event.isComposing || event.keyCode === 229) return;
      setSelected([]);
      setRootAsk(null);
      clearOthers?.();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [asking, reading, setSelected, clearOthers]);

  // 合流は盤面で Shift・⌘ を押しながら選ぶ（キーボードでは Shift + Enter）。
  function pick(id: string, add: boolean, keyboard: boolean) {
    const additive = add;
    // キーボードで、選んでいるカードをもう一度押したときは、選びを変えずに頼む欄へ移る。
    const again = keyboard && !additive && selected.includes(id);
    if (!again) {
      onSelect(id, additive);
      onGraphPick?.(additive);
    }
    setPlacedId(null);
    if (keyboard && !additive) setFocusKey((key) => key + 1);
  }

  const touchIds = touch?.cardIds;
  // アイデアから頼んだカードは、画面になって背が伸びる分も、答えを待つ間から空けておく。
  const heightOf = useCallback(
    (id: string) => {
      const card = byId.get(id);
      return touchIds?.has(id) ||
        (card && isIdeaAsk(card) && card.answer === null)
        ? TOUCH_CARD_HEIGHT
        : GRAPH_CARD_HEIGHT;
    },
    [touchIds, byId],
  );
  const obstacles = useMemo(
    () =>
      [...placed].map(([id, point]) => ({
        ...point,
        id,
        width: GRAPH_CARD_WIDTH,
        height: heightOf(id),
      })),
    [placed, heightOf],
  );
  const areas = useMemo(() => {
    const rectOf = (id: string) => {
      const point = placed.get(id);
      return point
        ? [{ ...point, width: GRAPH_CARD_WIDTH, height: heightOf(id) }]
        : [];
    };
    return {
      mockup: cards.flatMap((card) =>
        card.kind === "mockup" ? rectOf(card.id) : [],
      ),
      ai: cards.flatMap((card) =>
        card.kind === "mockup" ? [] : rectOf(card.id),
      ),
    };
  }, [cards, placed, heightOf]);

  const boxesOf = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const point = placed.get(id);
      return point
        ? [
            {
              ...point,
              width: GRAPH_CARD_WIDTH,
              height: heightOf(id),
              pick: `graph:${id}`,
            },
          ]
        : [];
    });
  const graphBoxes = boxesOf(selected);

  function besideReserved(
    spot: { x: number; y: number },
    taken: readonly Rect[],
    height = GRAPH_CARD_HEIGHT,
  ) {
    const size = { width: GRAPH_CARD_WIDTH, height };
    const x = besideTagsX(spot, size, reserved);
    if (x === spot.x) return spot;
    // 札の列の右へ移したら、高さは頼んだ物のいちばん上から選び直す。
    const top = Math.min(
      ...[...graphBoxes, ...(others?.boxes ?? [])].map((box) => box.y),
    );
    let y = Math.round(top);
    while (
      taken.some(
        (box) =>
          box.x < x + size.width &&
          x < box.x + box.width &&
          box.y < y + size.height &&
          y < box.y + box.height,
      )
    )
      y += GRAPH_STEP_Y;
    return { x, y };
  }

  async function onPlace(kind: GraphPlaceKind, instruction: string) {
    // 押したことと、どこから頼んだか・選んだ数の帯だけを数える。渡した文と選んだ物の中身は送らない。
    void captureAnalyticsEvent(
      "board_ask_placed",
      askingRoot && rootAsk
        ? { from: "root", kind }
        : {
            from: othersCount === 0 ? "card" : "picks",
            count: pickBand(selected.length + othersCount),
            kind,
          },
    );
    if (askingRoot && rootAsk) {
      const id = await state.place(kind, [GRAPH_ROOT_ID], instruction);
      if (!id) return false;
      if (kind === "prompt") askAi(id);
      onMove(id, rootAsk.x, rootAsk.y);
      setPlacedHere((current) => [...current, id]);
      setSelected([id]);
      return true;
    }
    if (!others || othersCount === 0) {
      const parents = [...selected];
      const id = await state.place(kind, parents, instruction);
      if (!id) return false;
      if (kind === "prompt") askAi(id);
      if (layout) {
        // 盤面では、頼んだカードの右に置く。元の成果の並びは /graph の置き方のまま変えない。
        const taken = measureGraphCards(obstacles);
        const spot = placeGraphChildOnBoard(
          parents.flatMap((parent) => {
            const point = placed.get(parent);
            return point ? [point] : [];
          }),
          taken,
          layout,
        );
        const clear = besideReserved(spot, taken);
        onMove(id, clear.x, clear.y);
      }
      setPlacedHere((current) => [...current, id]);
      setSelected([id]);
      return true;
    }
    // ほかの物も選んでいるときは、カードを親にし（入りきらない分と、ほかの物は添える）、選んだ物の右に置く。
    const { parents, extra } = askParents(selected);
    const context = askContext([
      ...extra.flatMap((cardId) => {
        const card = byId.get(cardId);
        return card
          ? [
              {
                kind: "card" as const,
                text: [
                  card.instruction,
                  card.answer?.edited ?? card.answer?.body ?? "",
                ]
                  .filter((line) => line !== "")
                  .join("\n"),
              },
            ]
          : [];
      }),
      ...others.context(),
    ]);
    const id = await state.place(kind, parents, instruction, context, [
      ...others.anchors,
    ]);
    if (!id) return false;
    const fromIdea = kind === "prompt" && others.anchors.includes(IDEA_ANCHOR);
    const asked = kind === "prompt" && askAi(id);
    if (fromIdea)
      void captureAnalyticsEvent("touch_screen_asked", {
        via: asked ? "listening" : signedIn ? "link" : "sign-in",
      });
    const taken = [...measureGraphCards(obstacles), ...others.obstacles];
    const height = fromIdea ? TOUCH_CARD_HEIGHT : GRAPH_CARD_HEIGHT;
    const spot = placeAskCard([...graphBoxes, ...others.boxes], taken, height);
    const clear = besideReserved(spot, taken, height);
    onMove(id, clear.x, clear.y);
    setPlacedId(kind === "prompt" && !asked ? id : null);
    setPlacedHere((current) => [...current, id]);
    return true;
  }

  // 入力欄へ移る合図は、増えたその描画でだけ渡す（欄が付け直されるたびに移らないように）。
  const focusTotal = focusKey + (others?.focusKey ?? 0);
  const focusedRef = useRef(0);
  const focusRequest = focusTotal > focusedRef.current ? focusTotal : 0;
  useEffect(() => {
    focusedRef.current = focusTotal;
  }, [focusTotal]);
  const selection = { selected, replace: setSelected };
  const askFromRoot = (point: { x: number; y: number }) => {
    setSelected([]);
    clearOthers?.();
    setPlacedId(null);
    setRootAsk(point);
    setFocusKey((key) => key + 1);
  };
  // 付箋や PRD を選べる盤面では、AI のカードがまだ無くても頼む欄を出す（根から頼む）。
  if (!originRoomId || !graph || !layout || (cards.length === 0 && !others))
    return {
      layer: null,
      actions: null,
      obstacles: NO_OBSTACLES,
      areas: NO_AREAS,
      selection,
      askFromRoot,
      reload: state.reload,
    };

  const labelOf = (id: string) => t("number", { n: numberOf.get(id) ?? 0 });
  const readable = only?.answer
    ? { card: only, number: numberOf.get(only.id) ?? 0 }
    : null;
  return {
    layer:
      cards.length === 0 ? null : (
        <>
          <ContinuationGraphLayer
            graph={graph}
            layout={layout}
            positions={positionMap}
            selected={selected}
            path={path}
            disabled={disabled}
            getZoom={getZoom}
            onSelect={pick}
            onMove={onMove}
            anchorBoxOf={others?.anchorBox}
            edgeHost={edgeHost}
            touchScreenOf={touch?.controlsOf}
            touchExtrasOf={touchExtras}
            imageSrcOf={(cardId) =>
              `/api/completed-rooms/${encodeURIComponent(originRoomId)}/graph/mockups/${encodeURIComponent(cardId)}/image`
            }
          />
          <GraphAnswerDialog
            // カードが変わったら、直しかけの文を持ち越さない。
            key={readable?.card.id ?? "none"}
            readable={readable}
            open={reading}
            onOpenChange={setReading}
            // AI の回答は人が直せる（AI の回答は消さずに残る）。
            onEdit={
              readable?.card.kind === "prompt" && !disabled
                ? (body, seenEditedAt) =>
                    state.edit(readable.card.id, body, seenEditedAt)
                : undefined
            }
          />
        </>
      ),
    // 引きずっている間も欄を出したままにし、書きかけの文を残す。
    actions: asking
      ? {
          boxes:
            askingRoot && rootAsk
              ? [{ ...rootAsk, width: GRAPH_CARD_WIDTH, height: 0 }]
              : [...graphBoxes, ...(others?.boxes ?? [])],
          placed: boxesOf(placedHere),
          node: (
            <div
              data-graph-keep=""
              data-board-ask=""
              className="board-hud pointer-events-auto w-[min(640px,100%)]"
            >
              <BoardAskBubble
                // 選び直しても書きかけの文を残すため、key で作り直さない。
                onGuestSignIn={openSignIn}
                from={
                  askingRoot
                    ? t("from", { cards: t("root") })
                    : t("from", {
                        cards: [
                          ...selected.map(labelOf),
                          ...(others?.chips ?? []).map((chip) => chip.label),
                        ].join("・"),
                      })
                }
                count={askingRoot ? 1 : selected.length + othersCount}
                chips={
                  askingRoot ? (
                    <AskChips
                      chips={[{ key: "root", label: t("root") }]}
                      disabled={state.placing}
                      onRemove={() => setRootAsk(null)}
                    />
                  ) : others ? (
                    <AskChips
                      chips={[
                        ...selected.map((id) => ({
                          key: `graph:${id}`,
                          label: labelOf(id),
                        })),
                        ...others.chips,
                      ]}
                      disabled={state.placing}
                      onRemove={(key) => {
                        if (key.startsWith("graph:")) {
                          const cardId = key.slice("graph:".length);
                          setSelected((current) =>
                            current.filter((item) => item !== cardId),
                          );
                        } else others.remove(key);
                      }}
                    />
                  ) : undefined
                }
                mode={askingRoot ? { kind: "compose" } : mode}
                onPlace={onPlace}
                placing={state.placing}
                error={state.error === "place" ? t("placeError") : null}
                onReadAll={readable ? () => setReading(true) : undefined}
                focusKey={focusRequest}
                placedRunUrl={
                  placedId && signedIn && byId.get(placedId)?.answer === null
                    ? runUrl(placedId)
                    : undefined
                }
                onRun={(from) =>
                  void captureAnalyticsEvent("board_ask_run", { from })
                }
              />
            </div>
          ),
        }
      : null,
    obstacles,
    areas,
    selection,
    askFromRoot,
    reload: state.reload,
  };
}

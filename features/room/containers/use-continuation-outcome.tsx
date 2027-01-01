"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  OutcomeItemKey,
  OutcomeItemPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import {
  type CompletedRoom,
  CompletedRoomSchema,
} from "@/contracts/completed-rooms";
import {
  FollowThroughResponseSchema,
  type NextStep,
} from "@/contracts/outcome-follow-through";
import {
  type OutcomeItemRect,
  outcomeItemRects,
} from "../logic/continuation-outcome-layout";
import { formatStepDue } from "../logic/follow-through";
import { formatOutcomeMapMarkdown } from "../logic/outcome-map";
import type { RoomOutcome } from "../logic/outcome-text";
import { GRAPH_REFRESH_MS } from "../logic/use-outcome-graph";
import { useOutcomeMapAlternatives } from "../logic/use-outcome-map-alternatives";
import { ContinuationOutcomeLayer } from "../organisms/continuation-outcome-layer";

export type ContinuationOutcomeOptions = {
  /** 元の成果のルーム。中身はこのルームの成果の REST で読む。出さないときは null。 */
  originRoomId: string | null;
  continuation: RoomContinuation | null;
  /** 続きのルームで動かした札の位置。 */
  positions: readonly OutcomeItemPosition[];
  /** まだ動かしていない札が避ける、先に置かれた物（PRD の札・画面・AI のカード）。 */
  obstacles?: readonly OutcomeItemRect[];
  disabled?: boolean;
  getZoom: () => number;
  /** 盤面での位置を続きのルームへ送る。 */
  onMove: (item: OutcomeItemKey, x: number, y: number) => void;
  /** 選んでいる札と、見出しを押して選ぶ（選んだ物から AI に頼む）。 */
  selected?: ReadonlySet<OutcomeItemKey>;
  onSelect?: (item: OutcomeItemKey, add: boolean, keyboard: boolean) => void;
};

export type ContinuationOutcome = {
  /** 板の座標に置く層。 */
  layer: ReactNode;
  /** 置いた札の枠。画面や PRD の札を置くときに避け、地図と全体表示に入れる。 */
  rects: OutcomeItemRect[];
  /** 札ごとの枠（選んだ札から頼むとき）。 */
  rectOf: ReadonlyMap<OutcomeItemKey, OutcomeItemRect>;
  /**
   * まとめマップの文（map。つまみからコピーする）と、AI に渡す次に試すことの中身（選んだ札から頼むとき）。
   * 担当の名前は入れない。読めていなければ null。
   */
  texts: { map: string | null; nextSteps: string | null };
  /** 元の成果とその次に試すことを読み終えたか（読めなくても終えたら true）。入った直後の合わせ方を決めるのに使う。 */
  settled: boolean;
  /** 読めた元の成果（検討の経緯を開くとき）。 */
  completed: CompletedRoom | null;
  /** 保存・共有に使う、元の成果の決めた内容。読めなければ null。 */
  outcome: RoomOutcome | null;
  /** 元の成果の次の一歩。保存・共有の文に入れる。 */
  steps: readonly NextStep[];
  /** 盤面で開いた次の一歩の欄が読んだ・保存した一歩に置き換える。 */
  replaceSteps: (steps: readonly NextStep[]) => void;
};

const NO_STEPS: readonly NextStep[] = [];
const NO_OBSTACLES: readonly OutcomeItemRect[] = [];
// 続きのルームでないときも毎回同じ配列を返し、使う側の memo と effect を動かさない。
const NO_RECTS: OutcomeItemRect[] = [];
const NO_TEXTS = { map: null, nextSteps: null };
const NO_RECT_MAP: ReadonlyMap<OutcomeItemKey, OutcomeItemRect> = new Map();

function outcomeOf(room: CompletedRoom): RoomOutcome {
  const content = (phase: 1 | 2 | 3) =>
    room.decisions.find((decision) => decision.phase === phase)?.content ??
    null;
  return {
    issue: content(1),
    hmw: content(2),
    idea: content(3) ?? "",
    ...(room.solo ? { solo: true as const } : {}),
  };
}

/**
 * 続きのキャンバスに、元の成果の次に試すことの札を出し、つまみからコピーするまとめマップの文を作る。
 * 中身は元の成果の REST で読み（見られる人の確かめはそちら）、盤面の位置だけを続きのルームが持つ。
 * 読めなかった札は出さない。決めた内容は重ねた決定の札が示すので、まとめマップの札は盤面に置かない。
 */
export function useContinuationOutcome({
  originRoomId,
  continuation,
  positions,
  obstacles = NO_OBSTACLES,
  disabled = false,
  getZoom,
  onMove,
  selected,
  onSelect,
}: ContinuationOutcomeOptions): ContinuationOutcome {
  const [room, setRoom] = useState<{
    id: string;
    data: CompletedRoom;
  } | null>(null);
  const [steps, setSteps] = useState<{
    id: string;
    steps: readonly NextStep[];
  } | null>(null);
  // 読み終えた（読めなかったときも）ものを、どの成果の分かと一緒に覚える。
  const [finished, setFinished] = useState<{
    id: string;
    room: boolean;
    steps: boolean;
  } | null>(null);

  // 中身が入れ替わった回数。その前に始めた読み直しの古い結果は使わない。
  const stepsChanges = useRef(0);
  // 読んで出している版。同じ版なら中身も同じなので、読み直すたびに盤面を描き直さない。
  const shownRevision = useRef<number | null>(null);

  useEffect(() => {
    if (!originRoomId) return;
    const request = new AbortController();
    const base = `/api/completed-rooms/${encodeURIComponent(originRoomId)}`;
    const id = originRoomId;
    const finish = (part: "room" | "steps") =>
      setFinished((current) =>
        current?.id === id && current[part]
          ? current
          : {
              id,
              room: current?.id === id ? current.room : false,
              steps: current?.id === id ? current.steps : false,
              [part]: true,
            },
      );
    void (async () => {
      try {
        const response = await fetch(base, {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) return;
        const data = CompletedRoomSchema.parse(await response.json());
        if (!request.signal.aborted) setRoom({ id: originRoomId, data });
      } catch {
        // 読めなければ札を出さない。
      } finally {
        if (!request.signal.aborted) finish("room");
      }
    })();
    shownRevision.current = null;
    async function loadSteps() {
      const startedAt = stepsChanges.current;
      try {
        const response = await fetch(`${base}/follow-through`, {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) return;
        const data = FollowThroughResponseSchema.parse(await response.json());
        if (
          request.signal.aborted ||
          stepsChanges.current !== startedAt ||
          data.revision === shownRevision.current
        )
          return;
        shownRevision.current = data.revision;
        stepsChanges.current += 1;
        setSteps({ id, steps: data.plan.steps });
      } catch {
        // 読めなければ札を出さない（出ている札はそのままにする）。
      } finally {
        if (!request.signal.aborted) finish("steps");
      }
    }
    void loadSteps();
    // ほかの人が保存した次に試すことも、AI のカードと同じ間隔で出す。
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadSteps();
    }, GRAPH_REFRESH_MS);
    return () => {
      window.clearInterval(timer);
      request.abort();
    };
  }, [originRoomId]);

  const replaceSteps = useCallback(
    (next: readonly NextStep[]) => {
      if (!originRoomId) return;
      stepsChanges.current += 1;
      shownRevision.current = null;
      setSteps({ id: originRoomId, steps: next });
    },
    [originRoomId],
  );
  // ほかのルームの結果は使わない。
  const current = room && room.id === originRoomId ? room.data : null;
  const shownSteps =
    steps && steps.id === originRoomId ? steps.steps : NO_STEPS;
  const alternatives = useOutcomeMapAlternatives(originRoomId ?? "", current);
  // ほかに出た案は盤面に並べないが、コピーするまとめの文に入れるので、成果を読めたら読んでおく。
  const loadAlternatives =
    alternatives?.status === "idle" ? alternatives.onLoad : null;
  useEffect(() => {
    loadAlternatives?.();
  }, [loadAlternatives]);
  const outcome = useMemo(
    () => (current ? outcomeOf(current) : null),
    [current],
  );
  const hasSteps = shownSteps.length > 0;
  // ほかの物が動いただけでは、まだ動かしていない札を置き直さない（数が変わったときだけ置き直す）。
  const [placedAround, setPlacedAround] = useState(obstacles);
  if (placedAround.length !== obstacles.length) setPlacedAround(obstacles);
  const rects = useMemo(() => {
    const shown: OutcomeItemKey[] = hasSteps ? ["nextSteps"] : [];
    return outcomeItemRects(continuation, positions, shown, placedAround);
  }, [continuation, positions, hasSteps, placedAround]);
  const locale = useLocale() === "en" ? "en" : "ja";
  const tSteps = useTranslations("app.followThrough.steps.status");
  const texts = useMemo(
    () => ({
      map: outcome
        ? formatOutcomeMapMarkdown(outcome, alternatives?.data ?? null, locale)
        : null,
      nextSteps: hasSteps
        ? shownSteps
            .map(
              (step) =>
                `- ${step.due ? `${formatStepDue(step.due, locale)}: ` : ""}${step.action}（${tSteps(step.status)}）`,
            )
            .join("\n")
        : null,
    }),
    [outcome, alternatives?.data, locale, hasSteps, shownSteps, tSteps],
  );
  const rectList = useMemo(() => [...rects.values()], [rects]);
  const settled =
    finished !== null &&
    finished.id === originRoomId &&
    finished.room &&
    finished.steps;

  if (!originRoomId || rects.size === 0)
    return {
      layer: null,
      rects: NO_RECTS,
      rectOf: NO_RECT_MAP,
      texts: originRoomId ? texts : NO_TEXTS,
      settled,
      completed: current,
      outcome,
      steps: shownSteps,
      replaceSteps,
    };
  return {
    layer: (
      <ContinuationOutcomeLayer
        rects={rects}
        steps={shownSteps}
        disabled={disabled}
        getZoom={getZoom}
        onMove={onMove}
        selected={selected}
        onSelect={onSelect}
      />
    ),
    rects: rectList,
    rectOf: rects,
    texts,
    settled,
    completed: current,
    outcome,
    steps: shownSteps,
    replaceSteps,
  };
}

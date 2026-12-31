"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { searchRanges, searchTermsOf } from "@/features/notes";
import type { CanvasBounds, CanvasCamera } from "./canvas-camera";
import type { LiveCamera } from "./live-camera";

export type NoteSearchTarget = {
  id: string;
  text: string;
  /** 盤面での位置と大きさ。たたんだ枝の中など、まだ描いていない付箋は null。 */
  bounds: CanvasBounds | null;
};

const NO_TERMS: readonly string[] = [];
// 当たりの枠が画面の端や操作の欄に付かないよう、付箋の周りに空ける幅（盤面の px）。
const FIT_MARGIN = 16;
// カメラの丸めの差を、人が動かしたと数えない。
const MOVE_EPSILON = 0.5;
// 言葉で当たらないとき、打つ手がさらにこの間止まってから、意味の近い付箋を頼む。
const NEAR_DELAY_MS = 500;
// 戻る動きがこの間進まなければ、付箋を押すなどで途中で止まったとみなす。
const RETURN_STALL_MS = 1000;

function cameraDistance(from: CanvasCamera, to: CanvasCamera): number {
  return (
    Math.abs(from.x - to.x) +
    Math.abs(from.y - to.y) +
    Math.abs(Math.log(from.zoom / to.zoom)) * 100
  );
}

/**
 * 盤面の付箋を言葉で探し、当たりへ自分の画面だけを動かす。
 * 動かすのは、言葉を打つ・前後へ送る・元の場所へ戻すときだけ。ほかの人が当たりを動かしても
 * 消しても、見ている所は変えない。
 */
export function useNoteSearch({
  open,
  targets,
  boardKey,
  liveCamera,
  onFit,
  onMove,
  onJump,
  onReveal,
  onActiveChange,
  onFindNear,
  followsPresenter = false,
}: {
  open: boolean;
  targets: readonly NoteSearchTarget[];
  /** 変わったら別の盤面として、元の場所を忘れる。 */
  boardKey: string;
  liveCamera: LiveCamera | undefined;
  /** 範囲が収まるように合わせ、動かす先のカメラを返す。動かせなければ null。 */
  onFit: (bounds: CanvasBounds) => CanvasCamera | null;
  onMove: (camera: CanvasCamera) => boolean;
  /** 当たりへ動いた。 */
  onJump?: () => void;
  /** 描いていない当たり（bounds が null）を、盤面に出してもらう。 */
  onReveal?: (id: string) => void;
  /** 検索で動いた所を見ている間 true。元の場所へ戻る・自分で盤面を動かすと false。 */
  onActiveChange?: (active: boolean) => void;
  /** 言葉で 1 枚も当たらないとき、意味の近い付箋の id を近い順に返す。無ければ言葉だけで探す。 */
  onFindNear?: (query: string) => Promise<readonly string[]>;
  /** 発表者の視点を追っている。その間の盤面の動きは、自分で動かしたと数えない。 */
  followsPresenter?: boolean;
}) {
  const [terms, setTerms] = useState(NO_TERMS);
  const [chosenId, setChosenId] = useState<string | null>(null);
  // 閉じた後の様子。stay は当たりの所に残っている、returning は元の場所へ戻っている途中。
  const [away, setAway] = useState<"stay" | "returning" | null>(null);
  // 開いている間に、当たりから自分で盤面を動かした。
  const [movedByHand, setMovedByHand] = useState(false);
  const [nearIds, setNearIds] = useState(NO_TERMS);
  const [seeking, setSeeking] = useState(false);
  // 待っている頼み。言葉を打ち直す・閉じると外し、その後に届いた結果は使わない。
  const askRef = useRef<{
    timer: ReturnType<typeof setTimeout>;
    movedByHand: boolean;
  } | null>(null);
  const homeRef = useRef<CanvasCamera | null>(null);
  const jumpedRef = useRef(false);
  const chosenIndexRef = useRef(0);
  const revealingIdRef = useRef<string | null>(null);
  // こちらが動かしている先と、そこまでの残り。残りが増えたら、人が盤面を動かしたと分かる。
  const flightRef = useRef<{ goal: CanvasCamera; left: number } | null>(null);

  const matching = (searchTerms: readonly string[]) =>
    searchTerms.length === 0
      ? []
      : targets.filter(
          (target) => searchRanges(target.text, searchTerms) !== null,
        );
  // 手元に見えている付箋だけにする。
  const nearTargets = (ids: readonly string[]) =>
    ids.flatMap((id) => targets.find((target) => target.id === id) ?? []);
  const wordHits = matching(terms);
  const hits = wordHits.length > 0 ? wordHits : nearTargets(nearIds);
  const index = hits.findIndex((hit) => hit.id === chosenId);
  if (index >= 0) chosenIndexRef.current = index;

  function track(goal: CanvasCamera): void {
    flightRef.current = {
      goal,
      left: liveCamera ? cameraDistance(liveCamera.get(), goal) : 0,
    };
  }

  function forget(): void {
    flightRef.current = null;
    homeRef.current = null;
    jumpedRef.current = false;
    revealingIdRef.current = null;
    setAway(null);
  }

  function goTo(target: NoteSearchTarget): void {
    const { bounds } = target;
    if (!bounds) {
      revealingIdRef.current = target.id;
      onReveal?.(target.id);
      return;
    }
    revealingIdRef.current = null;
    flightRef.current = null;
    // 動きだす前に知らせ、最初の 1 コマも発表者の視点として送らせない。
    onActiveChange?.(true);
    const goal = onFit({
      x: bounds.x - FIT_MARGIN,
      y: bounds.y - FIT_MARGIN,
      width: bounds.width + FIT_MARGIN * 2,
      height: bounds.height + FIT_MARGIN * 2,
    });
    if (!goal) {
      onActiveChange?.(showsSearch);
      return;
    }
    setMovedByHand(false);
    jumpedRef.current = true;
    track(goal);
    onJump?.();
  }

  function choose(target: NoteSearchTarget | undefined, at: number): void {
    chosenIndexRef.current = at;
    setChosenId(target?.id ?? null);
    if (target) goTo(target);
  }

  function dropAsk(): void {
    if (askRef.current) clearTimeout(askRef.current.timer);
    askRef.current = null;
  }
  function stopSeeking(): void {
    dropAsk();
    setSeeking(false);
  }

  const showNear = useEffectEvent((ids: readonly string[]) => {
    const movedByHand = askRef.current?.movedByHand;
    stopSeeking();
    // 待つ間に、ほかの人が言葉の当たる付箋を足した。
    if (wordHits.length > 0) return;
    setNearIds(ids);
    // 待つ間に自分で盤面を動かしていたら、見ている所から動かさず、前後の送りだけを出す。
    if (!movedByHand) choose(nearTargets(ids)[0], 0);
  });
  const askNear = useEffectEvent((query: string) => {
    const ask = askRef.current;
    // 打つ手が止まるまでの間に、ほかの人が言葉の当たる付箋を足した。
    if (wordHits.length > 0 || !onFindNear) {
      stopSeeking();
      return;
    }
    void onFindNear(query).then((ids) => {
      if (askRef.current === ask) showNear(ids);
    });
  });
  function seekNear(query: string): void {
    if (!onFindNear) return;
    const ask = {
      movedByHand: false,
      timer: setTimeout(() => askNear(query), NEAR_DELAY_MS),
    };
    askRef.current = ask;
    setSeeking(true);
  }

  /** 変換の途中の言葉が当たらず、前の結果を残したときは false。 */
  function search(query: string, composing = false): boolean {
    if (!open) return false;
    const nextTerms = searchTermsOf(query);
    const nextHits = matching(nextTerms);
    dropAsk();
    // 待っていた印は、変換が終わって探し直すまで残す。答えが出る前に「なし」を出さない。
    if (composing && nextHits.length === 0) return false;
    setSeeking(false);
    setTerms(nextTerms);
    setNearIds(NO_TERMS);
    choose(nextHits[0], 0);
    if (nextTerms.length > 0 && nextHits.length === 0 && !composing)
      seekNear(query);
    return true;
  }

  function step(direction: 1 | -1): void {
    if (hits.length === 0) return;
    // 見ていた当たりが消えた後は、その場所に詰めてきた当たりが「次」になる。
    const from =
      index >= 0 || direction < 0
        ? chosenIndexRef.current + direction
        : chosenIndexRef.current;
    const next =
      ((Math.min(from, hits.length) % hits.length) + hits.length) % hits.length;
    choose(hits[next], next);
  }

  /** 使える広さが変わった（キーボードが出た・しまった）。自分で動かしていなければ合わせ直す。 */
  function refit(): void {
    if (open && index >= 0 && flightRef.current) goTo(hits[index]);
  }

  function returnHome(): void {
    const home = homeRef.current;
    if (!home) return;
    flightRef.current = null;
    if (!onMove(home)) return;
    track(home);
    if (flightRef.current && isThere(flightRef.current)) forget();
    else setAway("returning");
  }

  const onOpen = useEffectEvent(() => {
    // 戻らないまま続けて探すときは、最初の場所を元の場所のままにする。
    if (!homeRef.current) homeRef.current = liveCamera?.get() ?? null;
    // 戻っている途中で開いたら、着くのに任せて、また動くまで「元の場所」は出さない。
    if (away === "returning") jumpedRef.current = false;
    setAway(null);
    setMovedByHand(false);
  });
  const onClose = useEffectEvent(() => {
    stopSeeking();
    setTerms(NO_TERMS);
    setNearIds(NO_TERMS);
    setChosenId(null);
    revealingIdRef.current = null;
    if (!jumpedRef.current) {
      forget();
      return;
    }
    // 開いている間に自分で動かしていても、閉じた所から見て次に動かすまでは入口を残す。
    if (!flightRef.current && liveCamera) track(liveCamera.get());
    setAway("stay");
  });
  useLayoutEffect(() => {
    if (!open) return;
    onOpen();
    return () => onClose();
  }, [open]);

  const boardKeyRef = useRef(boardKey);
  const onBoardChange = useEffectEvent(forget);
  useLayoutEffect(() => {
    if (boardKeyRef.current === boardKey) return;
    boardKeyRef.current = boardKey;
    onBoardChange();
  }, [boardKey]);

  const active = open || away !== null;
  const showsSearch = active && !movedByHand;
  const noteMovedByHand = () => {
    setMovedByHand(true);
    if (askRef.current && !followsPresenter) askRef.current.movedByHand = true;
  };
  const onCameraMove = useEffectEvent((camera: CanvasCamera) => {
    const flight = flightRef.current;
    if (!flight) {
      if (open) noteMovedByHand();
      return;
    }
    const left = cameraDistance(camera, flight.goal);
    if (left > flight.left + MOVE_EPSILON) {
      flightRef.current = null;
      if (open) noteMovedByHand();
      else forget();
      return;
    }
    flight.left = left;
    if (away === "returning" && isThere(flight)) forget();
  });
  useEffect(() => {
    if (!active || !liveCamera) return;
    return liveCamera.subscribe(() => onCameraMove(liveCamera.get()));
  }, [active, liveCamera]);

  const onReturnStalled = useEffectEvent(() => {
    // 止まった所から見て、次にどちらへ動かしても、自分で動かしたと分かるようにする。
    if (liveCamera) track(liveCamera.get());
    setAway("stay");
  });
  useEffect(() => {
    if (away !== "returning" || !liveCamera) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => onReturnStalled(), RETURN_STALL_MS);
    };
    wait();
    const unsubscribe = liveCamera.subscribe(wait);
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [away, liveCamera]);

  const revealed =
    revealingIdRef.current === null
      ? undefined
      : targets.find(
          (target) => target.id === revealingIdRef.current && target.bounds,
        );
  const onRevealed = useEffectEvent(() => {
    if (open && revealed) goTo(revealed);
  });
  useEffect(() => {
    if (revealed?.id) onRevealed();
  }, [revealed?.id]);

  const reportActive = useEffectEvent((next: boolean) =>
    onActiveChange?.(next),
  );
  // 受け取る側が片付けた後に開閉したときも伝わるよう、開閉のたびに知らせる。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開閉のたびに知らせ直す
  useEffect(() => {
    reportActive(showsSearch);
  }, [showsSearch, open]);

  return {
    terms,
    hits,
    currentText: hits[index]?.text ?? null,
    currentId: index >= 0 ? (chosenId as string) : null,
    /** 見ている当たりが前から何枚目か。見ていた当たりが消えた後は 0。 */
    position: index + 1,
    count: hits.length,
    /** 言葉では当たらず、意味の近い付箋を出している。 */
    near: wordHits.length === 0 && hits.length > 0,
    /** 意味の近い付箋の返事を待っている。 */
    seeking,
    canReturn: !open && away === "stay",
    search,
    step,
    refit,
    returnHome,
  };
}

function isThere(flight: { left: number }): boolean {
  return flight.left < MOVE_EPSILON;
}

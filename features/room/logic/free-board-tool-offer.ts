import { useCallback, useEffect, useState } from "react";

// フリーボードで、キャラが盤面の様子に合う「次の道具」を 1 つ差し出す（2026-12-16 のオーナーの決定）。
// ステップは入れず、案を出す・選ぶのは人。差し出すのは道具を開くところまで。
// 出しすぎないよう、同時に 1 つ、同じ道具は 1 つの画面で 1 回だけにする。
export type FreeBoardToolOffer = "write" | "vote" | "timer";

/** これだけ案が出たら、投票を差し出す。 */
export const FREE_BOARD_VOTE_OFFER_NOTES = 8;
/** 付箋が増えないままこれだけたったら（迷ったら）、タイマーを差し出す。 */
export const FREE_BOARD_TIMER_OFFER_IDLE_MS = 120_000;
/** 盤面の様子がこれだけ変わらなかったら差し出す。読み込み直後や書いている途中にちらつかせない。 */
export const FREE_BOARD_OFFER_SETTLE_MS = 2_000;

type FreeBoardToolRequest = {
  tool: Exclude<FreeBoardToolOffer, "write">;
  key: number;
};

export type FreeBoardToolOfferInput = {
  /** つながっていて、差し出してよい画面か。 */
  active: boolean;
  /** 盤面の中身のある付箋の数。 */
  noteCount: number;
  /** 投票中・決定中・決めた後・発表中など、ほかの道具を使っている間。 */
  busy: boolean;
  /** タイマーを計っていないか。 */
  timerIdle: boolean;
  /** 最後に付箋の数が変わってからの時間。 */
  idleMs: number;
  /** もう差し出した道具。 */
  offered: ReadonlySet<FreeBoardToolOffer>;
};

export function nextFreeBoardToolOffer({
  active,
  noteCount,
  busy,
  timerIdle,
  idleMs,
  offered,
}: FreeBoardToolOfferInput): FreeBoardToolOffer | null {
  if (!active || busy) return null;
  const pick = (offer: FreeBoardToolOffer) =>
    offered.has(offer) ? null : offer;
  if (noteCount === 0) return pick("write");
  if (noteCount >= FREE_BOARD_VOTE_OFFER_NOTES) return pick("vote");
  if (timerIdle && idleMs >= FREE_BOARD_TIMER_OFFER_IDLE_MS)
    return pick("timer");
  return null;
}

export function useFreeBoardToolOffer({
  active,
  noteCount,
  busy,
  timerIdle,
}: Omit<FreeBoardToolOfferInput, "idleMs" | "offered">): {
  offer: FreeBoardToolOffer | null;
  /** 閉じる・押したとき。同じ道具はもう差し出さない。 */
  close: () => void;
  /** 差し出した道具を開く。「書く」は書く欄にフォーカスを入れる。 */
  take: (offer: FreeBoardToolOffer) => void;
  /** 右上の欄で開く道具。押すたびに key が変わる。 */
  request: FreeBoardToolRequest | null;
} {
  const [offered, setOffered] = useState<ReadonlySet<FreeBoardToolOffer>>(
    () => new Set(),
  );
  const [shown, setShown] = useState<FreeBoardToolOffer | null>(null);
  // 付箋の数が最後に変わった時刻。数が変わらないまま時間がたったかを見る。
  const [changedAt, setChangedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [lastCount, setLastCount] = useState(noteCount);
  if (lastCount !== noteCount) {
    setLastCount(noteCount);
    setChangedAt(Date.now());
  }
  const idleMs = Math.max(0, now - changedAt);
  const candidate = nextFreeBoardToolOffer({
    active,
    noteCount,
    busy,
    timerIdle,
    idleMs,
    offered,
  });

  // 差し出している道具が様子に合わなくなったら引っ込め、もう出さない。
  if (shown !== null && candidate !== shown) {
    setShown(null);
    setOffered((current) => new Set(current).add(shown));
  }

  // 様子が落ち着いてから差し出す。
  useEffect(() => {
    if (candidate === null || candidate === shown) return;
    const id = setTimeout(
      () => setShown(candidate),
      FREE_BOARD_OFFER_SETTLE_MS,
    );
    return () => clearTimeout(id);
  }, [candidate, shown]);

  // 書く手が止まったかを見るため、タイマーを差し出せる時刻に見直す。
  const waitingForIdle =
    active &&
    !busy &&
    timerIdle &&
    noteCount > 0 &&
    noteCount < FREE_BOARD_VOTE_OFFER_NOTES &&
    !offered.has("timer") &&
    idleMs < FREE_BOARD_TIMER_OFFER_IDLE_MS;
  useEffect(() => {
    if (!waitingForIdle) return;
    const id = setTimeout(
      () => setNow(Date.now()),
      changedAt + FREE_BOARD_TIMER_OFFER_IDLE_MS - Date.now(),
    );
    return () => clearTimeout(id);
  }, [waitingForIdle, changedAt]);

  const close = useCallback(() => {
    setShown((current) => {
      if (current !== null)
        setOffered((offeredNow) => new Set(offeredNow).add(current));
      return null;
    });
  }, []);

  const [request, setRequest] = useState<FreeBoardToolRequest | null>(null);
  const take = (offer: FreeBoardToolOffer) => {
    close();
    if (offer === "write") {
      // 書く欄は盤面の下の部品の中にあるので、画面から探して書き始められるようにする。
      document
        .querySelector<HTMLTextAreaElement>(
          '[data-testid="free-board-composer"] textarea',
        )
        ?.focus();
      return;
    }
    setRequest((current) => ({ tool: offer, key: (current?.key ?? 0) + 1 }));
  };

  return { offer: shown, close, take, request };
}

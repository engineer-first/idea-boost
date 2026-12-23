"use client";

// フリーボードの画面のカード（ADR 0046）。置く（HTTP）・選ぶ・動かす・横に並べる・消す・元に戻すを束ねる。
// 板にある画面の真実は RoomDO で、ここはその畳み込み（images）に対する操作と、自分の操作の履歴だけを持つ。
import { useCallback, useMemo, useRef, useState } from "react";
import {
  type BoardImage,
  type BoardImagePlacement,
  type BoardImageRejection,
  BoardImageUploadResponseSchema,
} from "@/contracts/board-image";
import type { ClientMessage } from "@/contracts/room-protocol";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { pickBand } from "@/lib/analytics/count-band";
import { bakeScreenHtml } from "./bake-screen-html";
import type { BoardImageSource } from "./board-image-input";
import {
  arrangeBoardImagesInRow,
  type BoardRect,
  boardImageDisplaySize,
  htmlScreenDisplaySize,
  htmlScreenViewport,
  placeBoardImageRow,
} from "./board-image-layout";
import { shrinkBoardImage } from "./board-image-shrink";
import { usePendingValues } from "./use-pending-values";

/** 置けなかったときに、その場に出す知らせ。 */
export type BoardImageNotice = BoardImageRejection | "failed" | "figma";

/** 画面を板へ持ち込んだ入口。落とした・貼った・道具でファイルを選んだ。 */
export type BoardImageVia = "drop" | "paste" | "pick";

/**
 * 計測で数える入口。画面のコード（Stitch の Code to Clipboard・zip）を含めば stitch、ほかは持ち込んだ入口。
 * ファイル名・中身は送らない。
 */
export function boardImageEntry(
  via: BoardImageVia,
  sources: readonly BoardImageSource[],
): BoardImageVia | "stitch" {
  return sources.some((source) => source.kind !== "image") ? "stitch" : via;
}

// コードの画面の板の上での大きさ。要約の数行が読める大きさにする。
const CODE_SIZE = { width: 320, height: 240 } as const;

type HistoryEntry =
  | { kind: "place"; before: BoardImagePlacement[]; at: number }
  | { kind: "delete"; imageIds: string[]; at: number };

export type UseBoardImagesOptions = {
  roomId: string;
  images: readonly BoardImage[];
  send: (message: ClientMessage) => unknown;
  connected: boolean;
  /** フリーボードのときだけ true。 */
  enabled: boolean;
  /** テストで差し替える送信。 */
  upload?: (url: string, init: RequestInit) => Promise<Response>;
  /** 画面の HTML を、スクリプトの要らない HTML に焼き固める（ADR 0066）。テストで差し替える。 */
  bake?: (
    html: string,
    viewport: { width: number; height: number },
  ) => Promise<string>;
  now?: () => number;
};

function samePlacement(a: BoardImagePlacement, b: BoardImagePlacement) {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

function placementOf(image: BoardImage): BoardImagePlacement {
  return {
    imageId: image.id,
    x: image.x,
    y: image.y,
    width: image.width,
    height: image.height,
  };
}

export function useBoardImages({
  roomId,
  images: boardImages,
  send,
  connected,
  enabled,
  upload = (url, init) => fetch(url, init),
  bake = (html, viewport) => bakeScreenHtml(html, viewport),
  now = Date.now,
}: UseBoardImagesOptions) {
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState<BoardImageNotice | null>(null);
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(new Set());
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  // 動かした・並べた画面は、届くまで送った位置で見せる（離した直後に元の位置へ戻って見えない）。
  const boardPlacements = useMemo(
    () => new Map(boardImages.map((image) => [image.id, placementOf(image)])),
    [boardImages],
  );
  const {
    pending: heldPlacements,
    hold: holdPlacements,
    shownOf: shownPlacement,
  } = usePendingValues(boardPlacements, samePlacement);
  const images = useMemo(
    () =>
      heldPlacements.size === 0
        ? boardImages
        : boardImages.map((image) => {
            const shown = shownPlacement(
              image.id,
              boardPlacements.get(image.id),
            );
            if (!shown || samePlacement(shown, placementOf(image)))
              return image;
            const { imageId: _, ...position } = shown;
            return { ...image, ...position };
          }),
    [boardImages, boardPlacements, heldPlacements, shownPlacement],
  );
  const latest = useRef({
    images,
    send,
    connected,
    enabled,
    upload,
    bake,
    now,
  });
  latest.current = { images, send, connected, enabled, upload, bake, now };

  // 板から消えた画面（ほかの人が消した等）は選びから外す。
  const selectedIds = useMemo<ReadonlySet<string>>(() => {
    const present = new Set(images.map((image) => image.id));
    const kept = [...chosenIds].filter((id) => present.has(id));
    return kept.length === chosenIds.size ? chosenIds : new Set(kept);
  }, [images, chosenIds]);

  const record = useCallback((entry: HistoryEntry) => {
    setHistory((current) => [...current.slice(-49), entry]);
  }, []);

  const add = useCallback(
    async (
      sources: readonly BoardImageSource[],
      // 見えている所。大きさを知ってから置き場所を選ぶときは、置く範囲を返す関数を渡す。
      area:
        | BoardRect
        | ((sizes: readonly { width: number; height: number }[]) => BoardRect),
      obstacles: readonly BoardRect[],
      via: BoardImageVia = "pick",
      // 決まった画面を 1 組だけ置くときの ID。同じ ID がもう板にあれば、置かずに次へ進む。
      ids?: readonly string[],
    ): Promise<void> => {
      if (!latest.current.enabled || sources.length === 0) return;
      const entry = boardImageEntry(via, sources);
      const fail = (reason: BoardImageNotice) => {
        setNotice(reason);
        void captureAnalyticsEvent("board_image_failed", { entry, reason });
      };
      setNotice(null);
      setPending((count) => count + sources.length);
      try {
        const prepared: {
          body: Blob;
          kind: "image" | "code";
          size: { width: number; height: number };
        }[] = [];
        for (const source of sources) {
          if (source.kind === "html") {
            // 見た目を焼き固めてから送る。ほかの参加者の板ではスクリプトを動かさない。
            const viewport = htmlScreenViewport(source.html);
            const baked = await latest.current.bake(source.html, viewport);
            prepared.push({
              kind: "code",
              body: new Blob([baked], { type: "text/html; charset=utf-8" }),
              size: htmlScreenDisplaySize(viewport),
            });
            continue;
          }
          if (source.kind === "code") {
            prepared.push({
              kind: "code",
              body: new Blob([source.summary], {
                type: "text/plain; charset=utf-8",
              }),
              size: CODE_SIZE,
            });
            continue;
          }
          const shrunk = await shrinkBoardImage(source.blob);
          if (!shrunk) {
            fail("format");
            return;
          }
          prepared.push({
            kind: "image",
            body: shrunk.blob,
            size: boardImageDisplaySize(shrunk.width, shrunk.height),
          });
        }
        // 一度に貼った画面は、見えている所の真ん中に横 1 列で並べる（見比べやすい）。
        const sizes = prepared.map((item) => item.size);
        const rects = placeBoardImageRow(
          sizes,
          typeof area === "function" ? area(sizes) : area,
          obstacles,
        );
        for (const [index, item] of prepared.entries()) {
          const rect = rects[index];
          if (!rect) continue;
          const query = new URLSearchParams({
            id: ids?.[index] ?? crypto.randomUUID(),
            kind: item.kind,
            x: String(Math.round(rect.x)),
            y: String(Math.round(rect.y)),
            width: String(rect.width),
            height: String(rect.height),
          });
          let rejection: BoardImageNotice | null = null;
          try {
            const response = await latest.current.upload(
              `/api/rooms/${roomId}/images?${query}`,
              {
                method: "POST",
                headers: { "Content-Type": item.body.type },
                body: item.body,
              },
            );
            const result = BoardImageUploadResponseSchema.safeParse(
              await response.json().catch(() => null),
            );
            if (!result.success) rejection = "failed";
            else if (!result.data.ok) rejection = result.data.reason;
          } catch {
            rejection = "failed";
          }
          if (rejection === "unavailable" && ids) continue;
          if (rejection) {
            fail(rejection);
            return;
          }
        }
        void captureAnalyticsEvent("board_image_added", {
          entry,
          count: pickBand(prepared.length),
        });
      } finally {
        setPending((count) => Math.max(0, count - sources.length));
      }
    },
    [roomId],
  );

  const select = useCallback((imageId: string, additive: boolean) => {
    setChosenIds((current) => {
      if (!additive) return new Set([imageId]);
      const next = new Set(current);
      if (next.has(imageId)) next.delete(imageId);
      else next.add(imageId);
      return next;
    });
  }, []);
  const clearSelection = useCallback(() => setChosenIds(new Set()), []);
  /** 選びを ids にする（範囲選択で、ほかの物と一緒に選ぶ）。板に無い画面は選びから外れる。 */
  const replaceSelection = useCallback(
    (ids: readonly string[]) => setChosenIds(new Set(ids)),
    [],
  );

  const place = useCallback(
    (placements: BoardImagePlacement[]) => {
      const { images: current, send: post, connected: open } = latest.current;
      if (!open || placements.length === 0) return;
      const before = placements.flatMap((placement) => {
        const image = current.find((item) => item.id === placement.imageId);
        return image ? [placementOf(image)] : [];
      });
      post({ type: "image:place", placements });
      holdPlacements(
        placements.map((placement) => [placement.imageId, placement]),
      );
      record({ kind: "place", before, at: latest.current.now() });
    },
    [record, holdPlacements],
  );

  const move = useCallback(
    (imageId: string, x: number, y: number) => {
      const image = latest.current.images.find((item) => item.id === imageId);
      if (!image || (image.x === x && image.y === y)) return;
      place([{ ...placementOf(image), x: Math.round(x), y: Math.round(y) }]);
    },
    [place],
  );

  const selectedImages = images.filter((image) => selectedIds.has(image.id));
  const canArrange = enabled && connected && selectedImages.length >= 2;
  // 並べた列は、決めた札・付箋・ほかの画面（obstacles）を避けて置く。
  const arrange = useCallback(
    (obstacles: readonly (BoardRect & { id?: string })[] = []) => {
      const chosen = latest.current.images.filter((image) =>
        selectedIds.has(image.id),
      );
      if (chosen.length < 2) return;
      place(arrangeBoardImagesInRow(chosen, obstacles));
    },
    [place, selectedIds],
  );

  // 渡した画面を消す。渡さなければ、選んでいる画面を消す。
  const removeSelected = useCallback(
    (imageIds?: readonly string[]) => {
      const { send: post, connected: open } = latest.current;
      const ids = imageIds ? [...imageIds] : [...selectedIds];
      if (!open || ids.length === 0) return;
      for (const imageId of ids) post({ type: "image:delete", imageId });
      record({ kind: "delete", imageIds: ids, at: latest.current.now() });
      setChosenIds(new Set());
    },
    [record, selectedIds],
  );

  const undo = useCallback(() => {
    const { send: post, connected: open, images: current } = latest.current;
    const entry = history.at(-1);
    if (!open || !entry) return;
    setHistory((items) => items.slice(0, -1));
    if (entry.kind === "delete") {
      for (const imageId of entry.imageIds)
        post({ type: "image:undelete", imageId });
      return;
    }
    const present = new Set(current.map((image) => image.id));
    const placements = entry.before.filter((item) => present.has(item.imageId));
    if (placements.length === 0) return;
    post({ type: "image:place", placements });
    holdPlacements(
      placements.map((placement) => [placement.imageId, placement]),
    );
  }, [history, holdPlacements]);

  return {
    /** 板の画面に、届く前の自分の移動を重ねたもの。描く・選ぶ・避けるのはこれを使う。 */
    images,
    /** 送っている途中の画面の数。 */
    pending,
    notice,
    showNotice: setNotice,
    /** 板へ持ち込む前に断った（受けられないファイル・Figma 用のコピー）。知らせて、失敗として数える。 */
    reject: useCallback((via: BoardImageVia, reason: BoardImageNotice) => {
      setNotice(reason);
      void captureAnalyticsEvent("board_image_failed", { entry: via, reason });
    }, []),
    dismissNotice: useCallback(() => setNotice(null), []),
    add,
    selectedIds,
    select,
    clearSelection,
    replaceSelection,
    move,
    canArrange,
    arrange,
    removeSelected,
    canUndo: enabled && connected && history.length > 0,
    /** 次の元に戻すで戻る自分の操作の時刻。戻せなければ null（付箋の操作と、どちらを先に戻すかに使う）。 */
    undoAt: enabled && connected ? (history.at(-1)?.at ?? null) : null,
    undo,
  };
}

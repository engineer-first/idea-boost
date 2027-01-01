"use client";

import { useEffect, useRef, useState } from "react";
import type { BoardImage } from "@/contracts/board-image";
import { htmlScreenViewport } from "./board-image-layout";
import { summarizeHtml } from "./mockup-import";

export type UseBoardImageTextsOptions = {
  roomId: string;
  images: readonly BoardImage[];
  /** テストで差し替える読み込み。 */
  load?: (url: string) => Promise<Response>;
};

export type BoardImageTexts = {
  /** コードの画面の要約（AI と PRD に渡す）。読み込み中は欄が無く、読めなければ null。 */
  texts: Readonly<Record<string, string | null>>;
  /** 中身が画面の HTML で、板で描く画面と、描く窓の幅（ADR 0066）。前の版の要約だけの画面は入らない。 */
  htmlWidths: Readonly<Record<string, number>>;
};

/**
 * 板のコードの画面の中身を読む（在籍者だけが読める）。画面の HTML は、ここで見出し・ボタン・文言の要約にする
 * （DOMParser はスクリプトを動かさない）。
 */
export function useBoardImageTexts({
  roomId,
  images,
  load = (url) => fetch(url, { cache: "no-store" }),
}: UseBoardImageTextsOptions): BoardImageTexts {
  const [state, setState] = useState<BoardImageTexts>({
    texts: {},
    htmlWidths: {},
  });
  const requested = useRef(new Set<string>());
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    for (const image of images) {
      if (image.kind !== "code" || requested.current.has(image.id)) continue;
      requested.current.add(image.id);
      void loader
        .current(`/api/rooms/${roomId}/images/${image.id}`)
        .then(async (response) => {
          if (response.status >= 500) throw new Error("読めませんでした");
          if (!response.ok) return null;
          const body = await response.text();
          const html = (response.headers.get("Content-Type") ?? "").startsWith(
            "text/html",
          );
          if (!html) return { text: body, width: null };
          const { title, summary } = summarizeHtml(body, "");
          return {
            text: summary || title,
            width: htmlScreenViewport(body).width,
          };
        })
        .catch(() => {
          // 通信やサーバーの一時的な失敗は、板が次に届いたとき（つなぎ直しを含む）に読み直す。
          requested.current.delete(image.id);
          return null;
        })
        .then((read) =>
          setState((current) => ({
            texts: { ...current.texts, [image.id]: read?.text ?? null },
            htmlWidths: read?.width
              ? { ...current.htmlWidths, [image.id]: read.width }
              : current.htmlWidths,
          })),
        );
    }
  }, [images, roomId]);

  return state;
}

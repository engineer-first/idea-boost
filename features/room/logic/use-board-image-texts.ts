"use client";

import { useEffect, useRef, useState } from "react";
import type { BoardImage } from "@/contracts/board-image";

export type UseBoardImageTextsOptions = {
  roomId: string;
  images: readonly BoardImage[];
  /** テストで差し替える読み込み。 */
  load?: (url: string) => Promise<Response>;
};

/** 板のコードの画面の要約を読む（在籍者だけが読める）。読み込み中は欄が無く、読めなければ null。 */
export function useBoardImageTexts({
  roomId,
  images,
  load = (url) => fetch(url, { cache: "no-store" }),
}: UseBoardImageTextsOptions): Readonly<Record<string, string | null>> {
  const [texts, setTexts] = useState<Record<string, string | null>>({});
  const requested = useRef(new Set<string>());
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    for (const image of images) {
      if (image.kind !== "code" || requested.current.has(image.id)) continue;
      requested.current.add(image.id);
      void loader
        .current(`/api/rooms/${roomId}/images/${image.id}`)
        .then(async (response) => (response.ok ? response.text() : null))
        .catch(() => null)
        .then((text) =>
          setTexts((current) => ({ ...current, [image.id]: text })),
        );
    }
  }, [images, roomId]);

  return texts;
}

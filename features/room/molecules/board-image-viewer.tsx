"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BoardImage } from "@/contracts/board-image";
import { viewportOfHtmlCard } from "../logic/board-image-layout";
import { HtmlScreenFrame } from "./html-screen-frame";

export type BoardImageViewerProps = {
  /** 大きく見る画面。null なら閉じている。 */
  image: BoardImage | null;
  src: string | null;
  /** コードの画面の要約。読み込み中は undefined、読めなければ null。 */
  codeText?: string | null;
  /** 中身が画面の HTML なら、描く窓の幅。そのまま描き、中をスクロールして見られる（ADR 0066）。 */
  htmlWidth?: number;
  onClose: () => void;
};

// ダイアログの中で画面に使える幅と高さ。DialogContent の最大幅（64rem）・左右の余白（p-6）と、
// 見出しの分（画像の max-h と同じ 10rem）を引く。
function viewerRoom(): { width: number; height: number } {
  if (typeof window === "undefined") return { width: 960, height: 640 };
  return {
    width: Math.min(1024, window.innerWidth - 32) - 48,
    height: window.innerHeight - 160,
  };
}

// 窓の大きさが変わったら（iPad を回す・窓を縮める）、画面の大きさを測り直す。
function useViewerRoom(): { width: number; height: number } {
  const [room, setRoom] = useState(viewerRoom);
  useEffect(() => {
    const update = () => setRoom(viewerRoom());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return room;
}

// 大きく見る枠に入る、画面の HTML の大きさ。描く窓の縦横の比を保ち、等倍より大きくしない。
function fitHtmlScreen(
  image: BoardImage,
  viewportWidth: number,
  room: { width: number; height: number },
): { width: number; height: number; viewportWidth: number } {
  const viewport = viewportOfHtmlCard(image, viewportWidth);
  const scale = Math.min(
    1,
    room.width / viewport.width,
    room.height / viewport.height,
  );
  return {
    width: Math.round(viewport.width * scale),
    height: Math.round(viewport.height * scale),
    viewportWidth,
  };
}

/** 板の画面を、自分の画面だけで大きく見る（ほかの人の画面は変えない）。 */
export function BoardImageViewer({
  image,
  src,
  codeText,
  htmlWidth,
  onClose,
}: BoardImageViewerProps) {
  const t = useTranslations("app.boardImages");
  const room = useViewerRoom();
  return (
    <Dialog
      open={image !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {image ? (
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[min(64rem,calc(100%-2rem))] grid-rows-[auto_minmax(0,1fr)]">
          <DialogHeader>
            <DialogTitle>{t("label", { n: image.seq })}</DialogTitle>
            <DialogDescription className="sr-only">
              {t("viewerDescription")}
            </DialogDescription>
          </DialogHeader>
          {image.kind === "image" && src ? (
            // biome-ignore lint/performance/noImgElement: 在籍者だけが読める画面の中身で、最適化の配信を通さない。
            <img
              src={src}
              alt={t("imageAlt", { n: image.seq })}
              className="mx-auto max-h-[calc(100dvh-10rem)] w-auto max-w-full object-contain"
            />
          ) : htmlWidth && src ? (
            <div className="mx-auto overflow-hidden rounded-md border border-border">
              <HtmlScreenFrame
                src={src}
                {...fitHtmlScreen(image, htmlWidth, room)}
                title={t("imageAlt", { n: image.seq })}
                interactive
              />
            </div>
          ) : (
            <p className="min-h-0 overflow-auto text-base leading-7 whitespace-pre-wrap">
              {codeText === undefined
                ? t("codeLoading")
                : codeText === null
                  ? t("codeError")
                  : codeText}
            </p>
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

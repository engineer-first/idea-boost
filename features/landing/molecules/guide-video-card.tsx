"use client";

import { Play } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { analyticsPageOf } from "@/lib/analytics/cta-clicks";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_UI } from "../logic/guide-content";
import {
  type TeamVideo,
  videoEmbedUrl,
  videoThumbnailUrl,
  videoWatchUrl,
} from "../logic/team-videos";

/** 押した動画を数える。送るのは動画 ID・押した操作の種類・ページの種類と解説の slug だけ。 */
function countVideoClick(video: TeamVideo, action: "play" | "open"): void {
  void captureAnalyticsEvent("video_clicked", {
    video: video.id,
    action,
    ...analyticsPageOf(window.location.pathname),
  });
}

/**
 * 解説ページの動画 1 本。最初は YouTube のサムネイルと題だけを出し、押したときに初めて
 * Cookie を置かない埋め込みのプレーヤーを読み込む。枠の縦横比を先に決めて、差し替えても高さを変えない。
 * Shorts は縦長、解説動画は横長の枠にする。
 */
export function GuideVideoCard({
  video,
  locale,
  className = "",
}: {
  video: TeamVideo;
  locale: AppLocale;
  /** 並べる側が決める幅。 */
  className?: string;
}) {
  const ui = GUIDE_UI[locale].videos;
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  // 押したボタンはプレーヤーに替わって消えるので、フォーカスをプレーヤーへ移して現在地を保つ。
  useEffect(() => {
    if (playing) frame.current?.focus();
  }, [playing]);
  const short = video.format === "short";
  return (
    <li className={`flex min-w-0 shrink-0 flex-col gap-2 ${className}`}>
      <div
        className={`relative overflow-hidden rounded-xl bg-[var(--lp-soft)] ${short ? "aspect-[9/16]" : "aspect-video"}`}
      >
        {playing ? (
          <iframe
            ref={frame}
            src={`${videoEmbedUrl(video)}?autoplay=1&playsinline=1&rel=0`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            aria-label={ui.play(video.title)}
            onClick={() => {
              setPlaying(true);
              countVideoClick(video, "play");
            }}
            className="group absolute inset-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--lp-accent)]"
          >
            {/* YouTube のサムネイルをそのまま使う（変換しない）。next/image の既定で遅延読み込みになる。 */}
            <Image
              src={videoThumbnailUrl(video)}
              alt=""
              width={480}
              height={360}
              unoptimized
              className="size-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-[var(--lp-ink)] text-[var(--lp-paper)] opacity-80 transition-[opacity,background-color] group-hover:bg-[var(--lp-accent)] group-hover:opacity-100">
                <Play
                  aria-hidden="true"
                  className="ml-0.5 size-5 fill-current"
                />
              </span>
            </span>
          </button>
        )}
      </div>
      {ui.language ? (
        <p className="text-xs font-medium text-[var(--lp-body)]">
          {ui.language}
        </p>
      ) : null}
      <p className="line-clamp-3 text-sm font-bold leading-6" lang="ja">
        {video.title}
      </p>
      <a
        href={videoWatchUrl(video)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ui.open(video.title)}
        onClick={() => countVideoClick(video, "open")}
        className="inline-flex min-h-11 w-fit items-center text-sm font-medium text-[var(--lp-body)] underline underline-offset-4 hover:text-[var(--lp-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--lp-accent)]"
      >
        {ui.openLabel}
      </a>
    </li>
  );
}

import { ScrollRegion } from "@/components/ui/scroll-region";
import type { AppLocale } from "@/lib/i18n/locale";
import { GUIDE_UI } from "../logic/guide-content";
import type { TeamVideo } from "../logic/team-videos";
import { GuideVideoCard } from "./guide-video-card";

/**
 * 解説動画（横長）と Shorts（縦長）を分けて並べる。解説動画は PC で 2 列、スマホで横スクロール。
 * Shorts は横に並べ、入りきらなければ横スクロールにして、ページを縦に間延びさせない。
 */
export function GuideVideoRows({
  videos,
  locale,
}: {
  videos: readonly TeamVideo[];
  locale: AppLocale;
}) {
  const ui = GUIDE_UI[locale].videos;
  const long = videos.filter((video) => video.format === "video");
  const shorts = videos.filter((video) => video.format === "short");
  const rowClass =
    "-mx-6 overflow-x-auto px-6 pb-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--lp-accent)]";
  return (
    <div className="space-y-4">
      {long.length > 0 ? (
        <ScrollRegion aria-label={ui.longRow} className={rowClass}>
          <ul className="flex gap-4 sm:grid sm:grid-cols-2">
            {long.map((video) => (
              <GuideVideoCard
                key={video.id}
                video={video}
                locale={locale}
                className="w-72 sm:w-auto"
              />
            ))}
          </ul>
        </ScrollRegion>
      ) : null}
      {shorts.length > 0 ? (
        <ScrollRegion aria-label={ui.shortsRow} className={rowClass}>
          <ul className="flex gap-3">
            {shorts.map((video) => (
              <GuideVideoCard
                key={video.id}
                video={video}
                locale={locale}
                className="w-40"
              />
            ))}
          </ul>
        </ScrollRegion>
      ) : null}
    </div>
  );
}

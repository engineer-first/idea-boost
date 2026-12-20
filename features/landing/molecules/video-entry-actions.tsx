import Link from "next/link";
import { landingLinkPrefetch } from "../logic/landing-entry";
import { VideoStartLink } from "./video-start-link";
import styles from "./video-welcome.module.css";

/** 動画の紹介から来た人に見せる 2 つの道。/yt と、YouTube から来た人のトップの 1 画面目で使う。 */
export function VideoEntryActions({
  startHref,
  demoHref,
  ctaPrefix = "",
}: {
  startHref: string;
  demoHref: string;
  /** 押した所の印の頭。同じページの別のボタンと分けて数えるときに付ける。 */
  ctaPrefix?: "" | "video-";
}) {
  return (
    <div className={styles.actions}>
      <VideoStartLink href={startHref} cta={`${ctaPrefix}start`} />
      <Link
        href={demoHref}
        prefetch={landingLinkPrefetch(demoHref)}
        className={styles.demo}
        data-analytics-cta={`${ctaPrefix}demo`}
      >
        1人でデモを見る
      </Link>
    </div>
  );
}

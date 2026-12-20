import { VideoDemoLink } from "./video-demo-link";
import { VideoStartLink } from "./video-start-link";
import styles from "./video-welcome.module.css";

/** 動画の紹介から来た人に見せる 2 つの道。/yt と、YouTube から来た人のトップの 1 画面目で使う。 */
export function VideoEntryActions({
  startHref,
  ctaPrefix = "",
}: {
  startHref: string;
  /** 押した所の印の頭。同じページの別のボタンと分けて数えるときに付ける。 */
  ctaPrefix?: "" | "video-";
}) {
  return (
    <div className={styles.actions}>
      <VideoStartLink href={startHref} cta={`${ctaPrefix}start`} />
      <VideoDemoLink cta={`${ctaPrefix}demo`} />
    </div>
  );
}

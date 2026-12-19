import { ChevronRight, ScrollText, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { landingLinkPrefetch } from "../logic/landing-entry";
import { landingLinkClass, landingPaperStyle } from "../logic/landing-styles";
import { TEAM_CHANNELS } from "../logic/team-channels";
import landing from "./landing.module.css";
import { VideoStartLink } from "./video-start-link";
import styles from "./video-welcome.module.css";

const PRODUCT_X_URL =
  TEAM_CHANNELS.find(
    (channel) => channel.name === "X" && channel.of === "product",
  )?.url ?? "";

const NOTE_COLORS = ["yellow", "blue", "pink", "yellow", "blue"] as const;

/** 文の代わりの線。読ませずに「書いてある紙」だと分かればよい。 */
function Lines({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: 並びの変わらない飾りの線。
    <i key={index} className={styles.line} />
  ));
}

function Scene({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className={styles.scene}>
      <div aria-hidden="true" className={styles.art}>
        {children}
      </div>
      <span className={styles.sceneLabel}>{label}</span>
    </li>
  );
}

export type VideoWelcomeViewProps = {
  startHref: string;
  demoHref: string;
};

/**
 * 動画の紹介から来た人の入口。多くはスマホなので、390px の 1 画面に
 * 何が得られるか（付箋 → 1 つに決まる → 企画書の下書き）と 2 つの入口を収める。日本語だけ。
 */
export function VideoWelcomeView({
  startHref,
  demoHref,
}: VideoWelcomeViewProps) {
  return (
    <main
      lang="ja"
      className={`${landing.theme} ${styles.page}`}
      style={landingPaperStyle}
    >
      <p className={styles.brand}>
        <Image
          src="/brand/ideaboost-icon-96.png"
          width={28}
          height={28}
          alt=""
          unoptimized
        />
        Idea Boost
      </p>
      <div className={styles.body}>
        <h1 className={styles.heading}>
          <span className="block">約30分で、</span>
          <span className="block">
            <span className={landing.marker}>案が1つに</span>決まる。
          </span>
        </h1>
        <ol className={styles.scenes}>
          <Scene label="付箋に書く">
            {NOTE_COLORS.map((color, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: 並びの変わらない飾りの付箋。
                key={index}
                className={styles.note}
                data-note={index}
                style={{ background: `var(--lp-note-${color})` }}
              >
                <Lines count={2} />
              </span>
            ))}
          </Scene>
          <li aria-hidden="true" className={styles.arrow}>
            <ChevronRight />
          </li>
          <Scene label="投票で決まる">
            <span className={styles.decided}>
              <span className="inline-block">並ばずに</span>
              <span className="inline-block">受け取れる</span>
              <span className="inline-block">ランチ</span>
              <span className={styles.votes}>
                <Star fill="currentColor" />
                <Star fill="currentColor" />
                <Star fill="currentColor" />
              </span>
              <span className={styles.stamp}>決定</span>
            </span>
          </Scene>
          <li aria-hidden="true" className={styles.arrow}>
            <ChevronRight />
          </li>
          <Scene label="企画書の下書き">
            <span className={styles.sheet}>
              <span className={styles.sheetTitle}>
                <ScrollText />
                企画書
              </span>
              <Lines count={2} />
              <i className={styles.sheetBlock} />
              <Lines count={3} />
            </span>
          </Scene>
        </ol>
        <div className={styles.actions}>
          <VideoStartLink href={startHref} />
          <Link
            href={demoHref}
            prefetch={landingLinkPrefetch(demoHref)}
            className={styles.demo}
            data-analytics-cta="demo"
          >
            1人でデモを見る
          </Link>
        </div>
        <p className={styles.free}>無料・ブラウザだけ</p>
      </div>
      <footer className={styles.footer}>
        <a
          href={PRODUCT_X_URL}
          target="_blank"
          rel="noopener"
          className={`${landingLinkClass} text-sm`}
          data-analytics-cta="x"
        >
          X をフォロー
        </a>
        <Link href="/privacy" className={`${landingLinkClass} text-sm`}>
          プライバシー
        </Link>
      </footer>
    </main>
  );
}

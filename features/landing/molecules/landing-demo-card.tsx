import { LandingDemo } from "./landing-demo";
import styles from "./landing-demo.module.css";
import type { LandingDemoKind } from "./landing-demos";

export type LandingDemoCardItem = {
  title: string;
  prevents: string;
  /** 原典を読んで確かめた研究だけを載せる。無いものには付けない。 */
  evidence?: { finding: string; source: string; url: string };
};

export type LandingDemoCardProps = {
  kind: LandingDemoKind;
  item: LandingDemoCardItem;
};

/** 実演・やり方・それが防ぐ問題・研究の裏づけの 1 組。 */
export function LandingDemoCard({ kind, item }: LandingDemoCardProps) {
  const { title, prevents, evidence } = item;
  return (
    <li className={styles.card}>
      <LandingDemo kind={kind} label={title} />
      <div className={styles.words}>
        <h3 className={styles.title}>{title}</h3>
        <p className={styles.prevents}>{prevents}</p>
        {evidence ? (
          <p className={styles.evidence}>
            {evidence.finding}{" "}
            <a
              href={evidence.url}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.source}
            >
              {evidence.source}
            </a>
          </p>
        ) : null}
      </div>
    </li>
  );
}

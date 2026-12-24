"use client";

import Link from "next/link";
import type { DemoThemeId } from "@/contracts/demo-theme-id";
import { SOLO_DEMO_PATH } from "@/lib/analytics/demo-session";
import { requestSoloDemo } from "@/lib/room-client/solo-demo";
import styles from "./video-welcome.module.css";

/** 動画から来た人に見せるデモのテーマ。選ぶ画面を挟まないよう、だれでも場面の浮かぶ物に決めておく。 */
const VIDEO_DEMO_THEME: DemoThemeId = "lunch";

/** 押すと、ログイン・名前・テーマを挟まずにデモが始まる。 */
export function VideoDemoLink({ cta }: { cta: string }) {
  return (
    <Link
      href={SOLO_DEMO_PATH}
      className={styles.demo}
      data-analytics-cta={cta}
      onClick={() => requestSoloDemo(VIDEO_DEMO_THEME)}
    >
      1人でデモを見る
    </Link>
  );
}

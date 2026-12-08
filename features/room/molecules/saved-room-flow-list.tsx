"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { SavedRoomFlow } from "@/contracts/saved-room-flows";
import { roomSetupTotalMinutes } from "../logic/fit-step-minutes";
import styles from "./saved-room-flow-list.module.css";

export type SavedRoomFlowListProps = {
  flows: SavedRoomFlow[];
  loadFailed?: boolean;
  // 選んだ流れを開く組み立ての画面。画面（app/）が決める。
  hrefOf: (flow: SavedRoomFlow) => string;
};

// ホームの「自分でカスタマイズ」に、本人が名前をつけて残した流れを並べる。
// 押すと組み立ての画面で、その流れから始める。残した流れが無ければ何も出さない。
// 作成中に移らないようにするのは、置く側（流れの選択の欄）が持つ。
export function SavedRoomFlowList({
  flows,
  loadFailed,
  hrefOf,
}: SavedRoomFlowListProps) {
  const t = useTranslations("app.createRoom.recipes");
  const headingId = useId();
  if (loadFailed)
    return <p className={styles.failed}>{t("saved.loadFailed")}</p>;
  if (!flows.length) return null;
  return (
    <section aria-labelledby={headingId} className={styles.saved}>
      <h3 id={headingId} className={styles.heading}>
        {t("saved.heading")}
      </h3>
      <ul className={styles.list}>
        {flows.map((flow) => (
          <li key={flow.id}>
            <Link href={hrefOf(flow)} className={styles.flow}>
              <b className={styles.name}>{flow.name}</b>
              {flow.setup.boardMode !== "free" && (
                <span className={styles.minutes}>
                  {t("minutes", {
                    minutes: roomSetupTotalMinutes(flow.setup),
                  })}
                </span>
              )}
              <ArrowRight aria-hidden className={styles.arrow} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

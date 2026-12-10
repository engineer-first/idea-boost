"use client";

import { useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type * as Y from "yjs";
import type { PrdCard } from "@/contracts/canvas-continuation";
import { PRD_SECTION_KEYS, type PrdSectionKey } from "@/contracts/outcome-prd";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import type { PrdBoardMaterials } from "@/contracts/prd-board-materials";
import { prdBoardMaterialsText } from "../logic/prd-board-materials";
import { useOutcomePrd } from "../logic/use-outcome-prd";
import type { ConnectPrdDoc } from "../logic/use-prd-doc";
import {
  PrdBoardCard,
  type PrdBoardCardSection,
} from "../molecules/prd-board-card";
import {
  claudeStartUrl,
  PrdConnectorGuide,
} from "../molecules/prd-connector-guide";
import { OutcomePrdView, type PrdAiAsk } from "../organisms/outcome-prd-view";
import { PrdCardDialog } from "../organisms/prd-card-dialog";

export type ContinuationPrdProps = {
  /** 元の成果。札の中身はこの成果の PRD（ADR 0052）。 */
  originRoomId: string;
  card: PrdCard;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
  getZoom: () => number;
  onMove: (x: number, y: number) => void;
  /** 押した時点の盤面の画面と投資の合計。無ければ null。 */
  materials: () => PrdBoardMaterials | null;
  /** 同時に書く文書の接続。テストと stories で差し替える。 */
  connect?: ConnectPrdDoc;
  /** 自分の AI が待ち受けていれば、その場で節の続きを頼む（ADR 0057）。 */
  ai?: PrdAiAsk;
};

/** 雛形で最初から入れる節と、入れる決めた内容。 */
const TEMPLATE_SECTIONS = [
  ["problem", "issue"],
  ["solution", "idea"],
] as const;

/** 文書の全部の節の本文。だれかが打つたびに変わる。 */
function useSectionBodies(doc: Y.Doc | null): Record<string, string> | null {
  const cache = useRef<{ key: string; value: Record<string, string> } | null>(
    null,
  );
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!doc) return () => {};
      doc.on("update", onChange);
      return () => doc.off("update", onChange);
    },
    [doc],
  );
  const read = useCallback(() => {
    if (!doc) return null;
    const value = Object.fromEntries(
      PRD_SECTION_KEYS.map((key) => [
        key,
        doc.getText(prdDocTextKey(key)).toString(),
      ]),
    );
    const key = JSON.stringify(value);
    // 同じ本文なら同じ物を返し、描き直しを繰り返さない。
    if (cache.current?.key !== key) cache.current = { key, value };
    return cache.current.value;
  }, [doc]);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * 続きのキャンバスの PRD の札（ADR 0052）。元の成果の PRD をそのまま開く窓で、成果の画面と同じ文字が同時に動く。
 * 盤面には節の一覧を、全画面では成果の PRD の欄を出す。まだ誰も書いていない課題・解決策には決めた内容を入れる。
 */
export function ContinuationPrd({
  originRoomId,
  card,
  open,
  onOpenChange,
  disabled = false,
  getZoom,
  onMove,
  materials,
  connect,
  ai,
}: ContinuationPrdProps) {
  const t = useTranslations("app.outcomePrd");
  const tCard = useTranslations("app.prdCard");
  const tMaterials = useTranslations("app.prdCard.materials");
  const { data, loading, loadError, load, write, prdDoc } = useOutcomePrd(
    originRoomId,
    { connect },
  );
  const bodies = useSectionBodies(prdDoc.doc);
  // 自分の AI が節に答えたら、節の書き手（AI の印）を読み直す。本文は文書で届いている。
  const answered = ai?.answered ?? 0;
  const seenAnswered = useRef(answered);
  useEffect(() => {
    if (answered === seenAnswered.current) return;
    seenAnswered.current = answered;
    void load();
  }, [answered, load]);

  // 雛形：版 0（まだ誰も書いていない）で、文書にも打たれていない節にだけ入れる。
  // 先に誰かが書いていれば版が違うので、サーバーが書かずに最新を返す。
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !data || !bodies || prdDoc.status !== "synced")
      return;
    seeded.current = true;
    for (const [key, source] of TEMPLATE_SECTIONS) {
      const body = data.source[source].trim();
      const section = data.sections.find((item) => item.key === key);
      if (!body || section?.revision !== 0 || bodies[key] !== "") continue;
      void write({ section: key, revision: 0, body });
    }
  }, [data, bodies, prdDoc.status, write]);

  const sections = useMemo((): PrdBoardCardSection[] | null => {
    if (!data || !bodies) return null;
    return data.sections.map((section) => {
      const body = bodies[section.key] ?? "";
      return {
        key: section.key,
        label: t(`sections.${section.key}.label`),
        body,
        byAi: section.author === "ai" && body === section.body,
      };
    });
  }, [data, bodies, t]);

  const current = materials();
  const continueAllowed =
    data?.connector !== null &&
    data?.connector !== undefined &&
    !data.connector.signInRequired;

  return (
    <>
      <PrdBoardCard
        x={card.x}
        y={card.y}
        sections={sections}
        unavailable={loadError !== null || prdDoc.status === "unreachable"}
        disabled={disabled}
        getZoom={getZoom}
        onMove={onMove}
        onOpen={() => onOpenChange(true)}
      />
      <PrdCardDialog open={open} onOpenChange={onOpenChange}>
        <OutcomePrdView
          data={data}
          loading={loading}
          loadError={loadError}
          onRetry={() => void load()}
          doc={prdDoc.doc}
          awareness={prdDoc.awareness}
          status={prdDoc.status}
          peers={prdDoc.peers}
          onReload={() => window.location.reload()}
          guide={
            data?.connector ? (
              <PrdConnectorGuide
                roomId={originRoomId}
                signInRequired={data.connector.signInRequired}
              />
            ) : undefined
          }
          materials={{
            available: current !== null,
            build: () => {
              const latest = materials();
              return latest
                ? prdBoardMaterialsText(latest, (key, values) =>
                    tMaterials(key as Parameters<typeof tMaterials>[0], values),
                  )
                : null;
            },
          }}
          aiAsk={ai}
          continueUrl={
            continueAllowed
              ? (section: PrdSectionKey, label: string) =>
                  claudeStartUrl(
                    tCard("continuePrompt", {
                      roomId: originRoomId,
                      section: label,
                    }),
                  )
              : undefined
          }
        />
      </PrdCardDialog>
    </>
  );
}

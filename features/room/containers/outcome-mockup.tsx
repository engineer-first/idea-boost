"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GRAPH_ROOT_ID,
  type GraphAction,
  type GraphResponse,
  GraphResponseSchema,
} from "@/contracts/outcome-graph";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { buildAiHandoffPrompt } from "../logic/ai-handoff";
import { shrinkMockupImage } from "../logic/mockup-image";
import {
  MockupImportError,
  type MockupScreen,
  screenFromCode,
  screenFromImage,
  screensFromZip,
} from "../logic/mockup-import";
import { placeChild } from "../logic/outcome-graph-layout";
import type { AiHandoffStatus } from "../molecules/ai-handoff-links";
import {
  type MockupCardItem,
  OutcomeMockupView,
} from "../molecules/outcome-mockup-view";

export type OutcomeMockupProps = {
  roomId: string;
  /** 外の AI（Stitch）へ移る入口を出すか。AI を使えない環境では出さない。 */
  handoff?: boolean;
  /** 画面の画像を縮小する。テストで差し替える。 */
  shrink?: (image: Blob) => Promise<string | null>;
};

/**
 * 成果画面の ② モックアップを作る段。取り込んだ画面は成果のグラフ（RoomDO）に文脈のカードとして置く。
 * HTML はブラウザで要約にしてから送り、そのものは送らない。
 */
export function OutcomeMockup({
  roomId,
  handoff = true,
  shrink = shrinkMockupImage,
}: OutcomeMockupProps) {
  const t = useTranslations("app.outcomeMockup");
  const locale = useLocale() === "en" ? "en" : "ja";
  const endpoint = `/api/completed-rooms/${encodeURIComponent(roomId)}/graph`;
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [imported, setImported] = useState<number | null>(null);
  const [stitchStatus, setStitchStatus] = useState<AiHandoffStatus>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const parsed = GraphResponseSchema.parse(await response.json());
      if (!active.current) return;
      setGraph(parsed);
      setLoadFailed(false);
    } catch {
      if (active.current) setLoadFailed(true);
    }
  }, [endpoint]);
  useEffect(() => {
    void load();
  }, [load]);

  async function send(action: GraphAction): Promise<GraphResponse> {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    if (!response.ok) throw new Error(String(response.status));
    return GraphResponseSchema.parse(await response.json());
  }

  async function place(screens: MockupScreen[]) {
    setImporting(true);
    setImportError(null);
    setImported(null);
    let count = 0;
    try {
      let cards = graph?.cards ?? [];
      for (const screen of screens) {
        const image = screen.image ? await shrink(screen.image) : null;
        // キャンバスでは、ほかの子と同じく決めた内容の右に、重ならないよう並べる。
        const next = await send({
          action: "mockup",
          title: screen.title,
          summary: screen.summary,
          image,
          ...placeChild(cards, [GRAPH_ROOT_ID]),
        });
        cards = next.cards;
        count += 1;
        if (active.current) setGraph(next);
      }
      if (active.current) setImported(count);
    } catch {
      if (active.current) {
        setImportError(t("placeFailed", { count }));
        if (count > 0) setImported(count);
      }
    } finally {
      if (active.current) setImporting(false);
    }
  }

  async function onFiles(files: readonly File[]) {
    setImportError(null);
    const screens: MockupScreen[] = [];
    try {
      for (const file of files) {
        if (/\.zip$/i.test(file.name) || file.type.includes("zip"))
          screens.push(...(await screensFromZip(await file.arrayBuffer())));
        else if (/^image\/(png|jpeg|webp)$/.test(file.type))
          screens.push(screenFromImage(file));
        else throw new MockupImportError("unreadable");
      }
    } catch (cause) {
      setImported(null);
      setImportError(
        cause instanceof MockupImportError
          ? t(`errors.${cause.code}`)
          : t("errors.unreadable"),
      );
      return;
    }
    await place(screens);
  }

  const screens: MockupCardItem[] = (graph?.cards ?? []).flatMap((card) =>
    card.kind === "mockup" && card.mockup
      ? [
          {
            id: card.id,
            title: card.instruction,
            summary: card.mockup.summary,
            imageUrl: card.mockup.image
              ? `${endpoint}/mockups/${encodeURIComponent(card.id)}/image`
              : null,
            liked: card.mockup.liked,
          },
        ]
      : [],
  );
  const stitchPrompt =
    graph && handoff
      ? buildAiHandoffPrompt(
          "mockup",
          {
            sources: [
              { label: t("source.issue"), content: graph.source.issue },
              { label: t("source.question"), content: graph.source.question },
              { label: t("source.idea"), content: graph.source.idea },
            ]
              .map((source, index) => ({
                ...source,
                id: `decision-${index + 1}`,
                scene: null,
              }))
              // 決めていない課題・問い（フリーボードから決めた部屋）は、空の見出しで渡さない。
              .filter((source) => source.content.trim() !== ""),
            context: { audience: "", situation: "" },
            truncated: false,
          },
          locale,
        )
      : null;

  return (
    <OutcomeMockupView
      screens={screens}
      loading={graph === null && !loadFailed}
      loadError={loadFailed ? t("loadError") : null}
      onRetry={() => void load()}
      importing={importing}
      importError={importError}
      imported={imported}
      stitchPrompt={stitchPrompt}
      stitchStatus={stitchStatus}
      onStitch={(service, delivery) => {
        if (!stitchPrompt) return;
        // リンクを開くのと同じ操作の中でコピーする。Stitch は文を URL で受けないので貼り付けてもらう。
        setStitchStatus({ service, delivery, copied: true });
        void captureAnalyticsEvent("ai_handoff_opened", {
          purpose: "mockup",
          service,
          delivery,
        });
        navigator.clipboard?.writeText(stitchPrompt).catch(() => {
          setStitchStatus({ service, delivery, copied: false });
        });
      }}
      onFiles={(files) => void onFiles(files)}
      onCode={(code) =>
        void place([
          screenFromCode(code, t("untitled", { n: screens.length + 1 })),
        ])
      }
      onLiked={(id, liked) => {
        void send({ action: "liked", cardId: id, liked })
          .then((next) => {
            if (active.current) setGraph(next);
          })
          .catch(() => {
            if (active.current) setImportError(t("likedFailed"));
          });
      }}
    />
  );
}

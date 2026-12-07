"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  GraphCard,
  GraphPlaceKind,
  GraphResponse,
} from "@/contracts/outcome-graph";
import { GraphCardList } from "../molecules/graph-card-list";
import {
  GraphComposer,
  type GraphComposerMode,
} from "../molecules/graph-composer";
import { OutcomeGraphCanvas } from "./outcome-graph-canvas";

export type OutcomeGraphViewProps = {
  graph: GraphResponse | null;
  loadFailed: boolean;
  onRetry: () => void;
  selected: readonly string[];
  path: ReadonlySet<string>;
  labelOf: (id: string) => string;
  onSelect: (id: string, add: boolean) => void;
  onMove: (cardId: string, x: number, y: number) => void;
  merging: boolean;
  onToggleMerge: () => void;
  composer: {
    from: string;
    mode: GraphComposerMode;
    onPlace: (kind: GraphPlaceKind, instruction: string) => Promise<boolean>;
    placing: boolean;
    error: string | null;
  };
  /** 回答の入ったカードを 1 枚選んでいるとき、全文を読める。 */
  readable: { card: GraphCard; number: number } | null;
  /** 右（狭い幅では「PRD」のタブ）に置く、みんなで直す PRD。 */
  prd: ReactNode;
  backHref: string;
  /** スマホ縦はキャンバスの代わりに一覧にする。 */
  phone: boolean;
  /** 広い幅では、キャンバスと PRD を左右に並べる。 */
  wide: boolean;
};

/** 成果から PRD を組み立てる画面。左にカードのキャンバス、右に PRD を置く。 */
export function OutcomeGraphView({
  graph,
  loadFailed,
  onRetry,
  selected,
  path,
  labelOf,
  onSelect,
  onMove,
  merging,
  onToggleMerge,
  composer,
  readable,
  prd,
  backHref,
  phone,
  wide,
}: OutcomeGraphViewProps) {
  const t = useTranslations("app.outcomeGraph");
  const [tab, setTab] = useState<"cards" | "prd">("cards");
  const [reading, setReading] = useState(false);
  const composerPanel = graph ? (
    <GraphComposer
      key={selected.join(",")}
      from={composer.from}
      mode={composer.mode}
      merging={merging}
      onToggleMerge={onToggleMerge}
      onPlace={composer.onPlace}
      placing={composer.placing}
      error={composer.error}
      onReadAll={readable ? () => setReading(true) : undefined}
    />
  ) : null;
  const cardsPanel = !graph ? (
    <div className="p-6">
      {loadFailed ? (
        <div className="space-y-2 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text">
          <p role="alert">{t("loadError")}</p>
          <Button variant="secondary" onClick={onRetry}>
            {t("retry")}
          </Button>
        </div>
      ) : (
        <p role="status" className="text-muted-foreground">
          {t("loading")}
        </p>
      )}
    </div>
  ) : phone ? (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto bg-canvas p-4">
        <GraphCardList
          graph={graph}
          selected={selected}
          path={path}
          labelOf={labelOf}
          onSelect={(id) => onSelect(id, merging)}
        />
      </div>
      <div className="max-h-[55dvh] overflow-y-auto border-t border-border bg-background p-3">
        {composerPanel}
      </div>
    </div>
  ) : (
    <>
      <OutcomeGraphCanvas
        graph={graph}
        selected={selected}
        path={path}
        onSelect={(id, add) => onSelect(id, add || merging)}
        onMove={onMove}
      />
      <div className="absolute right-4 bottom-4 w-[min(32rem,calc(100%-6rem))]">
        {composerPanel}
      </div>
    </>
  );
  const header = (tabs: ReactNode) => (
    <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
      <Button asChild variant="ghost" size="sm">
        <a href={backHref}>
          <ArrowLeft aria-hidden="true" />
          {t("back")}
        </a>
      </Button>
      <h1 className="text-base font-bold">{t("title")}</h1>
      {tabs}
    </header>
  );
  return (
    <>
      {wide ? (
        <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
          {header(null)}
          <div className="flex min-h-0 flex-1">
            <main className="relative min-h-0 min-w-0 flex-1">
              {cardsPanel}
            </main>
            <aside
              aria-label={t("prd")}
              className="min-h-0 w-[440px] shrink-0 overflow-y-auto border-l border-border bg-background px-4 pb-10"
            >
              {prd}
            </aside>
          </div>
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value === "prd" ? "prd" : "cards")}
          className="flex min-h-0 flex-1 flex-col gap-0 bg-background text-foreground"
        >
          {header(
            <TabsList aria-label={t("title")} className="ml-auto">
              <TabsTrigger value="cards" className="min-h-9 px-4">
                {t("cards")}
              </TabsTrigger>
              <TabsTrigger value="prd" className="min-h-9 px-4">
                {t("prd")}
              </TabsTrigger>
            </TabsList>,
          )}
          <TabsContent value="cards" className="relative min-h-0 flex-1">
            {cardsPanel}
          </TabsContent>
          <TabsContent
            value="prd"
            className="min-h-0 flex-1 overflow-y-auto px-4 pb-10"
          >
            {prd}
          </TabsContent>
        </Tabs>
      )}
      <Dialog open={reading && readable !== null} onOpenChange={setReading}>
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
        >
          <DialogHeader>
            <DialogTitle>
              {readable ? t("number", { n: readable.number }) : ""}
            </DialogTitle>
          </DialogHeader>
          {readable ? (
            <div className="space-y-4">
              <p className="whitespace-pre-line text-base font-semibold leading-7">
                {readable.card.instruction}
              </p>
              {readable.card.answer ? (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {readable.card.answer.model
                      ? t("model", { model: readable.card.answer.model })
                      : t("answer")}
                  </p>
                  <p className="whitespace-pre-line rounded-lg bg-secondary px-3 py-2 text-base leading-7">
                    {readable.card.answer.body}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

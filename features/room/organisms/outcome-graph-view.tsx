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
import type {
  GraphCard,
  GraphCardKind,
  GraphResponse,
} from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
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
    onPlace: (kind: GraphCardKind, instruction: string) => Promise<boolean>;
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
  const showCards = wide || tab === "cards";
  const showPrd = wide || tab === "prd";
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
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
        <Button asChild variant="ghost" size="sm">
          <a href={backHref}>
            <ArrowLeft aria-hidden="true" />
            {t("back")}
          </a>
        </Button>
        <h1 className="text-base font-bold">{t("title")}</h1>
        {wide ? null : (
          <div
            role="tablist"
            aria-label={t("title")}
            className="ml-auto inline-flex rounded-lg bg-secondary p-1"
          >
            {(["cards", "prd"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={tab === option}
                onClick={() => setTab(option)}
                className={cn(
                  "min-h-9 rounded-md px-4 text-sm",
                  tab === option
                    ? "bg-card font-semibold shadow-tool"
                    : "text-muted-foreground",
                )}
              >
                {t(option)}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="flex min-h-0 flex-1">
        {showCards ? (
          <main className="relative min-h-0 min-w-0 flex-1">
            {!graph ? (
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
                <p className="pointer-events-none absolute top-3 left-3 rounded-full bg-card/90 px-3 py-1 text-xs text-muted-foreground shadow-tool">
                  {t("path")}
                </p>
                <div className="absolute right-4 bottom-4 w-[min(32rem,calc(100%-6rem))]">
                  {composerPanel}
                </div>
              </>
            )}
          </main>
        ) : null}
        {showPrd ? (
          <aside
            aria-label={t("prd")}
            className={cn(
              "min-h-0 overflow-y-auto bg-background px-4 pb-10",
              wide ? "w-[440px] shrink-0 border-l border-border" : "flex-1",
            )}
          >
            {prd}
          </aside>
        ) : null}
      </div>
      <Dialog open={reading && readable !== null} onOpenChange={setReading}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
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
    </div>
  );
}

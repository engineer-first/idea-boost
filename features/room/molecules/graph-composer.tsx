"use client";

import { ExternalLink, GitMerge, Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import { ToggleGroup } from "radix-ui";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { GraphPlaceKind } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import type { GraphComposerMode } from "../logic/graph-composer-mode";

export type { GraphComposerMode };

/**
 * 選んだカードの先に書く欄。選んだのが回答待ちの指示なら、書く代わりに実行する入口や待っていることを出す。
 * 合流させるときは、ほかのカードも選んでから書く。
 */
export function GraphComposer({
  from,
  mode,
  merging,
  onToggleMerge,
  onPlace,
  placing,
  error,
  onReadAll,
  className,
  chips,
  focusKey = 0,
  placedRunUrl,
  onRun,
}: {
  /** 「#2・#3 の先に書く」のように、どこから続けるか。書けないときは選んだカードの番号。 */
  from: string;
  mode: GraphComposerMode;
  merging: boolean;
  onToggleMerge: () => void;
  /** 置けたら true。入力欄を空に戻す。 */
  onPlace: (kind: GraphPlaceKind, instruction: string) => Promise<boolean>;
  placing: boolean;
  error: string | null;
  onReadAll?: () => void;
  className?: string;
  /** 選んだ物の札（続きのキャンバス）。渡すと見出しの文は読み上げにだけ残す。 */
  chips?: ReactNode;
  /** 変わると入力欄へ移る（キーボードで選んだとき）。 */
  focusKey?: number;
  /** 選んだままで置いたカードを、自分の Claude で実行する入口。 */
  placedRunUrl?: string;
  /** 「自分の Claude で実行」を押した。置いた直後の入口（placed）か、選んだ回答待ちのカード（card）か。 */
  onRun?: (from: "placed" | "card") => void;
}) {
  const t = useTranslations("app.outcomeGraph");
  const headingId = useId();
  const fieldId = useId();
  const [kind, setKind] = useState<GraphPlaceKind>("prompt");
  const [text, setText] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusKey > 0) fieldRef.current?.focus({ preventScroll: true });
  }, [focusKey]);
  const ready = text.trim() !== "" && !placing;
  async function submit() {
    if (!ready) return;
    if (await onPlace(kind, text.trim())) setText("");
  }
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "space-y-3 rounded-xl bg-card p-4 text-card-foreground shadow-tool",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId} className={chips ? "sr-only" : "text-sm font-bold"}>
          {from}
        </h2>
        {chips ? <div className="min-w-0 flex-1">{chips}</div> : null}
        <div className="ml-auto flex items-center gap-2">
          {onReadAll ? (
            <Button variant="ghost" size="sm" onClick={onReadAll}>
              {t("readAll")}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            aria-pressed={merging}
            onClick={onToggleMerge}
            className={cn(merging && "bg-primary-soft text-primary-strong")}
          >
            <GitMerge aria-hidden="true" />
            {t("merge")}
          </Button>
        </div>
      </div>
      {merging ? (
        <p className="text-sm text-muted-foreground">{t("mergeHint")}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
      {mode.kind === "compose" ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <ToggleGroup.Root
            type="single"
            value={kind}
            onValueChange={(value) => {
              if (value === "prompt" || value === "note") setKind(value);
            }}
            aria-label={t("kind")}
            className="inline-flex rounded-lg bg-secondary p-1"
          >
            {(["prompt", "note"] as const).map((option) => (
              <ToggleGroup.Item
                key={option}
                value={option}
                className={cn(
                  "min-h-9 rounded-md px-3 text-sm text-muted-foreground",
                  "data-[state=on]:bg-card data-[state=on]:font-semibold data-[state=on]:text-foreground",
                )}
              >
                {t(`kinds.${option}`)}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
          <label htmlFor={fieldId} className="sr-only">
            {t(`field.${kind}`)}
          </label>
          <textarea
            ref={fieldRef}
            id={fieldId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void submit();
              }
            }}
            rows={3}
            maxLength={4000}
            placeholder={t(`field.${kind}`)}
            className="w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base leading-7"
          />
          <div className="flex items-center justify-end gap-3">
            {placedRunUrl ? (
              <Button asChild variant="secondary" className="min-h-11">
                <a
                  href={placedRunUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onRun?.("placed")}
                >
                  {t("run")}
                  <ExternalLink aria-hidden="true" />
                </a>
              </Button>
            ) : null}
            <Button type="submit" disabled={!ready} className="min-h-11">
              {t("place")}
            </Button>
          </div>
        </form>
      ) : mode.kind === "run" ? (
        <div className="space-y-2">
          <Button asChild className="min-h-11">
            <a
              href={mode.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRun?.("card")}
            >
              {t("run")}
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">{t("runHint")}</p>
        </div>
      ) : mode.kind === "signIn" ? (
        <form action={mode.onSignIn}>
          <Button type="submit" className="min-h-11">
            {t("signIn")}
          </Button>
        </form>
      ) : mode.kind === "waitingOthers" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Hourglass aria-hidden="true" className="size-4" />
          {t("waitingOthers")}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t("cannotContinue")}</p>
      )}
    </section>
  );
}

"use client";

import { ExternalLink, GitMerge, Hourglass } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { GraphCardKind } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";

/** 選んだカードで、次にできること。 */
export type GraphComposerMode =
  | { kind: "compose" }
  | { kind: "run"; url: string }
  | { kind: "signIn"; onSignIn: () => Promise<void> }
  | { kind: "waitingOthers" }
  | { kind: "blocked" };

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
}: {
  /** 「#2・#3 の先に書く」のように、どこから続けるか。書けないときは選んだカードの番号。 */
  from: string;
  mode: GraphComposerMode;
  merging: boolean;
  onToggleMerge: () => void;
  /** 置けたら true。入力欄を空に戻す。 */
  onPlace: (kind: GraphCardKind, instruction: string) => Promise<boolean>;
  placing: boolean;
  error: string | null;
  onReadAll?: () => void;
  className?: string;
}) {
  const t = useTranslations("app.outcomeGraph");
  const headingId = useId();
  const fieldId = useId();
  const [kind, setKind] = useState<GraphCardKind>("prompt");
  const [text, setText] = useState("");
  const ready = text.trim() !== "" && !placing;
  async function submit() {
    if (!ready) return;
    if (await onPlace(kind, text.trim())) setText("");
  }
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "space-y-3 rounded-2xl bg-card p-4 text-card-foreground shadow-tool",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId} className="text-sm font-bold">
          {from}
        </h2>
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
      {mode.kind === "compose" ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div
            role="radiogroup"
            aria-label={t("kind")}
            className="inline-flex rounded-lg bg-secondary p-1"
          >
            {(["prompt", "note"] as const).map((option) => (
              // biome-ignore lint/a11y/useSemanticElements: 見た目を切り替えの帯にそろえるため、ボタンに radio の役割を持たせる。
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={kind === option}
                onClick={() => setKind(option)}
                className={cn(
                  "min-h-9 rounded-md px-3 text-sm",
                  kind === option
                    ? "bg-card font-semibold shadow-tool"
                    : "text-muted-foreground",
                )}
              >
                {t(`kinds.${option}`)}
              </button>
            ))}
          </div>
          <label htmlFor={fieldId} className="sr-only">
            {t(`field.${kind}`)}
          </label>
          <textarea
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
            {error ? (
              <p role="alert" className="mr-auto text-sm text-danger-text">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={!ready} className="min-h-11">
              {t("place")}
            </Button>
          </div>
        </form>
      ) : mode.kind === "run" ? (
        <div className="space-y-2">
          <Button asChild className="min-h-11">
            <a href={mode.url} target="_blank" rel="noopener noreferrer">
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

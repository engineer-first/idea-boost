"use client";

import {
  ArrowUp,
  ExternalLink,
  Hourglass,
  PencilLine,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { GraphPlaceKind } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import type { GraphComposerMode } from "../logic/graph-composer-mode";

export type BoardAskBubbleProps = {
  /** 「#2・夜も使いたい の先に書く」のように、何から続けるか。読み上げの説明にだけ使う。 */
  from: string;
  /** AI に渡す物の数。 */
  count: number;
  mode: GraphComposerMode;
  /** 置けたら true。入力欄を空に戻す。 */
  onPlace: (kind: GraphPlaceKind, instruction: string) => Promise<boolean>;
  placing: boolean;
  error: string | null;
  /** 選んだ物の札（× で外す）。 */
  chips?: ReactNode;
  onReadAll?: () => void;
  /** 変わると入力欄へ移る（キーボードで選んだとき）。 */
  focusKey?: number;
  /** 置いたカードを、自分の Claude で実行する入口。 */
  placedRunUrl?: string;
  /** 「自分の Claude で実行」を押した。置いた直後の入口（placed）か、選んだ回答待ちのカード（card）か。 */
  onRun?: (from: "placed" | "card") => void;
  className?: string;
};

/**
 * 続きのキャンバスで、選んだ物の横に出す「AI に頼む」吹き出し。
 * 送ると、吹き出しのあった所（選んだ物の右）に頼んだカードが置かれる。
 * ほかの物を足すのは盤面で Shift を押しながら選ぶ（合流のボタンは置かない）。
 * 自分で書くだけなら「メモで置く」で文脈のカードにする。
 */
export function BoardAskBubble({
  from,
  count,
  mode,
  onPlace,
  placing,
  error,
  chips,
  onReadAll,
  focusKey = 0,
  placedRunUrl,
  onRun,
  className,
}: BoardAskBubbleProps) {
  const t = useTranslations("app.boardAsk");
  const tg = useTranslations("app.outcomeGraph");
  const headingId = useId();
  const fromId = useId();
  const fieldId = useId();
  const [text, setText] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusKey > 0) fieldRef.current?.focus({ preventScroll: true });
  }, [focusKey]);
  const ready = text.trim() !== "" && !placing;
  async function submit(kind: GraphPlaceKind) {
    if (!ready) return;
    if (await onPlace(kind, text.trim())) setText("");
  }
  return (
    <section
      aria-labelledby={headingId}
      aria-describedby={fromId}
      data-testid="board-ask-bubble"
      className={cn(
        "w-80 space-y-2 rounded-2xl bg-card p-3 text-card-foreground shadow-tool",
        className,
      )}
    >
      <div className="flex items-center gap-1.5">
        <Sparkles aria-hidden="true" className="size-4 text-ai" />
        <h2 id={headingId} className="text-sm font-bold text-ai">
          {t("bubble")}
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {t("count", { count })}
        </span>
        {onReadAll ? (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={onReadAll}
          >
            {tg("readAll")}
          </Button>
        ) : null}
      </div>
      <p id={fromId} className="sr-only">
        {from}
      </p>
      <p className="sr-only">{t("addHint")}</p>
      {chips}
      {error ? (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
      {mode.kind === "compose" ? (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit("prompt");
          }}
        >
          <label htmlFor={fieldId} className="sr-only">
            {tg("field.prompt")}
          </label>
          <textarea
            ref={fieldRef}
            id={fieldId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                void submit("prompt");
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder={tg("field.prompt")}
            className="w-full resize-none rounded-lg bg-secondary px-3 py-2 text-base leading-6 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!ready}
              onClick={() => void submit("note")}
            >
              <PencilLine aria-hidden="true" />
              {t("memo")}
            </Button>
            <Button
              type="submit"
              size="icon-sm"
              aria-label={t("send")}
              disabled={!ready}
              // DESIGN.md の AI の操作（`ai`・`button-ai`）。
              className="ml-auto rounded-full bg-linear-to-r from-ai to-primary text-primary-foreground hover:brightness-90 disabled:bg-none"
            >
              <ArrowUp aria-hidden="true" />
            </Button>
          </div>
          {/* 文言が長いので「メモで置く」・送信とは段を分け、送信を枠の外へ押し出さない。 */}
          {placedRunUrl ? (
            <Button asChild variant="secondary" size="sm">
              <a
                href={placedRunUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onRun?.("placed")}
              >
                {tg("run")}
                <ExternalLink aria-hidden="true" />
              </a>
            </Button>
          ) : null}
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
              {tg("run")}
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
          <p className="text-sm text-muted-foreground">{tg("runHint")}</p>
        </div>
      ) : mode.kind === "signIn" ? (
        <form action={mode.onSignIn}>
          <Button type="submit" className="min-h-11">
            {tg("signIn")}
          </Button>
        </form>
      ) : mode.kind === "waitingOthers" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Hourglass aria-hidden="true" className="size-4" />
          {tg("waitingOthers")}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{tg("cannotContinue")}</p>
      )}
    </section>
  );
}

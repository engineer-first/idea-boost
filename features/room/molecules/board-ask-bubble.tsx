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
import type { GraphComposerMode } from "../logic/graph-composer-mode";
import { useKeyboardLift } from "../logic/use-keyboard-inset";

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
  /** 選んだ物の札（× で外す）。無ければ数だけを出す。 */
  chips?: ReactNode;
  onReadAll?: () => void;
  /** 変わると入力欄へ移る（キーボードで選んだとき）。 */
  focusKey?: number;
  /** 置いたカードを、自分の Claude で実行する入口。 */
  placedRunUrl?: string;
  /** 「自分の Claude で実行」を押した。置いた直後の入口（placed）か、選んだ回答待ちのカード（card）か。 */
  onRun?: (from: "placed" | "card") => void;
  /** 回答をもらうのにログインが要る人だけに出す、ログインの入口。 */
  onGuestSignIn?: () => void;
};

/**
 * 続きのキャンバスで物を選んでいる間、下の中央の書く欄と同じ場所に出す「AI に頼む」欄。
 * 選び直しても送っても場所を変えない。送ると、選んだ物の右に頼んだカードが置かれる。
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
  onGuestSignIn,
}: BoardAskBubbleProps) {
  const t = useTranslations("app.boardAsk");
  const tg = useTranslations("app.outcomeGraph");
  const headingId = useId();
  const fromId = useId();
  const fieldId = useId();
  const [text, setText] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  // スマホで書いている間は、キーボードのすぐ上へ持ち上げる。
  const [writing, setWriting] = useState(false);
  const lift = useKeyboardLift(sectionRef, writing);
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
      ref={sectionRef}
      onFocus={() => setWriting(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setWriting(false);
      }}
      style={lift > 0 ? { transform: `translateY(${-lift}px)` } : undefined}
      aria-labelledby={headingId}
      aria-describedby={fromId}
      data-testid="board-ask-bubble"
      className="@container w-full space-y-2 rounded-2xl bg-card p-3 text-card-foreground shadow-tool"
    >
      <div className="flex items-center gap-1.5">
        <Sparkles aria-hidden="true" className="size-4 shrink-0 text-ai" />
        <h2 id={headingId} className="shrink-0 text-sm font-bold text-ai">
          {t("bubble")}
        </h2>
        {chips ? (
          <div className="ml-1 min-w-0">{chips}</div>
        ) : (
          <span className="text-xs text-muted-foreground tabular-nums">
            {t("count", { count })}
          </span>
        )}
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
      {error ? (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
      {mode.kind === "compose" ? (
        <form
          // 狭い幅では書く所を横いっぱいの 1 段にし、操作はその下に並べる。
          className="flex flex-wrap items-end justify-end gap-2"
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
            rows={1}
            maxLength={4000}
            placeholder={tg("field.prompt")}
            className="field-sizing-content max-h-40 w-full resize-none rounded-lg bg-secondary px-3 py-2 text-base leading-6 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring @md:w-auto @md:min-w-40 @md:flex-1"
          />
          {/* 送るボタンの場所が変わらないよう、その左に足す。入りきらない幅では段を分ける。 */}
          {placedRunUrl ? (
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="h-10 text-sm"
            >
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
          <div className="flex h-10 shrink-0 items-center gap-2">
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
          {onGuestSignIn ? (
            <p className="flex w-full items-center gap-1 text-sm">
              {t("guestLead")}
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 font-bold"
                onClick={onGuestSignIn}
              >
                {t("guestSignIn")}
              </Button>
            </p>
          ) : null}
        </form>
      ) : mode.kind === "run" ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
          <p className="w-full text-sm text-muted-foreground @md:w-auto @md:flex-1">
            {tg("runHint")}
          </p>
          <CancelAsk onCancel={mode.onCancel} />
        </div>
      ) : mode.kind === "signIn" ? (
        <form action={mode.onSignIn}>
          <Button type="submit" className="min-h-11">
            {tg("signIn")}
          </Button>
        </form>
      ) : mode.kind === "ask" ? (
        <Button className="min-h-11" onClick={mode.onAsk}>
          {tg("askListening")}
        </Button>
      ) : mode.kind === "waitingOthers" || mode.kind === "asked" ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Hourglass aria-hidden="true" className="size-4" />
          <p role="status">
            {mode.kind === "asked" ? tg("asked") : tg("waitingOthers")}
          </p>
          {mode.kind === "asked" ? (
            <CancelAsk onCancel={mode.onCancel} />
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{tg("cannotContinue")}</p>
      )}
    </section>
  );
}

/** まだ AI が受け取っていない依頼をやめる。 */
function CancelAsk({ onCancel }: { onCancel?: () => void }) {
  const t = useTranslations("app.touchScreen.ai");
  return onCancel ? (
    <Button variant="ghost" className="min-h-11" onClick={onCancel}>
      {t("cancel")}
    </Button>
  ) : null;
}

"use client";

import { ImagePlus, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { GRAPH_MOCKUP_LIKED_MAX } from "@/contracts/outcome-graph";
import type { AiHandoffDelivery, AiHandoffService } from "../logic/ai-handoff";
import { AiHandoffLinks, type AiHandoffStatus } from "./ai-handoff-links";

/** 取り込んだ 1 画面。 */
export type MockupCardItem = {
  id: string;
  title: string;
  summary: string;
  /** 縮小画像の場所。画像の無い画面は null。 */
  imageUrl: string | null;
  liked: string;
};

export type OutcomeMockupViewProps = {
  screens: readonly MockupCardItem[];
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  /** 取り込みの最中。 */
  importing: boolean;
  importError: string | null;
  /** 入れ終えた画面の数。 */
  imported: number | null;
  /** Stitch に渡す依頼文。決めた内容を読む前は null。 */
  stitchPrompt: string | null;
  stitchStatus: AiHandoffStatus;
  onStitch: (service: AiHandoffService, delivery: AiHandoffDelivery) => void;
  onFiles: (files: readonly File[]) => void;
  onCode: (code: string) => void;
  onLiked: (id: string, liked: string) => void;
};

/**
 * 成果画面の ② モックアップを作る段。Stitch へ依頼文入りで移り、できた画面（.zip・コード・画像）を入れる。
 * 入れた画面は、キャンバスで AI に渡す文脈のカードになる。
 */
export function OutcomeMockupView({
  screens,
  loading,
  loadError,
  onRetry,
  importing,
  importError,
  imported,
  stitchPrompt,
  stitchStatus,
  onStitch,
  onFiles,
  onCode,
  onLiked,
}: OutcomeMockupViewProps) {
  const t = useTranslations("app.outcomeMockup");
  const headingId = useId();
  const fileId = useId();
  const [code, setCode] = useState("");
  return (
    <section aria-labelledby={headingId} className="mt-8 space-y-4">
      <div>
        <h2 id={headingId} className="text-lg font-bold">
          {t("title")}
        </h2>
        <p className="mt-1 text-base leading-7">{t("lead")}</p>
      </div>
      {stitchPrompt ? (
        <AiHandoffLinks
          prompt={stitchPrompt}
          services={["stitch"]}
          status={stitchStatus}
          onOpen={onStitch}
        />
      ) : null}
      <div className="space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor={fileId}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-4 text-base font-semibold focus-within:ring-2 focus-within:ring-ring"
          >
            {importing ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <ImagePlus aria-hidden="true" className="size-4" />
            )}
            {t("import")}
            <input
              id={fileId}
              type="file"
              accept=".zip,application/zip,image/png,image/jpeg,image/webp"
              multiple
              disabled={importing}
              className="sr-only"
              onChange={(event) => {
                const files = [...(event.currentTarget.files ?? [])];
                event.currentTarget.value = "";
                if (files.length > 0) onFiles(files);
              }}
            />
          </label>
          <span className="text-sm text-muted-foreground">{t("formats")}</span>
        </div>
        <details>
          <summary className="cursor-pointer py-1 text-base font-semibold">
            {t("paste")}
          </summary>
          <div className="mt-2 space-y-2">
            <textarea
              aria-label={t("codeLabel")}
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={t("codePlaceholder")}
              className="h-32 w-full rounded-md border border-input bg-background p-3 font-mono text-sm"
            />
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={importing || code.trim() === ""}
              onClick={() => {
                onCode(code);
                setCode("");
              }}
            >
              {t("fromCode")}
            </Button>
          </div>
        </details>
        <p className="text-sm text-muted-foreground">{t("privacy")}</p>
        <div aria-live="polite">
          {importing ? <p className="text-base">{t("importing")}</p> : null}
          {imported !== null && !importing ? (
            <p role="status" className="text-base">
              {t("imported", { count: imported })}
            </p>
          ) : null}
        </div>
        {importError ? (
          <p role="alert" className="text-base text-danger-text">
            {importError}
          </p>
        ) : null}
      </div>
      {loadError ? (
        <div className="space-y-2 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger-text">
          <p role="alert">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onRetry}
          >
            {t("retry")}
          </Button>
        </div>
      ) : loading ? (
        <p className="text-base text-muted-foreground">{t("loading")}</p>
      ) : screens.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {screens.map((screen) => (
            <li key={screen.id}>
              <MockupCard screen={screen} onLiked={onLiked} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function MockupCard({
  screen,
  onLiked,
}: {
  screen: MockupCardItem;
  onLiked: (id: string, liked: string) => void;
}) {
  const t = useTranslations("app.outcomeMockup");
  const titleId = useId();
  const [liked, setLiked] = useState(screen.liked);
  // ほかの人が書き換えたら、書いていない間だけ取り込む。欄を離れただけでは書いた文を戻さない。
  const editing = useRef(false);
  // 最初に描いた値は state の初期値で済んでいる。描いた直後（効果が走る前）に打ち始めても
  // 打った文を初期値で戻さないよう、届いた値が変わったときだけ取り込む。
  const received = useRef(screen.liked);
  useEffect(() => {
    if (received.current === screen.liked) return;
    received.current = screen.liked;
    if (!editing.current) setLiked(screen.liked);
  }, [screen.liked]);
  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card"
    >
      {screen.imageUrl ? (
        <img
          src={screen.imageUrl}
          alt={t("imageAlt", { title: screen.title })}
          loading="lazy"
          className="h-64 w-full border-b border-border bg-muted object-cover object-top"
        />
      ) : null}
      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 id={titleId} className="text-base font-bold">
          {screen.title}
        </h3>
        {screen.summary ? (
          <details>
            <summary className="cursor-pointer text-sm text-muted-foreground">
              {t("summary")}
            </summary>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
              {screen.summary}
            </p>
          </details>
        ) : null}
        <label className="mt-auto block space-y-1">
          <span className="text-sm font-semibold">{t("liked")}</span>
          <textarea
            aria-label={t("likedLabel", { title: screen.title })}
            value={liked}
            maxLength={GRAPH_MOCKUP_LIKED_MAX}
            placeholder={t("likedPlaceholder")}
            onFocus={() => {
              editing.current = true;
            }}
            onChange={(event) => setLiked(event.target.value)}
            onBlur={() => {
              editing.current = false;
              if (liked.trim() !== screen.liked) onLiked(screen.id, liked);
            }}
            className="h-20 w-full rounded-md border border-input bg-background p-2 text-base"
          />
        </label>
      </div>
    </article>
  );
}

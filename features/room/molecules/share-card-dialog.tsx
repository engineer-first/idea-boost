"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import type { RoomOutcome } from "../logic/outcome-text";
import {
  createShareCardPng,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  type ShareCardEntry,
} from "../logic/share-card-png";

/** カードに載せられる項目。並びはカード上の並び（アイデアを先頭）。 */
const SHARE_CARD_ITEMS = ["idea", "hmw", "issue"] as const;
type ShareCardItem = (typeof SHARE_CARD_ITEMS)[number];

type ShareCardDialogProps = {
  outcome: RoomOutcome;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 閉じ終えた時に呼ぶ。渡すと既定のフォーカス戻しを止め、呼び出し側が戻し先を決める。 */
  onClosed?: () => void;
};

type Feedback =
  | "copied"
  | "copyFailed"
  | "saveStarted"
  | "imageFailed"
  | "shareFailed"
  | null;

function localDate(now: Date): string {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

/**
 * ルームの成果を SNS・チャットへ紹介するカードを作るダイアログ。
 *
 * 既定ではルームの中身を何も載せず、本人が選んだ項目だけを載せる。
 * 画像は端末の中で作り、サーバーへは何も公開しない。
 */
export function ShareCardDialog({
  outcome,
  open,
  onOpenChange,
  onClosed,
}: ShareCardDialogProps) {
  const t = useTranslations("app.shareCard");
  const tOutcome = useTranslations("app.roomOutcome");
  const locale = useLocale() === "en" ? "en" : "ja";
  const id = useId();
  const [selected, setSelected] = useState<ReadonlySet<ShareCardItem>>(
    () => new Set(),
  );
  const [preview, setPreview] = useState<{
    key: string;
    blob: Blob;
    url: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  // 作れなかった画像の内容。メッセージが別の操作で消えても、同じ内容の間は押せないままにする。
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const mounted = useRef(true);
  const previewUrlRef = useRef<string | null>(null);

  const labels: Record<ShareCardItem, string> = {
    idea: tOutcome("adoptedIdea"),
    hmw: tOutcome("question"),
    issue: tOutcome("issue"),
  };
  // 決めていない課題・問い（フリーボードから決めた部屋）は、載せる項目に出さない。
  const items = SHARE_CARD_ITEMS.filter((item) => outcome[item] !== null);
  const entries: ShareCardEntry[] = items.flatMap((item) => {
    const text = outcome[item];
    return selected.has(item) && text !== null
      ? [{ label: labels[item], text }]
      : [];
  });
  const content = {
    headline: t("headline"),
    tagline: t("tagline"),
    entries,
  };
  const contentKey = JSON.stringify(content);
  const [link, setLink] = useState("");
  const postText = t("post", { url: link });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    // サーバー描画と食い違わないよう、端末の情報は表示後に読む。
    const path = locale === "en" ? "/en" : "/";
    setLink(`${window.location.origin}${path}?ref=card`);
    const probe = new File([""], "card.png", { type: "image/png" });
    setCanShareFiles(
      typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [probe] }),
    );
  }, [locale]);

  // 選んだ項目が変わるたびに、実際に保存・共有する画像でプレビューを作り直す。
  // 新しい画像ができるまでは前の画像を出したままにし、差し替えた時に前の URL を捨てる。
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    createShareCardPng(JSON.parse(contentKey))
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = url;
        setPreview({ key: contentKey, blob, url });
      })
      .catch((error: unknown) => {
        console.error("[共有カード生成失敗]", error);
        if (cancelled) return;
        setFailedKey(contentKey);
        setFeedback("imageFailed");
      });
    return () => {
      cancelled = true;
    };
  }, [open, contentKey]);

  function toggle(item: ShareCardItem, checked: boolean) {
    setFeedback(null);
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(item);
      else next.delete(item);
      return next;
    });
  }

  async function copyPost() {
    setFeedback(null);
    try {
      await navigator.clipboard.writeText(postText);
      void captureAnalyticsEvent("outcome_shared", { via: "copy" });
      if (mounted.current) setFeedback("copied");
    } catch {
      if (mounted.current) setFeedback("copyFailed");
    }
  }

  // 保存・共有は、いま見えているプレビューと同じ画像を使う。共有シートは
  // 押した操作の中で直接開く必要があるため、押してから画像を作らない。
  const ready = preview?.key === contentKey ? preview : null;
  // 作り直しの一瞬は見た目を変えず（押されたら何もしない）、作れなかったときだけ押せない形にする。
  const previewFailed = !ready && failedKey === contentKey;

  function saveImage() {
    if (!ready) return;
    setFeedback(null);
    let objectUrl: string | undefined;
    const anchor = document.createElement("a");
    try {
      objectUrl = URL.createObjectURL(ready.blob);
      anchor.href = objectUrl;
      anchor.download = `idea-boost-share-${localDate(new Date())}.png`;
      document.body.append(anchor);
      anchor.click();
      setFeedback("saveStarted");
      void captureAnalyticsEvent("outcome_shared", { via: "image" });
    } catch (error) {
      console.error("[共有カード保存失敗]", error);
      setFeedback("imageFailed");
    } finally {
      anchor.remove();
      if (objectUrl) {
        const url = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    }
  }

  async function share() {
    if (!ready) return;
    setFeedback(null);
    const file = new File(
      [ready.blob],
      `idea-boost-share-${localDate(new Date())}.png`,
      { type: "image/png" },
    );
    try {
      await navigator.share({ files: [file], text: postText });
      // 共有シートで送り先を選んで閉じたときだけ数える（取り消しは数えない）。
      void captureAnalyticsEvent("outcome_shared", { via: "share" });
      // 共有の完了は相手への配達を保証しないため成功通知は出さない。
    } catch (error) {
      if (
        mounted.current &&
        !(error instanceof DOMException && error.name === "AbortError")
      ) {
        setFeedback("shareFailed");
      }
    }
  }

  const failed =
    feedback === "copyFailed" ||
    feedback === "imageFailed" ||
    feedback === "shareFailed";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          if (onClosed) {
            event.preventDefault();
            onClosed();
          }
        }}
        className="max-w-4xl max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">{t("title")}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
          <fieldset className="grid content-start gap-3">
            <legend className="mb-3 text-base font-bold">{t("items")}</legend>
            {items.map((item) => (
              <label
                key={item}
                className="flex min-h-11 cursor-pointer items-center gap-3 text-base"
              >
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={selected.has(item)}
                  onChange={(event) => toggle(item, event.target.checked)}
                />
                {labels[item]}
              </label>
            ))}
            <p className="text-sm leading-6 text-muted-foreground">
              {t("itemsNote")}
            </p>
          </fieldset>
          <div className="grid min-w-0 content-start gap-4">
            <div className="grid gap-2">
              <p className="text-base font-bold">{t("preview")}</p>
              <div
                className="overflow-hidden rounded-xl border border-border bg-muted"
                style={{
                  aspectRatio: `${SHARE_CARD_WIDTH} / ${SHARE_CARD_HEIGHT}`,
                }}
                aria-busy={ready === null}
              >
                {preview ? (
                  // biome-ignore lint/performance/noImgElement: 端末の中で作った blob の画像は next/image で最適化できない
                  <img
                    src={preview.url}
                    alt={t("previewAlt")}
                    width={SHARE_CARD_WIDTH}
                    height={SHARE_CARD_HEIGHT}
                    className="block h-full w-full"
                  />
                ) : null}
              </div>
            </div>
            <div className="grid gap-2">
              <label htmlFor={`${id}-post`} className="text-base font-bold">
                {t("postText")}
              </label>
              {/* スマホ縦では本文が折り返してリンクが3行目以降になるため、行数を固定せず
                  投稿文の全行に高さを合わせる。対応しないブラウザは rows の2行のまま。 */}
              <textarea
                id={`${id}-post`}
                readOnly
                rows={2}
                value={postText}
                className="w-full resize-none field-sizing-content rounded-lg border border-border bg-card p-3 text-base leading-6"
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
          </div>
        </div>
        {feedback ? (
          <p
            role={failed ? "alert" : "status"}
            className={failed ? "text-base text-destructive" : "text-base"}
          >
            {t(feedback)}
          </p>
        ) : null}
        <div
          className={`grid gap-3 ${canShareFiles ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
        >
          <Button
            type="button"
            variant="outline"
            className="min-h-12"
            onClick={() => void copyPost()}
          >
            {t("copyPost")}
          </Button>
          <Button
            type="button"
            variant={canShareFiles ? "outline" : "default"}
            className="min-h-12"
            aria-disabled={!ready}
            disabled={previewFailed}
            onClick={saveImage}
          >
            {t("saveImage")}
          </Button>
          {canShareFiles ? (
            <Button
              type="button"
              className="min-h-12"
              aria-disabled={!ready}
              disabled={previewFailed}
              onClick={() => void share()}
            >
              {t("share")}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

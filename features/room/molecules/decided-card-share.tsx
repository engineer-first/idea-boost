"use client";

import { Check, Copy, Download, Share } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  canCopyImage,
  canUseShareSheet,
  copyImage,
  type DecidedCardShareTarget,
  decidedCardLink,
  downloadImage,
  xPostUrl,
} from "../logic/decided-card-share";

const FILE_NAME = "idea-boost-card.png";

type Feedback = "copied" | "paste" | "attach" | "failed" | null;

export type DecidedCardShareProps = {
  /** 外へ出す画像。作っている間は null、作れなかったら "failed"。 */
  image: Blob | "failed" | null;
  /** アイデアのカードも一緒に出すか。image はこの選び方の画像。 */
  withIdea: boolean;
  onWithIdeaChange: (withIdea: boolean) => void;
  /** 決めたカードを閉じて、盤面へ進む。 */
  onNext: () => void;
};

/** カードの画像の持ち出し。画像は端末の中で作り、公開のページは作らない。 */
export function DecidedCardShare({
  image: source,
  withIdea,
  onWithIdeaChange,
  onNext,
}: DecidedCardShareProps) {
  const t = useTranslations("app.decidedCard");
  const locale = useLocale();
  const image = source === "failed" ? null : source;
  const [result, setFeedback] = useState<Feedback>(null);
  const feedback = source === "failed" ? "failed" : result;
  const [sheet] = useState(canUseShareSheet);
  const [copyable] = useState(canCopyImage);
  // 続けて Enter を押しても投稿の画面が開かないよう、最初の位置は「次へ」にする。
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => nextRef.current?.focus({ preventScroll: true }), []);

  const pressed = (to: DecidedCardShareTarget) =>
    void captureAnalyticsEvent("decided_card_shared", {
      to,
      cards: withIdea ? "with-idea" : "certificate",
    });

  const openSheet = async () => {
    if (!image) return;
    pressed("sheet");
    try {
      await navigator.share({
        files: [new File([image], FILE_NAME, { type: "image/png" })],
        text: `${t("postText")}\n${decidedCardLink("share-sheet", locale)}`,
      });
    } catch (error) {
      // 取り消しは失敗ではない。開けなかったときは、画像だけでも手元に残す。
      if (error instanceof DOMException && error.name === "AbortError") return;
      downloadImage(image, FILE_NAME);
    }
  };
  const postToX = async () => {
    if (!image) return;
    pressed("x");
    // X の投稿画面には画像を渡せないので、先にコピーして貼れるようにする。
    const copied = await copyImage(image);
    if (!copied) downloadImage(image, FILE_NAME);
    setFeedback(copied ? "paste" : "attach");
    const opened = window.open(
      xPostUrl(t("postText"), decidedCardLink("x", locale)),
      "_blank",
    );
    if (opened) opened.opener = null;
  };
  const copy = async () => {
    if (!image) return;
    pressed("copy");
    setFeedback((await copyImage(image)) ? "copied" : "failed");
  };
  const save = () => {
    if (!image) return;
    pressed("save");
    downloadImage(image, FILE_NAME);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <fieldset className="flex rounded-full bg-background/50 p-1">
        <legend className="sr-only">{t("scope")}</legend>
        {[false, true].map((value) => (
          <label
            key={String(value)}
            className="relative flex h-11 cursor-pointer items-center rounded-full px-5 text-base text-muted-foreground transition-colors has-checked:bg-background has-checked:font-bold has-checked:text-foreground has-focus-visible:outline-3 has-focus-visible:outline-ring"
          >
            <input
              type="radio"
              name="decided-card-scope"
              className="absolute inset-0 cursor-pointer opacity-0"
              checked={withIdea === value}
              onChange={() => {
                // 前に選んでいたカードの「コピーしました」を残さない。
                setFeedback(null);
                onWithIdeaChange(value);
              }}
            />
            {t(value ? "withIdea" : "certificateOnly")}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {sheet ? (
            <Button
              type="button"
              size="lg"
              variant="ghost"
              className="h-12 rounded-full bg-background/70 px-5"
              disabled={source === "failed"}
              onClick={() => void openSheet()}
            >
              <Share aria-hidden="true" />
              {t("share")}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                size="lg"
                variant="ghost"
                className="h-12 rounded-full bg-background/70 px-5"
                disabled={source === "failed"}
                onClick={() => void postToX()}
              >
                {t("x")}
              </Button>
              {copyable ? (
                <Button
                  type="button"
                  size="lg"
                  variant="ghost"
                  className="h-12 rounded-full bg-background/70 px-5"
                  disabled={source === "failed"}
                  onClick={() => void copy()}
                >
                  {feedback === "copied" ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Copy aria-hidden="true" />
                  )}
                  {t(feedback === "copied" ? "copied" : "copy")}
                </Button>
              ) : null}
              <Button
                type="button"
                size="lg"
                variant="ghost"
                className="h-12 rounded-full bg-background/70 px-5"
                disabled={source === "failed"}
                onClick={save}
              >
                <Download aria-hidden="true" />
                {t("save")}
              </Button>
            </>
          )}
        </div>
        <Button
          ref={nextRef}
          type="button"
          size="lg"
          className="h-12 min-w-44 rounded-full px-6 font-bold"
          onClick={onNext}
        >
          {t("next")}
        </Button>
      </div>
      <p role="status" className="min-h-6 text-center text-base font-bold">
        {feedback !== null && feedback !== "copied" ? t(feedback) : null}
        {feedback === "copied" ? (
          <span className="sr-only">{t("copied")}</span>
        ) : null}
      </p>
    </div>
  );
}

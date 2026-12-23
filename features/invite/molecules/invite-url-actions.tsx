"use client";

import { CircleAlert, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { CopyInviteButton } from "./copy-invite-button";

export type InviteUrlActionsProps = {
  value: string;
  // チャットへそのまま貼れる招待文。渡すと「リンクをコピー」でリンク単独の代わりにこれをコピーする。
  message?: string;
  layout?: "stacked" | "inline";
};

export function InviteUrlActions({
  value,
  message,
  layout,
}: InviteUrlActionsProps) {
  // ルーム切替で前の共有・コピー結果を次の招待に持ち越さない。
  return (
    <InviteUrlActionsContent
      key={value}
      value={value}
      message={message}
      layout={layout}
    />
  );
}

function InviteUrlActionsContent({
  value,
  message,
  layout = "stacked",
}: InviteUrlActionsProps) {
  const t = useTranslations("app.inviteActions");
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    setSupported(typeof navigator.share === "function");
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const handleShare = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setFailed(false);
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    try {
      // ユーザー操作内で直接呼ぶ。ルーム内容や個人情報は受け取らずURLのみ。
      await navigator.share({ url: value });
      // 共有シートで送り先を選んだときだけ数える（取り消しは数えない）。URL は送らない。
      void captureAnalyticsEvent("invite_shared", { via: "share" });
      // APIの完了は相手への配達を保証しないため成功通知は出さない。
    } catch (error) {
      if (
        mountedRef.current &&
        !(error instanceof DOMException && error.name === "AbortError")
      ) {
        setFailed(true);
        timerRef.current = setTimeout(() => {
          setFailed(false);
          timerRef.current = null;
        }, 2000);
      }
    } finally {
      if (mountedRef.current) {
        pendingRef.current = false;
        setPending(false);
      }
    }
  };

  const ShareIcon = failed ? CircleAlert : Share2;
  return (
    <div
      className={
        layout === "inline"
          ? "flex w-full min-w-0 items-center gap-2"
          : "flex w-full min-w-0 flex-col items-end gap-1"
      }
    >
      {/* URLの全文は見せない。招待文があれば、リンクを含む招待文ごとコピーして1つのボタンで済ませる。 */}
      <CopyInviteButton
        value={message ?? value}
        itemLabel={t("link")}
        label={t("copyLink")}
        labelName={t("copyLinkName")}
        analyticsVia="link"
      />
      {supported ? (
        <>
          <Hint label={failed ? t("shareFailed") : t("openShareMenu")}>
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground"
              onClick={handleShare}
              disabled={pending}
              aria-busy={pending}
              aria-label={t("shareLink")}
              data-share-state={failed ? "error" : "idle"}
            >
              <ShareIcon
                aria-hidden="true"
                className={failed ? "text-destructive" : undefined}
              />
              {t("share")}
            </Button>
          </Hint>
          <span
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="sr-only"
          >
            {failed ? t("shareFailed") : ""}
          </span>
        </>
      ) : null}
    </div>
  );
}

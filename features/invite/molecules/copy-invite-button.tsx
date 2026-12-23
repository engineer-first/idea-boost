"use client";

import { Check, CircleAlert, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Hint } from "@/components/ui/tooltip";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";

export type CopyInviteButtonProps = {
  // 表示・クリップボードへ書き込む文字列（招待URL / 招待コード）。
  value: string;
  // aria-label 用の対象名。既定は「招待URL」。
  itemLabel?: string;
  // 値の代わりに見せる文言（例:「リンクをコピー」）。長いURLを画面に出さないときに使う。
  label?: string;
  // label を見せるときの読み上げ名とヒント。label の文字をそのまま含める（WCAG 2.5.3）。既定は対象名から作る。
  labelName?: string;
  className?: string;
  // 計測で数える種類。招待リンク（招待文ごとのコピーを含む）か招待コードか。既定は招待コード。
  analyticsVia?: "link" | "code";
};

type CopyState = "idle" | "success" | "error";

export function CopyInviteButton(props: CopyInviteButtonProps) {
  // コード単独の利用でも、ルーム切替時に前の結果を持ち越さない。
  return <CopyInviteButtonContent key={props.value} {...props} />;
}

function CopyInviteButtonContent({
  value,
  itemLabel,
  label,
  labelName,
  className,
  analyticsVia = "code",
}: CopyInviteButtonProps) {
  const t = useTranslations("app.inviteActions");
  const item = itemLabel ?? t("defaultItem");
  const [state, setState] = useState<CopyState>("idle");
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setState("idle");
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    let result: CopyState = "success";
    try {
      // Clipboard APIだけを使用する。追加の権限問い合わせや自動コピーは行わない。
      await navigator.clipboard.writeText(value);
      // 招待リンクか招待コードかだけを数える。値（ルームに入る鍵）は送らない。
      void captureAnalyticsEvent("invite_shared", { via: analyticsVia });
    } catch {
      result = "error";
    }
    if (!mountedRef.current) return;
    pendingRef.current = false;
    setPending(false);
    setState(result);
    timerRef.current = setTimeout(() => {
      setState("idle");
      timerRef.current = null;
    }, 2000);
  };

  const nameWithLabel = labelName ?? t("copy", { item });
  const Icon =
    state === "success" ? Check : state === "error" ? CircleAlert : Copy;
  const resultMessage =
    state === "success"
      ? t("copied", { item })
      : state === "error"
        ? t("copyFailed", { item })
        : "";

  return (
    <>
      <Hint
        label={
          resultMessage ||
          (label ? nameWithLabel : t("copyValue", { item, value }))
        }
      >
        <button
          type="button"
          onClick={handleCopy}
          disabled={pending}
          aria-busy={pending}
          // 見えている値を読み上げ名の先頭に含め、音声操作でも見えている文字で押せるようにする（WCAG 2.5.3）。
          aria-label={
            label ? nameWithLabel : t("copyWithValue", { item, value })
          }
          data-copy-state={state}
          className={cn(
            "inline-flex h-10 w-full min-w-0 max-w-full cursor-pointer items-center gap-3 rounded-lg border border-border bg-background px-3 text-left text-foreground outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted disabled:cursor-wait",
            label && "justify-center gap-2",
            className,
          )}
        >
          {label ? (
            <span className="min-w-0 truncate text-base font-semibold">
              {label}
            </span>
          ) : (
            <span className="min-w-0 flex-1 truncate font-mono text-base font-semibold tracking-wider">
              {value}
            </span>
          )}
          <Icon
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0",
              state === "error" && "text-destructive",
            )}
          />
        </button>
      </Hint>
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {resultMessage}
      </span>
    </>
  );
}

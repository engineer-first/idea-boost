"use client";

import { Check, CircleAlert, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";

export type OutcomeMapCopyButtonProps = {
  /** コピーする Markdown。成果の画面のまとめマップと同じ文。 */
  markdown: string;
  /** 置く所に合わせてボタンへ足す属性（大きさ・形、盤面へ押下を渡さない印など）。 */
  button?: Omit<ComponentProps<typeof Button>, "onClick" | "children">;
};

type CopyState = "idle" | "copied" | "failed";

/**
 * 盤面の「成果」のつまみから、まとめマップの Markdown をコピーするアイコン。結果はアイコンの形で返し、
 * 2 秒で元に戻す。中身が変わったら前の結果を持ち越さない。
 */
export function OutcomeMapCopyButton(props: OutcomeMapCopyButtonProps) {
  return <OutcomeMapCopyButtonContent key={props.markdown} {...props} />;
}

function OutcomeMapCopyButtonContent({
  markdown,
  button,
}: OutcomeMapCopyButtonProps) {
  const t = useTranslations("app.outcomeMap");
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

  const copy = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setState("idle");
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    let result: CopyState = "copied";
    try {
      await navigator.clipboard.writeText(markdown);
      void captureAnalyticsEvent("outcome_map_copied", { format: "markdown" });
    } catch {
      result = "failed";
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

  const Icon =
    state === "copied" ? Check : state === "failed" ? CircleAlert : Copy;
  const result =
    state === "copied"
      ? t("copiedShort")
      : state === "failed"
        ? t("copyFailedShort")
        : "";
  return (
    <>
      <Hint label={result || t("copyMarkdown")}>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          {...button}
          aria-label={t("copyMarkdown")}
          disabled={pending}
          aria-busy={pending}
          data-copy-state={state}
          onClick={() => void copy()}
        >
          <Icon
            aria-hidden="true"
            className={cn(state === "failed" && "text-destructive")}
          />
        </Button>
      </Hint>
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {result}
      </span>
    </>
  );
}

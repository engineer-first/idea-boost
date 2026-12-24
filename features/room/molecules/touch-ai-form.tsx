"use client";

import { ArrowUp, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AI_REQUEST_MESSAGE_MAX } from "@/contracts/ai-requests";
import { cn } from "@/lib/utils";

/** 選んだ部品の直しを、自分の AI に頼む口（ADR 0075）。 */
export type TouchScreenAi = {
  /** 答えを待っている部品。cancel があれば、まだ AI が受け取っていない。 */
  pending: readonly { partId: string; cancel?: () => void }[];
  /** いちばん新しい、終わった依頼が答えられていれば、その部品と、何か変わったか。 */
  last: { partId: string; changed: boolean } | null;
  /** 待ち受けていない人が、自分の Claude で受け取って答えてもらうリンク。待ち受けていれば null。 */
  url: string | null;
  /** つなぐ前の人だけに渡す、つなぐ入口。 */
  onConnect?: () => void;
  /** 送れたら true。受け付けられると pending に入る。 */
  ask: (partId: string, message: string) => boolean;
};

const tapClass = "pointer-coarse:min-h-11";

/** 選んだ部品の直しを待っている間の、できること。待っている印は部品の角と、カードの知らせが持つ。 */
export function TouchAiPending({
  ai,
  pending,
  onCancel,
}: {
  ai: TouchScreenAi;
  pending: TouchScreenAi["pending"][number];
  onCancel?: () => void;
}) {
  const t = useTranslations("app.touchScreen.ai");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">
        {pending.cancel ? t("waiting") : t("pending")}
      </span>
      {ai.url && pending.cancel ? (
        <Button asChild variant="secondary" size="sm" className={tapClass}>
          <a href={ai.url} target="_blank" rel="noopener noreferrer">
            {t("openClaude")}
            <ExternalLink aria-hidden="true" />
          </a>
        </Button>
      ) : null}
      {pending.cancel ? (
        <Button
          variant="ghost"
          size="sm"
          className={tapClass}
          onClick={() => {
            onCancel?.();
            pending.cancel?.();
          }}
        >
          {t("cancel")}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * 選んだ部品のすぐ下に出す、AI に頼む欄。部品にも操作の帯にも重ねない。
 * 頼みが受け付けられると親が閉じる。断られたら、書いた文は欄に残る。
 */
export function TouchAiForm({
  partId,
  ai,
  disabled,
  onSent,
  onClose,
}: {
  partId: string;
  ai: TouchScreenAi;
  disabled: boolean;
  onSent: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("app.touchScreen.ai");
  const [message, setMessage] = useState("");
  if (ai.onConnect)
    return (
      <Button
        variant="secondary"
        className={cn("mt-2 w-full", tapClass)}
        onClick={ai.onConnect}
      >
        {t("connect")}
      </Button>
    );
  const ready = message.trim() !== "" && !disabled;
  return (
    <form
      className="mt-2 flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !ai.ask(partId, message.trim())) return;
        onSent();
        if (ai.url) window.open(ai.url, "_blank", "noopener");
      }}
    >
      <textarea
        // biome-ignore lint/a11y/noAutofocus: 「AI に頼む」を押して出した欄なので、すぐ書けるようにする。
        autoFocus
        data-touch-ask=""
        rows={1}
        aria-label={t("field")}
        placeholder={t("placeholder")}
        maxLength={AI_REQUEST_MESSAGE_MAX}
        className="field-sizing-content max-h-32 min-w-0 flex-1 resize-none rounded-lg bg-secondary px-3 py-2 text-base leading-6 pointer-coarse:min-h-11 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <Button
        type="submit"
        variant="secondary"
        size="icon-lg"
        aria-label={ai.url ? t("sendClaude") : t("send")}
        disabled={!ready}
        className="rounded-full text-ai pointer-coarse:size-11"
      >
        {ai.url ? (
          <ExternalLink aria-hidden="true" />
        ) : (
          <ArrowUp aria-hidden="true" />
        )}
      </Button>
    </form>
  );
}

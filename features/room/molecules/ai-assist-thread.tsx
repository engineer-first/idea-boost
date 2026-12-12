"use client";

import { LoaderCircle, Send, Sparkles, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AI_REQUEST_MESSAGE_MAX,
  type AiRequest,
} from "@/contracts/ai-requests";

export type AiAssistThreadProps = {
  /** 自分の AI が待ち受けの道具を呼んでいる。 */
  listening: boolean;
  /** 自分の依頼（新しい順）。古い順に並べ直して出す。 */
  requests: readonly AiRequest[];
  disabled: boolean;
  /** 送れたら true（欄を空にする）。 */
  onSend: (message: string) => boolean;
  onCancel: (id: string) => void;
  /** 答えのカードから、頼む前の文に戻す。 */
  onUndo: (request: AiRequest) => void;
  /** 待ち受けの始め方（「自分の AI をつなぐ」）を開く。 */
  onConnect: () => void;
};

/**
 * 依頼文の欄の下に置く、自分の AI との壁打ち（ADR 0057）。1 往復を 1 枚のカードにし、
 * 答えは欄に入る。待ち受けが無いときは送れず、始め方へ案内する。
 */
export function AiAssistThread({
  listening,
  requests,
  disabled,
  onSend,
  onCancel,
  onUndo,
  onConnect,
}: AiAssistThreadProps) {
  const t = useTranslations("app.aiAssist");
  const inputId = useId();
  const [message, setMessage] = useState("");
  const busy = requests.some(
    (request) => request.status === "waiting" || request.status === "working",
  );
  const canSend = listening && !disabled && !busy && message.trim() !== "";
  const ordered = [...requests].reverse();
  // いちばん新しい往復（下端）が見えるようにする。
  const list = useRef<HTMLOListElement>(null);
  const latest = requests[0];
  const latestKey = latest ? `${latest.id}:${latest.status}` : "";
  useEffect(() => {
    if (!latestKey) return;
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [latestKey]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSend) return;
    if (onSend(message.trim())) setMessage("");
  };

  return (
    <section
      aria-label={t("heading")}
      className="flex shrink-0 flex-col gap-2 pt-3"
    >
      <div className="flex items-center gap-2 text-sm">
        {/* 待ち受けているかは、点の塗りと中抜きの形で伝える（文言は読み上げ用にも残す）。 */}
        <span
          aria-hidden="true"
          data-listening={listening || undefined}
          className="size-2.5 shrink-0 rounded-full border border-muted-foreground data-[listening=true]:border-foreground data-[listening=true]:bg-foreground"
        />
        <span
          role="status"
          className={listening ? "text-foreground" : "text-muted-foreground"}
        >
          {listening ? t("listening") : t("notListening")}
        </span>
        {listening ? null : (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ml-auto h-auto px-0"
            onClick={onConnect}
          >
            {t("howToListen")}
          </Button>
        )}
      </div>

      {ordered.length > 0 ? (
        <ol
          ref={list}
          className="flex max-h-44 shrink-0 flex-col gap-2 overflow-y-auto pr-1 max-[639px]:max-h-32"
        >
          {ordered.map((request) => (
            <li
              key={request.id}
              className="flex flex-col gap-1.5 rounded-lg bg-muted p-2.5 text-sm"
            >
              <p className="self-end rounded-lg bg-muted px-2.5 py-1.5 break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
                {request.message}
              </p>
              {request.status === "answered" ? (
                <div className="flex items-start gap-1.5">
                  <Sparkles
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-ai"
                  />
                  <p className="min-w-0 flex-1 break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {request.reply}
                  </p>
                </div>
              ) : null}
              {request.status === "waiting" || request.status === "working" ? (
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 text-ai motion-safe:animate-spin"
                  />
                  <span>{t("waiting")}</span>
                  {/* AI が受け取った後は、書いた版を取り消せないので、やめられない。淡い面の上なので、ボタンは白い面（枠なし）にする。 */}
                  {request.status === "waiting" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="ml-auto border-transparent"
                      disabled={disabled}
                      onClick={() => onCancel(request.id)}
                    >
                      {t("cancel")}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {request.status === "canceled" ? (
                <p className="text-muted-foreground">{t("canceled")}</p>
              ) : null}
              {request.kind === "stitch-prompt" &&
              request.status === "answered" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="self-start"
                  disabled={disabled || busy}
                  onClick={() => onUndo(request)}
                >
                  <Undo2 aria-hidden="true" />
                  {t("undo")}
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}

      <form onSubmit={submit} className="flex items-end gap-2">
        <label htmlFor={inputId} className="sr-only">
          {t("input")}
        </label>
        <textarea
          id={inputId}
          value={message}
          rows={2}
          maxLength={AI_REQUEST_MESSAGE_MAX}
          disabled={!listening || disabled}
          placeholder={t("placeholder")}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            // Enter で送り、Shift+Enter と変換中の Enter は改行にする。
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            )
              submit(event);
          }}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-transparent bg-muted px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
        />
        {/* 欄の主ボタンは「コピーして Stitch を開く」なので、送るは控えめな淡い面のボタンにする（枠つきの欄の中なので枠は付けない）。 */}
        <Button
          type="submit"
          variant="secondary"
          size="icon-lg"
          className="size-11"
          disabled={!canSend}
          aria-label={t("send")}
        >
          <Send aria-hidden="true" />
        </Button>
      </form>
    </section>
  );
}

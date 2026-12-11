"use client";

import {
  Check,
  CircleCheck,
  Copy,
  ExternalLink,
  LoaderCircle,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  AiConnection,
  AiConnectionsResponse,
} from "@/contracts/ai-connections";
import {
  AI_CONNECT_TOOL_IDS,
  AI_LISTEN_TOOL_IDS,
  type AiConnectCopy,
  type AiConnectToolId,
  aiConnectTool,
  aiListenCommand,
} from "./ai-connect-tools";

export type AiConnectDialogState =
  | { status: "loading" }
  | { status: "error" }
  // checking: 前に読んだ一覧で道具の欄は出したまま、つながりは読み直している（言い切らない）。
  | { status: "ready"; data: AiConnectionsResponse; checking?: boolean };

/** カードの操作。install：追加リンクを開いた、open：コピーして追加の画面を開いた、copy：1 行をコピーした。 */
export type AiConnectToolAction = "install" | "open" | "copy";
/** どこでコピーしたか。card：道具のカード、manual：手動で入れる、prompt：頼む文、listen：待ち受けを始める 1 行。 */
export type AiConnectCopyPlace = "card" | "manual" | "prompt" | "listen";

export type AiConnectDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 閉じたときのフォーカスの戻し先を決める。開いた入口へ戻すのに使う。 */
  onCloseAutoFocus?: (event: Event) => void;
  state: AiConnectDialogState;
  /** ダイアログを開いている間に、新しくつながった AI の名前。 */
  justConnected?: string | null;
  /** 続きのキャンバスの元の成果の ID。あれば、待ち受けを始める 1 行を出す（ADR 0057）。 */
  listenRoomId?: string | null;
  onRetry: () => void;
  /** つないだ AI をすべて外す。つないであるときだけ「外す」を出す。 */
  onDisconnect?: () => void;
  /** 外している途中。 */
  disconnecting?: boolean;
  /** 外せなかった。 */
  disconnectFailed?: boolean;
  /** ゲストが Google でログインする。ログイン後はこのダイアログを開いた画面へ戻る。 */
  onSignIn?: () => Promise<void>;
  onToolAction?: (tool: AiConnectToolId, action: AiConnectToolAction) => void;
  onCopied?: (
    tool: AiConnectToolId | null,
    kind: AiConnectCopy["kind"] | "prompt",
    place: AiConnectCopyPlace,
  ) => void;
};

type CopyResult = { key: string; ok: boolean } | null;

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * 「自分の AI をつなぐ」ダイアログ。どの画面から開いても同じ部品。
 * 道具ごとのカードは、その道具でいちばん短い道（追加リンク、またはコピーする 1 行）を 1 つだけ出す。
 * つながっているかは、OAuth の許可の記録から出す。
 */
export function AiConnectDialog({
  open,
  onOpenChange,
  onCloseAutoFocus,
  state,
  justConnected = null,
  listenRoomId = null,
  onRetry,
  onDisconnect,
  disconnecting = false,
  disconnectFailed = false,
  onSignIn,
  onToolAction,
  onCopied,
}: AiConnectDialogProps) {
  const t = useTranslations("app.aiConnect");
  const tools = useTranslations("app.aiConnect.tools") as (
    key: string,
  ) => string;
  const locale = useLocale();
  const [picked, setPicked] = useState<AiConnectToolId | null>(null);
  const [manualTool, setManualTool] = useState<AiConnectToolId>("claude");
  const [copied, setCopied] = useState<CopyResult>(null);
  const toolsHeadingId = useId();
  const listenHeadingId = useId();

  const data = state.status === "ready" ? state.data : null;
  const url = data?.url ?? null;

  async function copy(
    key: string,
    text: string,
    tool: AiConnectToolId | null,
    kind: AiConnectCopy["kind"] | "prompt",
    place: AiConnectCopyPlace,
  ) {
    const ok = await writeClipboard(text);
    setCopied({ key, ok });
    if (ok) onCopied?.(tool, kind, place);
  }

  function copyStatus(key: string) {
    if (copied?.key !== key) return null;
    return copied.ok ? (
      <span className="inline-flex items-center gap-1 text-sm text-state-decided-text">
        <Check aria-hidden="true" className="size-4" />
        {t("copied")}
      </span>
    ) : (
      <span className="text-sm text-danger-text">{t("copyFailed")}</span>
    );
  }

  function date(value: number) {
    return new Intl.DateTimeFormat(locale, {
      month: "numeric",
      day: "numeric",
    }).format(new Date(value));
  }

  function connectionLine(connection: AiConnection) {
    return connection.lastUsedAt !== null
      ? t("lastUsed", {
          name: connection.name,
          date: date(connection.lastUsedAt),
        })
      : t("connectedOn", {
          name: connection.name,
          date: date(connection.connectedAt),
        });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto max-[639px]:p-4"
        data-testid="ai-connect-dialog"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">{t("title")}</DialogTitle>
          <DialogDescription className="text-base leading-7 text-foreground">
            {t("lead")}
          </DialogDescription>
          <p className="text-sm leading-6 text-muted-foreground">
            {t("scope")}
          </p>
        </DialogHeader>

        {/* つながっているか。状態は文言の言い換えでなく、アイコンと一覧で伝える。
            ゲストはつなげないので、空の欄は出さずログインの案内だけにする。 */}
        {data?.signInRequired ? null : (
          <div
            role="status"
            className="rounded-lg bg-muted px-4 py-3 text-base"
            data-testid="ai-connect-status"
          >
            {state.status === "loading" ||
            (state.status === "ready" && state.checking) ? (
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
                {t("loading")}
              </span>
            ) : state.status === "error" ? (
              <span className="flex flex-wrap items-center gap-3">
                <span className="text-danger-text">{t("loadError")}</span>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={onRetry}
                >
                  {t("retry")}
                </Button>
              </span>
            ) : data?.url === null ? (
              <span>{t("unavailable")}</span>
            ) : data && data.connections.length > 0 ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-2 font-semibold text-state-decided-text">
                    <CircleCheck aria-hidden="true" className="size-5" />
                    {justConnected
                      ? t("justConnected", { name: justConnected })
                      : t("connected")}
                  </p>
                  {onDisconnect ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="ml-auto min-h-11"
                      disabled={disconnecting}
                      onClick={onDisconnect}
                    >
                      {disconnecting ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="size-4 animate-spin motion-reduce:animate-none"
                        />
                      ) : null}
                      {t("disconnect")}
                    </Button>
                  ) : null}
                </div>
                {onDisconnect && disconnectFailed ? (
                  <p className="pl-7 text-sm text-danger-text">
                    {t("disconnectError")}
                  </p>
                ) : null}
                <ul className="mt-1 space-y-0.5 pl-7 text-sm text-muted-foreground">
                  {data.connections.map((connection) => (
                    <li
                      key={`${connection.name}-${connection.connectedAt}`}
                      className="break-words"
                    >
                      {connectionLine(connection)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <span>{t("none")}</span>
            )}
          </div>
        )}

        {data?.signInRequired ? (
          <div className="space-y-3">
            <p className="text-base leading-7">{t("signInLead")}</p>
            {onSignIn ? (
              <form action={onSignIn}>
                <Button type="submit" className="min-h-11">
                  {t("signIn")}
                </Button>
              </form>
            ) : null}
          </div>
        ) : null}

        {url && !data?.signInRequired ? (
          <>
            <section aria-labelledby={toolsHeadingId} className="space-y-3">
              <h3 id={toolsHeadingId} className="text-base font-bold">
                {t("toolsHeading")}
              </h3>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {AI_CONNECT_TOOL_IDS.map((id) => {
                  const tool = aiConnectTool(id, url);
                  const name = tools(`${id}.name`);
                  const isPicked = picked === id;
                  const key = `card-${id}`;
                  return (
                    <li
                      key={id}
                      data-testid={`ai-connect-tool-${id}`}
                      data-picked={isPicked || undefined}
                      className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 data-[picked=true]:border-state-select"
                    >
                      <div className="min-w-0">
                        <p className="text-base font-bold">{name}</p>
                        <p className="text-sm text-muted-foreground">
                          {tools(`${id}.sub`)}
                        </p>
                      </div>
                      <div className="mt-auto">
                        {tool.install ? (
                          <Button
                            asChild
                            variant="outline"
                            className="min-h-11 w-full"
                          >
                            <a
                              href={tool.install.href}
                              onClick={() => {
                                setPicked(id);
                                onToolAction?.(id, "install");
                              }}
                            >
                              {t("installIn", { tool: name })}
                              <ExternalLink aria-hidden="true" />
                            </a>
                          </Button>
                        ) : tool.open && tool.copy ? (
                          <Button
                            asChild
                            variant="outline"
                            className="min-h-11 w-full"
                          >
                            <a
                              href={tool.open.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                setPicked(id);
                                onToolAction?.(id, "open");
                                // 開く操作と同じ 1 回の押下でコピーする（リンクは止めない）。
                                const text = tool.copy?.text ?? "";
                                void copy(key, text, id, "url", "card");
                              }}
                            >
                              <Copy aria-hidden="true" />
                              {t("copyAndOpen")}
                            </a>
                          </Button>
                        ) : tool.copy ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11 w-full"
                            onClick={() => {
                              setPicked(id);
                              onToolAction?.(id, "copy");
                              const snippet = tool.copy;
                              if (snippet)
                                void copy(
                                  key,
                                  snippet.text,
                                  id,
                                  snippet.kind,
                                  "card",
                                );
                            }}
                          >
                            <Copy aria-hidden="true" />
                            {tool.copy.kind === "json"
                              ? t("copyJson")
                              : t("copyCommand")}
                          </Button>
                        ) : null}
                      </div>
                      <p
                        aria-live="polite"
                        className="min-h-0 text-sm leading-6"
                      >
                        {copyStatus(key)}
                      </p>
                      {isPicked ? (
                        <p className="text-sm leading-6">
                          {t("next", { text: tools(`${id}.next`) })}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>

            {listenRoomId ? (
              <section aria-labelledby={listenHeadingId} className="space-y-3">
                <div className="space-y-1">
                  <h3 id={listenHeadingId} className="text-base font-bold">
                    {t("listen.title")}
                  </h3>
                  <p className="text-sm leading-6">{t("listen.lead")}</p>
                </div>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {AI_LISTEN_TOOL_IDS.map((id) => {
                    const name = tools(`${id}.name`);
                    const key = `listen-${id}`;
                    const command = aiListenCommand(
                      id,
                      t("listen.prompt", { roomId: listenRoomId }),
                    );
                    return (
                      <li
                        key={id}
                        data-testid={`ai-listen-tool-${id}`}
                        className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3"
                      >
                        <p className="text-base font-bold">{name}</p>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 w-full"
                          aria-label={t("listen.copy", { tool: name })}
                          onClick={() =>
                            void copy(key, command, id, "command", "listen")
                          }
                        >
                          <Copy aria-hidden="true" />
                          {t("listen.copyShort")}
                        </Button>
                        <p
                          aria-live="polite"
                          className="min-h-0 text-sm leading-6"
                        >
                          {copyStatus(key)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-sm leading-6 text-muted-foreground">
                  {t("listen.next")}
                </p>
              </section>
            ) : null}

            <section className="space-y-2 rounded-lg bg-muted px-4 py-3">
              <h3 className="text-base font-bold">{t("afterTitle")}</h3>
              <p className="text-sm leading-6">{t("afterLead")}</p>
              <p className="rounded-md bg-background px-3 py-2 text-sm leading-6">
                {t("prompt")}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() =>
                    void copy("prompt", t("prompt"), null, "prompt", "prompt")
                  }
                >
                  <Copy aria-hidden="true" />
                  {t("copyPrompt")}
                </Button>
                <span aria-live="polite">{copyStatus("prompt")}</span>
              </div>
              <p className="rounded-md bg-background px-3 py-2 text-sm leading-6">
                {t("roomPrompt")}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() =>
                    void copy(
                      "room-prompt",
                      t("roomPrompt"),
                      null,
                      "prompt",
                      "prompt",
                    )
                  }
                >
                  <Copy aria-hidden="true" />
                  {t("copyRoomPrompt")}
                </Button>
                <span aria-live="polite">{copyStatus("room-prompt")}</span>
              </div>
            </section>

            <details data-testid="ai-connect-manual">
              <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold">
                {t("manualTitle")}
              </summary>
              <Tabs
                value={manualTool}
                onValueChange={(value) =>
                  setManualTool(value as AiConnectToolId)
                }
                className="mt-2"
              >
                <TabsList
                  variant="line"
                  aria-label={t("manualTools")}
                  className="h-auto w-full flex-wrap justify-start"
                >
                  {AI_CONNECT_TOOL_IDS.map((id) => (
                    <TabsTrigger
                      key={id}
                      value={id}
                      className="min-h-11 flex-none px-3"
                    >
                      {tools(`${id}.name`)}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {AI_CONNECT_TOOL_IDS.map((id) => (
                  <TabsContent key={id} value={id} className="mt-3">
                    <ManualPanel
                      toolId={id}
                      url={url}
                      copyStatus={copyStatus}
                      onCopy={(snippet) =>
                        void copy(
                          `manual-${id}-${snippet.kind}`,
                          snippet.text,
                          id,
                          snippet.kind,
                          "manual",
                        )
                      }
                    />
                  </TabsContent>
                ))}
              </Tabs>
            </details>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ManualPanel({
  toolId,
  url,
  copyStatus,
  onCopy,
}: {
  toolId: AiConnectToolId;
  url: string;
  copyStatus: (key: string) => React.ReactNode;
  onCopy: (snippet: AiConnectCopy) => void;
}) {
  const t = useTranslations("app.aiConnect");
  const tools = useTranslations("app.aiConnect.tools") as (
    key: string,
  ) => string;
  const tool = aiConnectTool(toolId, url);
  // その他は、カードの JSON に加えて URL も出す。どちらも同じ欄でコピーできるようにする。
  const snippets: AiConnectCopy[] = [
    ...(toolId === "other" && tool.copy ? [tool.copy] : []),
    ...(tool.manualSnippet ? [tool.manualSnippet] : []),
  ];
  return (
    <div className="min-w-0 space-y-3">
      <ol className="list-decimal space-y-2 pl-6 text-base leading-7">
        {tool.manualSteps.map((step) => (
          <li key={step}>{tools(`${toolId}.${step}`)}</li>
        ))}
      </ol>
      {snippets.map((snippet) => (
        <div key={snippet.kind} className="space-y-2">
          <pre className="max-h-48 overflow-auto rounded-md border border-border bg-muted px-3 py-2 font-mono text-sm whitespace-pre-wrap break-all">
            {snippet.text}
          </pre>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => onCopy(snippet)}
            >
              <Copy aria-hidden="true" />
              {t("copy")}
            </Button>
            <span aria-live="polite">
              {copyStatus(`manual-${toolId}-${snippet.kind}`)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

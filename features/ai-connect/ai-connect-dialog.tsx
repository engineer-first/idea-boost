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

// 道具のカードは、カード全体を 1 つの押せる面にする。枠を重ねず、淡い面とホバーの濃さで押せると示す。
// フォーカスは枠が無いぶん、不透明な主色の線（白に 3:1 以上）で外側に示す。
const TILE =
  "flex h-full min-h-11 w-full min-w-0 cursor-pointer flex-col items-start gap-0.5 rounded-xl bg-muted p-3 text-left transition-colors outline-none hover:bg-[color-mix(in_oklab,var(--muted),var(--foreground)_6%)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[picked=true]:rounded-b-none data-[picked=true]:bg-primary-soft data-[picked=true]:hover:bg-primary-soft";
// 面の中で「押すと何が起きるか」を示す行。ボタンの枠の代わりに主色の文字とアイコンで示す。
const TILE_ACTION =
  "mt-auto inline-flex items-center gap-1.5 pt-2 text-base font-semibold text-primary [&_svg]:size-4 [&_svg]:shrink-0";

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
  // つながっている人には、つないだ後に使う物を道具選びより上に出す。
  // 読み直し中（checking）も前の一覧で決め、上下を入れ替えない。
  const isConnected = (data?.connections.length ?? 0) > 0;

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
      // 淡い青の面の上では緑の文字が 4.5:1 に届かないので、緑はアイコンだけにする。
      <span className="inline-flex items-center gap-1 text-sm">
        <Check aria-hidden="true" className="size-4 text-state-decided-text" />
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

  // つないだ後に使う物（待ち受けを始める 1 行・頼む文）。
  const promptSections = (
    <>
      {listenRoomId ? (
        <section aria-labelledby={listenHeadingId} className="space-y-3">
          <div className="space-y-1">
            <h3 id={listenHeadingId} className="text-base font-bold">
              {t("listen.title")}
            </h3>
            <p className="text-sm leading-6">{t("listen.lead")}</p>
          </div>
          <ul className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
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
                  className="row-span-2 grid min-w-0 grid-rows-subgrid"
                >
                  <button
                    type="button"
                    className={TILE}
                    aria-label={t("listen.copy", { tool: name })}
                    onClick={() =>
                      void copy(key, command, id, "command", "listen")
                    }
                  >
                    <span className="text-base font-bold">{name}</span>
                    <span className={TILE_ACTION}>
                      <Copy aria-hidden="true" />
                      {t("listen.copyShort")}
                    </span>
                  </button>
                  <p
                    aria-live="polite"
                    className="px-1 pt-1 pb-3 text-sm leading-6"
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
      <section className="space-y-2">
        <h3 className="text-base font-bold">{t("afterTitle")}</h3>
        <p className="text-sm leading-6">{t("afterLead")}</p>
        <PromptRow
          text={t("prompt")}
          label={t("copyPrompt")}
          status={copyStatus("prompt")}
          onCopy={() =>
            void copy("prompt", t("prompt"), null, "prompt", "prompt")
          }
        />
        <PromptRow
          text={t("roomPrompt")}
          label={t("copyRoomPrompt")}
          status={copyStatus("room-prompt")}
          onCopy={() =>
            void copy("room-prompt", t("roomPrompt"), null, "prompt", "prompt")
          }
        />
      </section>
    </>
  );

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
            className="text-base"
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
              <span className="text-muted-foreground">{t("none")}</span>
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
            {isConnected ? promptSections : null}

            <section aria-labelledby={toolsHeadingId} className="space-y-3">
              <h3 id={toolsHeadingId} className="text-base font-bold">
                {t("toolsHeading")}
              </h3>
              <ul className="grid grid-cols-1 gap-x-3 sm:grid-cols-2 lg:grid-cols-3">
                {AI_CONNECT_TOOL_IDS.map((id) => {
                  const tool = aiConnectTool(id, url);
                  const name = tools(`${id}.name`);
                  const isPicked = picked === id;
                  const key = `card-${id}`;
                  return (
                    <li
                      key={id}
                      data-testid={`ai-connect-tool-${id}`}
                      className="row-span-2 grid min-w-0 grid-rows-subgrid"
                    >
                      {tool.install ? (
                        <a
                          href={tool.install.href}
                          data-picked={isPicked || undefined}
                          className={TILE}
                          onClick={() => {
                            setPicked(id);
                            onToolAction?.(id, "install");
                          }}
                        >
                          <ToolName name={name} sub={tools(`${id}.sub`)} />
                          <span className={TILE_ACTION}>
                            {t("installIn", { tool: name })}
                            <ExternalLink aria-hidden="true" />
                          </span>
                        </a>
                      ) : tool.open && tool.copy ? (
                        <a
                          href={tool.open.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-picked={isPicked || undefined}
                          className={TILE}
                          onClick={() => {
                            setPicked(id);
                            onToolAction?.(id, "open");
                            // 開く操作と同じ 1 回の押下でコピーする（リンクは止めない）。
                            const text = tool.copy?.text ?? "";
                            void copy(key, text, id, "url", "card");
                          }}
                        >
                          <ToolName name={name} sub={tools(`${id}.sub`)} />
                          <span className={TILE_ACTION}>
                            <Copy aria-hidden="true" />
                            {t("copyAndOpen")}
                          </span>
                        </a>
                      ) : tool.copy ? (
                        <button
                          type="button"
                          data-picked={isPicked || undefined}
                          className={TILE}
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
                          <ToolName name={name} sub={tools(`${id}.sub`)} />
                          <span className={TILE_ACTION}>
                            <Copy aria-hidden="true" />
                            {tool.copy.kind === "json"
                              ? t("copyJson")
                              : t("copyCommand")}
                          </span>
                        </button>
                      ) : null}
                      {/* 押した結果は、押したカードと 1 つの面にして続ける。行ごとにそろえ、同じ行のほかの面は伸ばさない。 */}
                      <div
                        className={
                          isPicked
                            ? "mb-3 rounded-b-xl bg-primary-soft px-3 pb-3 text-sm leading-6"
                            : "pb-4"
                        }
                      >
                        <p aria-live="polite">
                          {isPicked ? copyStatus(key) : null}
                        </p>
                        {isPicked ? (
                          <p className="font-bold">
                            {t("next", { text: tools(`${id}.next`) })}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {isConnected ? null : promptSections}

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
          <pre className="max-h-48 overflow-auto rounded-md bg-muted px-3 py-2 font-mono text-sm whitespace-pre-wrap break-all">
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

function ToolName({ name, sub }: { name: string; sub: string }) {
  return (
    <>
      <span className="text-base font-bold">{name}</span>
      <span className="text-sm text-muted-foreground">{sub}</span>
    </>
  );
}

/** 頼む文と、それをコピーする操作。文は淡い面に置き、コピーは枠のない文字のボタンにする。 */
function PromptRow({
  text,
  label,
  status,
  onCopy,
}: {
  text: string;
  label: string;
  status: React.ReactNode;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-1 rounded-xl bg-muted px-3 py-2">
      <p className="text-sm leading-6">{text}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          className="-ml-2 min-h-11 text-primary hover:bg-[color-mix(in_oklab,var(--muted),var(--foreground)_6%)] hover:text-primary-strong"
          onClick={onCopy}
        >
          <Copy aria-hidden="true" />
          {label}
        </Button>
        <span aria-live="polite">{status}</span>
      </div>
    </div>
  );
}

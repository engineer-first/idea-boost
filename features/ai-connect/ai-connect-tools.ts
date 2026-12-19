/**
 * 道具ごとの、Idea Boost につなぐいちばん短い道。
 * 書式は 2026-12-09 に各道具の公式の説明で確かめたものだけを使う。
 * - Cursor：cursor.com/docs/mcp/install-links（cursor://anysphere.cursor-deeplink/mcp/install?name=&config=base64）
 * - VS Code：code.visualstudio.com/api/extension-guides/ai/mcp（vscode:mcp/install?{URL エンコードした JSON}）。
 *   手で書く JSON は Copilot の .mcp.json・~/.copilot/mcp-config.json の mcpServers（古い .vscode/mcp.json の servers は使わない）
 * - Claude Code：code.claude.com/docs/en/mcp（claude mcp add --transport http <name> <url>）
 * - Codex：openai/codex の mcp_cmd（codex mcp add <name> --url <url>、ログインは codex mcp login <name>）
 * - Claude：support.claude.com の custom connectors（claude.ai/customize/connectors →「追加」→ カスタムコネクタを追加）
 * - ChatGPT：help.openai.com の custom MCP servers（chatgpt.com/plugins →「+」→ Add custom MCP server。Business・Enterprise・Edu の web だけ）
 * 追加の画面へ直接飛ぶリンクが公式に無い道具は、推測で作らず、コピーする 1 行にする。
 */
export const AI_CONNECT_TOOL_IDS = [
  "claude",
  "claude-code",
  "chatgpt",
  "cursor",
  "vscode",
  "codex",
  "other",
] as const;
export type AiConnectToolId = (typeof AI_CONNECT_TOOL_IDS)[number];

/** つないだ AI の側に出る、この接続の名前。 */
export const AI_CONNECT_SERVER_NAME = "ideaboost";

export type AiConnectCopy = {
  /** command：端末に貼る 1 行、url：つなぐ URL、json：設定ファイルに貼る JSON。 */
  kind: "command" | "url" | "json";
  text: string;
};

export type AiConnectTool = {
  id: AiConnectToolId;
  /** 押すとその道具の追加画面が開く公式のリンク（アプリが入っていれば 1 クリック）。 */
  install?: { href: string };
  /** 追加の画面がある Web のページ。コピーしてから開く。 */
  open?: { href: string };
  /** カードでコピーする 1 行。install があれば無い。 */
  copy?: AiConnectCopy;
  /** 「手動で入れる」に出す手順の文言のキー（app.aiConnect.tools.<id>.<key>）。 */
  manualSteps: readonly string[];
  /** 「手動で入れる」でコピーできるコマンド・JSON。 */
  manualSnippet?: AiConnectCopy;
};

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function cursorInstallUrl(url: string): string {
  const query = new URLSearchParams({
    name: AI_CONNECT_SERVER_NAME,
    config: base64(JSON.stringify({ url })),
  });
  return `cursor://anysphere.cursor-deeplink/mcp/install?${query}`;
}

export function vscodeInstallUrl(url: string): string {
  return `vscode:mcp/install?${encodeURIComponent(
    JSON.stringify({ name: AI_CONNECT_SERVER_NAME, type: "http", url }),
  )}`;
}

function mcpServersJson(server: Record<string, string>): string {
  return JSON.stringify(
    { mcpServers: { [AI_CONNECT_SERVER_NAME]: server } },
    null,
    2,
  );
}

export function aiConnectTool(id: AiConnectToolId, url: string): AiConnectTool {
  switch (id) {
    case "claude":
      return {
        id,
        open: { href: "https://claude.ai/customize/connectors" },
        copy: { kind: "url", text: url },
        manualSteps: ["step1", "step2", "step3"],
        manualSnippet: { kind: "url", text: url },
      };
    case "claude-code": {
      const command = `claude mcp add --transport http ${AI_CONNECT_SERVER_NAME} ${url}`;
      return {
        id,
        copy: { kind: "command", text: command },
        manualSteps: ["step1", "step2"],
        manualSnippet: { kind: "command", text: command },
      };
    }
    case "chatgpt":
      return {
        id,
        open: { href: "https://chatgpt.com/plugins" },
        copy: { kind: "url", text: url },
        manualSteps: ["step1", "step2", "step3"],
        manualSnippet: { kind: "url", text: url },
      };
    case "cursor":
      return {
        id,
        install: { href: cursorInstallUrl(url) },
        manualSteps: ["step1", "step2"],
        manualSnippet: { kind: "json", text: mcpServersJson({ url }) },
      };
    case "vscode":
      return {
        id,
        install: { href: vscodeInstallUrl(url) },
        manualSteps: ["step1", "step2"],
        manualSnippet: {
          kind: "json",
          text: mcpServersJson({ type: "http", url }),
        },
      };
    case "codex": {
      const command = `codex mcp add ${AI_CONNECT_SERVER_NAME} --url ${url}`;
      return {
        id,
        copy: { kind: "command", text: command },
        manualSteps: ["step1", "step2"],
        manualSnippet: { kind: "command", text: command },
      };
    }
    case "other":
      return {
        id,
        copy: { kind: "json", text: mcpServersJson({ type: "http", url }) },
        manualSteps: ["step1", "step2"],
        manualSnippet: { kind: "url", text: url },
      };
  }
}

/** 待ち受けを始められる道具（ADR 0057）。1 回の道具の呼び出しを長く待てるものだけ。 */
export const AI_LISTEN_TOOL_IDS = ["claude-code", "codex"] as const;
export type AiListenToolId = (typeof AI_LISTEN_TOOL_IDS)[number];

/**
 * 待ち受けを始める 1 行。prompt は AI への頼み（成果の ID を含む）で、二重引用符と $・`・\ を含まないこと。
 * - Claude Code：待ち受けと答える道具だけを確認なしで使えるようにする（--allowedTools）。
 * - Codex：1 回の道具の呼び出しの上限（既定 300 秒）を、待ちの最長（840 秒）より長くする。
 */
export function aiListenCommand(id: AiListenToolId, prompt: string): string {
  const safe = prompt.replace(/["$`\\]/g, "");
  switch (id) {
    case "claude-code":
      return `claude "${safe}" --allowedTools "mcp__${AI_CONNECT_SERVER_NAME}__wait_for_my_requests,mcp__${AI_CONNECT_SERVER_NAME}__answer_my_request"`;
    case "codex":
      return `codex -c mcp_servers.${AI_CONNECT_SERVER_NAME}.tool_timeout_sec=900 "${safe}"`;
  }
}

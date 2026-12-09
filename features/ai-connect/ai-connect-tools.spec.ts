import { describe, expect, it } from "vitest";
import {
  AI_CONNECT_TOOL_IDS,
  aiConnectTool,
  cursorInstallUrl,
  vscodeInstallUrl,
} from "./ai-connect-tools";

const url = "https://ideaboost.dev/api/mcp";

function decodeBase64(value: string): string {
  return new TextDecoder().decode(
    Uint8Array.from(atob(value), (char) => char.charCodeAt(0)),
  );
}

describe("道具ごとの、いちばん短いつなぎ方", () => {
  it("Cursor は公式の追加リンクで、名前と base64 の設定を渡す", () => {
    const link = new URL(cursorInstallUrl(url));
    expect(`${link.protocol}//${link.host}${link.pathname}`).toBe(
      "cursor://anysphere.cursor-deeplink/mcp/install",
    );
    expect(link.searchParams.get("name")).toBe("ideaboost");
    expect(
      JSON.parse(decodeBase64(link.searchParams.get("config") ?? "")),
    ).toEqual({ url });
  });

  it("VS Code は公式の追加リンクで、HTTP の設定を JSON にして URL エンコードして渡す", () => {
    const link = vscodeInstallUrl(url);
    expect(link.startsWith("vscode:mcp/install?")).toBe(true);
    expect(
      JSON.parse(decodeURIComponent(link.slice("vscode:mcp/install?".length))),
    ).toEqual({ name: "ideaboost", type: "http", url });
  });

  it("ディープリンクの無い道具は、コピーする 1 行とその道具の追加画面への道を出す", () => {
    expect(aiConnectTool("claude-code", url).copy).toEqual({
      kind: "command",
      text: `claude mcp add --transport http ideaboost ${url}`,
    });
    expect(aiConnectTool("codex", url).copy).toEqual({
      kind: "command",
      text: `codex mcp add ideaboost --url ${url}`,
    });
    expect(aiConnectTool("claude", url)).toMatchObject({
      copy: { kind: "url", text: url },
      open: { href: "https://claude.ai/customize/connectors" },
    });
    expect(aiConnectTool("chatgpt", url)).toMatchObject({
      copy: { kind: "url", text: url },
      open: { href: "https://chatgpt.com/plugins" },
    });
    expect(JSON.parse(aiConnectTool("other", url).copy?.text ?? "{}")).toEqual({
      mcpServers: { ideaboost: { type: "http", url } },
    });
  });

  it("すべての道具に、手で入れる手順がある", () => {
    for (const id of AI_CONNECT_TOOL_IDS)
      expect(aiConnectTool(id, url).manualSteps.length).toBeGreaterThan(0);
  });
});

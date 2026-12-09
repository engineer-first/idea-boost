import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiConnectionsResponse } from "@/contracts/ai-connections";
import { AiConnectButton } from "./ai-connect-button";
import { AiConnectProvider } from "./ai-connect-provider";

const url = "https://ideaboost.test/api/mcp";
const empty: AiConnectionsResponse = {
  url,
  signInRequired: false,
  connections: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function renderWith(
  fetchConnections: () => Promise<AiConnectionsResponse>,
  signIn?: (next: string) => Promise<void>,
) {
  return render(
    <AiConnectProvider fetchConnections={fetchConnections} signIn={signIn}>
      <AiConnectButton from="home" />
    </AiConnectProvider>,
  );
}

async function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: "自分の AI をつなぐ" }));
  return screen.findByRole("dialog", { name: "自分の AI をつなぐ" });
}

describe("自分の AI をつなぐ", () => {
  it("提供元の無い画面（ログイン前）には入口を出さない", () => {
    render(<AiConnectButton from="home" />);
    expect(screen.queryByRole("button", { name: "自分の AI をつなぐ" })).toBe(
      null,
    );
  });

  it("つないだ AI があれば、つながっていることと最後に使った日を出す", async () => {
    renderWith(async () => ({
      ...empty,
      connections: [
        {
          name: "Claude",
          connectedAt: Date.UTC(2026, 11, 1, 3),
          lastUsedAt: Date.UTC(2026, 11, 9, 3),
        },
      ],
    }));
    const dialog = await openDialog();
    expect(await within(dialog).findByText("つながっています")).toBeVisible();
    expect(
      within(dialog).getByText("Claude・最後に使った日 12/9"),
    ).toBeVisible();
  });

  it("道具ごとに、追加リンク・コピーして開く・コピーする 1 行のどれか 1 つを出す", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderWith(async () => empty);
    const dialog = await openDialog();
    await within(dialog).findByText(
      "まだつないでいません。使っている AI を選んでください。",
    );

    const cursor = within(dialog).getByTestId("ai-connect-tool-cursor");
    expect(
      within(cursor).getByRole("link", { name: /Cursor で開く/ }),
    ).toHaveAttribute(
      "href",
      expect.stringMatching(
        /^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?/,
      ),
    );

    const claude = within(dialog).getByTestId("ai-connect-tool-claude");
    const open = within(claude).getByRole("link", {
      name: /URL をコピーして開く/,
    });
    expect(open).toHaveAttribute(
      "href",
      "https://claude.ai/customize/connectors",
    );
    fireEvent.click(open);
    expect(writeText).toHaveBeenCalledWith(url);
    expect(await within(claude).findByText("コピーしました")).toBeVisible();
    expect(within(claude).getByText(/^次に：/)).toBeVisible();

    const code = within(dialog).getByTestId("ai-connect-tool-claude-code");
    fireEvent.click(
      within(code).getByRole("button", { name: /コマンドをコピー/ }),
    );
    expect(writeText).toHaveBeenLastCalledWith(
      `claude mcp add --transport http ideaboost ${url}`,
    );
  });

  it("ほかのアプリから戻ってきたら読み直し、新しくつながった AI を知らせる", async () => {
    const fetchConnections = vi
      .fn<() => Promise<AiConnectionsResponse>>()
      .mockResolvedValueOnce(empty)
      .mockResolvedValue({
        ...empty,
        connections: [
          { name: "Cursor", connectedAt: Date.now(), lastUsedAt: Date.now() },
        ],
      });
    renderWith(fetchConnections);
    const dialog = await openDialog();
    await within(dialog).findByText(
      "まだつないでいません。使っている AI を選んでください。",
    );
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(
      await within(dialog).findByText("Cursor がつながりました"),
    ).toBeVisible();
  });

  it("ゲストは Google でログインしてつなぎ、戻り先は今の画面でダイアログを開き直す印を付ける", async () => {
    window.history.replaceState(null, "", "/rooms/abc?step=prd");
    const signIn = vi.fn().mockResolvedValue(undefined);
    renderWith(async () => ({ ...empty, signInRequired: true }), signIn);
    const dialog = await openDialog();
    expect(within(dialog).queryByTestId("ai-connect-tool-claude")).toBeNull();
    fireEvent.click(
      await within(dialog).findByRole("button", {
        name: "Google でログインしてつなぐ",
      }),
    );
    await vi.waitFor(() =>
      expect(signIn).toHaveBeenCalledWith("/rooms/abc?step=prd&ai_connect=1"),
    );
  });

  it("ログインから戻ったら、印を URL から消してダイアログを開き直す", async () => {
    window.history.replaceState(null, "", "/home?ai_connect=1");
    renderWith(async () => empty);
    expect(
      await screen.findByRole("dialog", { name: "自分の AI をつなぐ" }),
    ).toBeVisible();
    expect(window.location.search).toBe("");
  });
});

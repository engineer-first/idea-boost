import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiConnectionsResponse } from "@/contracts/ai-connections";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { AiConnectButton } from "./ai-connect-button";
import {
  AiConnectProvider,
  useAiConnectListenRoom,
  useAiConnectRefreshOn,
} from "./ai-connect-provider";

vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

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
  fireEvent.click(screen.getByRole("button", { name: /^自分の AI をつなぐ/ }));
  return screen.findByRole("dialog", { name: "自分の AI をつなぐ" });
}

const LISTEN_ROOM_ID = "44444444-4444-4444-8444-444444444444";
function ListenHere() {
  useAiConnectListenRoom(LISTEN_ROOM_ID);
  return null;
}

const withClaude: AiConnectionsResponse = {
  ...empty,
  connections: [
    { name: "Claude", connectedAt: Date.UTC(2026, 11, 1, 3), lastUsedAt: null },
  ],
};

function SeatsHere({ seats }: { seats: string }) {
  useAiConnectRefreshOn(seats);
  return null;
}

function Removable({ hidden = false }: { hidden?: boolean }) {
  return hidden ? null : <AiConnectButton from="home" />;
}

describe("自分の AI をつなぐ", () => {
  it("閉じたら、開いたボタンにフォーカスを戻す（Esc でも × でも）", async () => {
    renderWith(async () => empty);
    const entry = screen.getByRole("button", { name: /^自分の AI をつなぐ/ });
    entry.focus();
    let dialog = await openDialog();
    fireEvent.keyDown(dialog, { key: "Escape" });
    await vi.waitFor(() => expect(document.activeElement).toBe(entry));

    entry.focus();
    dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    await vi.waitFor(() => expect(document.activeElement).toBe(entry));
  });

  it("戻し先が画面から消えていても、閉じてエラーにならない", async () => {
    const view = render(
      <AiConnectProvider fetchConnections={async () => empty}>
        <Removable />
      </AiConnectProvider>,
    );
    const entry = screen.getByRole("button", { name: /^自分の AI をつなぐ/ });
    entry.focus();
    const dialog = await openDialog();
    view.rerender(
      <AiConnectProvider fetchConnections={async () => empty}>
        <Removable hidden />
      </AiConnectProvider>,
    );
    fireEvent.keyDown(dialog, { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBe(null));
    expect(entry.isConnected).toBe(false);
  });

  it("提供元の無い画面（ログイン前）には入口を出さない", () => {
    render(<AiConnectButton from="home" />);
    expect(screen.queryByRole("button", { name: /^自分の AI をつなぐ/ })).toBe(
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

  it("つないであるときだけ「外す」を出し、押すと外して、つないでいない表示に戻す", async () => {
    let connected = true;
    const fetchConnections = vi.fn(async () =>
      connected
        ? {
            ...empty,
            connections: [
              {
                name: "Claude",
                connectedAt: Date.UTC(2026, 11, 1, 3),
                lastUsedAt: null,
              },
            ],
          }
        : empty,
    );
    const disconnect = vi.fn(async () => {
      connected = false;
    });
    render(
      <AiConnectProvider
        fetchConnections={fetchConnections}
        disconnectConnections={disconnect}
      >
        <AiConnectButton from="home" />
      </AiConnectProvider>,
    );
    const dialog = await openDialog();
    await within(dialog).findByText("つながっています");
    fireEvent.click(within(dialog).getByRole("button", { name: "外す" }));
    expect(
      await within(dialog).findByText("まだつないでいません"),
    ).toBeVisible();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(within(dialog).queryByRole("button", { name: "外す" })).toBe(null);
  });

  it("外せなかったら、つながっている表示のまま、外せなかったことを出す", async () => {
    render(
      <AiConnectProvider
        fetchConnections={async () => ({
          ...empty,
          connections: [{ name: "Claude", connectedAt: 0, lastUsedAt: null }],
        })}
        disconnectConnections={async () => {
          throw new Error("503");
        }}
      >
        <AiConnectButton from="home" />
      </AiConnectProvider>,
    );
    const dialog = await openDialog();
    await within(dialog).findByText("つながっています");
    fireEvent.click(within(dialog).getByRole("button", { name: "外す" }));
    expect(await within(dialog).findByText("外せませんでした")).toBeVisible();
    expect(within(dialog).getByText("つながっています")).toBeVisible();
    // 閉じて開き直したら、前の失敗の一言は残さない。
    fireEvent.keyDown(dialog, { key: "Escape" });
    const reopened = await openDialog();
    await within(reopened).findByText("つながっています");
    expect(within(reopened).queryByText("外せませんでした")).toBe(null);
  });

  it("外している間は押せず、外せたら読み直しに失敗しても、つないでいない表示にする", async () => {
    let calls = 0;
    const fetchConnections = vi.fn(async () => {
      calls += 1;
      if (calls > 1) throw new Error("offline");
      return {
        ...empty,
        connections: [{ name: "Claude", connectedAt: 0, lastUsedAt: null }],
      };
    });
    let finish: () => void = () => {};
    const disconnect = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(
      <AiConnectProvider
        fetchConnections={fetchConnections}
        disconnectConnections={disconnect}
      >
        <AiConnectButton from="home" />
      </AiConnectProvider>,
    );
    const dialog = await openDialog();
    await within(dialog).findByText("つながっています");
    const button = within(dialog).getByRole("button", { name: "外す" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(disconnect).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(
      await within(dialog).findByText("まだつないでいません"),
    ).toBeVisible();
  });

  it("道具ごとに、追加リンク・コピーして開く・コピーする 1 行のどれか 1 つを出す", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderWith(async () => empty);
    const dialog = await openDialog();
    await within(dialog).findByText("まだつないでいません");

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
    await within(dialog).findByText("まだつないでいません");
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(
      await within(dialog).findByText("Cursor がつながりました"),
    ).toBeVisible();
  });

  it("最初の読み込みの途中で戻ってきて読み直しが失敗しても、読み込み中のまま止めず、もう一度読めるようにする", async () => {
    const fetchConnections = vi
      .fn<() => Promise<AiConnectionsResponse>>()
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockRejectedValueOnce(new Error("503"));
    renderWith(fetchConnections);
    const dialog = await openDialog();
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(
      await within(dialog).findByRole("button", { name: "もう一度読む" }),
    ).toBeVisible();
  });

  it("読めなかったら知らせ、「もう一度読む」で読み直せる", async () => {
    const fetchConnections = vi
      .fn<() => Promise<AiConnectionsResponse>>()
      .mockRejectedValueOnce(new Error("503"))
      .mockResolvedValue(empty);
    renderWith(fetchConnections);
    const dialog = await openDialog();
    expect(
      await within(dialog).findByText("つながりを読めませんでした。"),
    ).toBeVisible();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "もう一度読む" }),
    );
    expect(
      await within(dialog).findByText("まだつないでいません"),
    ).toBeVisible();
  });

  it("開き直したら、ほかの欄は出したまま、つながりは読み終わるまで言い切らない", async () => {
    let resolveSecond: (value: AiConnectionsResponse) => void = () => {};
    const fetchConnections = vi
      .fn<() => Promise<AiConnectionsResponse>>()
      .mockResolvedValueOnce(empty)
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveSecond = resolve)),
      );
    renderWith(fetchConnections);
    let dialog = await openDialog();
    await within(dialog).findByText("まだつないでいません");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // 閉じている間に AI をつないだ。開き直すと、前の「まだつないでいません」は出さない。
    dialog = await openDialog();
    expect(within(dialog).queryByText("まだつないでいません")).toBeNull();
    expect(within(dialog).getByTestId("ai-connect-tool-claude")).toBeVisible();
    await act(async () => resolveSecond(withClaude));
    expect(await within(dialog).findByText("つながっています")).toBeVisible();
  });

  it("開いている間にルームの AI の席が変わったら、読み直して今のつながりを出す", async () => {
    const fetchConnections = vi
      .fn<() => Promise<AiConnectionsResponse>>()
      .mockResolvedValueOnce(empty)
      .mockResolvedValueOnce(withClaude)
      .mockResolvedValueOnce(empty);
    const view = render(
      <AiConnectProvider fetchConnections={fetchConnections}>
        <AiConnectButton from="board" />
        <SeatsHere seats="" />
      </AiConnectProvider>,
    );
    const dialog = await openDialog();
    await within(dialog).findByText("まだつないでいません");
    view.rerender(
      <AiConnectProvider fetchConnections={fetchConnections}>
        <AiConnectButton from="board" />
        <SeatsHere seats="seat-1" />
      </AiConnectProvider>,
    );
    // 開いた後につながったので、つながった知らせと「外す」を出す。
    expect(
      await within(dialog).findByRole("button", { name: "外す" }),
    ).toBeVisible();
    view.rerender(
      <AiConnectProvider fetchConnections={fetchConnections}>
        <AiConnectButton from="board" />
        <SeatsHere seats="" />
      </AiConnectProvider>,
    );
    expect(
      await within(dialog).findByText("まだつないでいません"),
    ).toBeVisible();
  });

  it("AI をルームに入れる一言をコピーできる", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderWith(async () => empty);
    const dialog = await openDialog();
    const phrase = "Idea Boost のルームに参加して、一緒にアイデアを出して";
    expect(await within(dialog).findByText(phrase)).toBeVisible();
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", {
          name: "ルームに入れる文をコピー",
        }),
      );
    });
    expect(writeText).toHaveBeenCalledWith(phrase);
  });

  it("続きのキャンバスでは、Claude Code と Codex で待ち受けを始める 1 行をコピーできる", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const roomId = LISTEN_ROOM_ID;
    render(
      <AiConnectProvider fetchConnections={async () => empty}>
        <ListenHere />
        <AiConnectButton from="free-board" />
      </AiConnectProvider>,
    );
    const dialog = await openDialog();
    // 待ち受けの欄は、つながりを読み終えてから出る。
    const listen = await within(dialog).findByRole("region", {
      name: "待ち受けを始める",
    });
    await act(async () => {
      fireEvent.click(
        within(listen).getByRole("button", {
          name: "Claude Code で待ち受ける 1 行をコピー",
        }),
      );
    });
    const claude = String(writeText.mock.calls.at(-1)?.[0]);
    expect(claude).toMatch(/^claude "/);
    expect(claude).toContain(roomId);
    expect(claude).toContain(
      '--allowedTools "mcp__ideaboost__wait_for_my_requests,mcp__ideaboost__answer_my_request"',
    );
    await act(async () => {
      fireEvent.click(
        within(listen).getByRole("button", {
          name: "Codex で待ち受ける 1 行をコピー",
        }),
      );
    });
    const codex = String(writeText.mock.calls.at(-1)?.[0]);
    expect(codex).toMatch(
      /^codex -c mcp_servers\.ideaboost\.tool_timeout_sec=900 "/,
    );
    expect(codex).toContain(roomId);
  });

  function expectOrder(first: HTMLElement, second: HTMLElement) {
    expect(
      first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }

  it("つながっていれば、待ち受け・頼むことを道具選びより上に出し、読み直しの間も入れ替えない", async () => {
    let finish: (data: AiConnectionsResponse) => void = () => {};
    const fetchConnections = vi
      .fn<() => Promise<AiConnectionsResponse>>()
      .mockResolvedValueOnce(withClaude)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    render(
      <AiConnectProvider fetchConnections={fetchConnections}>
        <ListenHere />
        <AiConnectButton from="free-board" />
      </AiConnectProvider>,
    );
    const expectUseFirst = (dialog: HTMLElement) => {
      const listen = within(dialog).getByRole("heading", {
        name: "待ち受けを始める",
      });
      const after = within(dialog).getByRole("heading", {
        name: "つないだ後に頼むこと",
      });
      const tools = within(dialog).getByRole("heading", {
        name: "使っている AI を選ぶ",
      });
      expectOrder(listen, after);
      expectOrder(after, tools);
    };
    let dialog = await openDialog();
    await within(dialog).findByText("つながっています");
    expectUseFirst(dialog);

    fireEvent.keyDown(dialog, { key: "Escape" });
    dialog = await openDialog();
    expect(within(dialog).queryByText("つながっています")).toBeNull();
    expectUseFirst(dialog);
    await act(async () => finish(withClaude));
    expectUseFirst(dialog);
  });

  it("まだつないでいなければ、道具選びを頼むことより上に出す", async () => {
    renderWith(async () => empty);
    const dialog = await openDialog();
    await within(dialog).findByText("まだつないでいません");
    expectOrder(
      within(dialog).getByRole("heading", { name: "使っている AI を選ぶ" }),
      within(dialog).getByRole("heading", { name: "つないだ後に頼むこと" }),
    );
  });

  it("つながっている人が開いても、確認なしで外れる「外す」に最初のフォーカスを当てない", async () => {
    renderWith(async () => withClaude);
    for (const _ of ["最初", "開き直し"]) {
      const dialog = await openDialog();
      const disconnect = await within(dialog).findByRole("button", {
        name: "外す",
      });
      expect(dialog.contains(document.activeElement)).toBe(true);
      expect(document.activeElement).not.toBe(disconnect);
      fireEvent.keyDown(dialog, { key: "Escape" });
    }
  });

  it("コピーの結果は押した道具にだけ出し、失敗も同じ所に出す", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderWith(async () => empty);
    const dialog = await openDialog();
    const code = await within(dialog).findByTestId(
      "ai-connect-tool-claude-code",
    );
    await act(async () => {
      fireEvent.click(within(code).getByRole("button"));
    });
    const next = within(code).getByText(/^次に：/);
    const failed = next.previousElementSibling;
    expect(failed).toHaveTextContent(/コピーできません/);

    fireEvent.click(
      within(within(dialog).getByTestId("ai-connect-tool-cursor")).getByRole(
        "link",
      ),
    );
    expect(within(code).queryByText(/^次に：/)).toBeNull();
    expect(failed).toBeEmptyDOMElement();
  });

  it("続きのキャンバスでなければ、待ち受けの 1 行を出さない", async () => {
    renderWith(async () => empty);
    const dialog = await openDialog();
    expect(
      within(dialog).queryByRole("region", { name: "待ち受けを始める" }),
    ).toBeNull();
  });

  it("手動で入れるでは、AI を選ぶとその手順とコピーできる設定を出す", async () => {
    renderWith(async () => empty);
    const dialog = await openDialog();
    fireEvent.click(await within(dialog).findByText("手動で入れる"));
    const cursorTab = within(dialog).getByRole("tab", { name: "Cursor" });
    fireEvent.mouseDown(cursorTab);
    fireEvent.click(cursorTab);
    const panel = await within(dialog).findByRole("tabpanel");
    expect(within(panel).getByText(/mcp\.json/)).toBeVisible();
    expect(panel.textContent).toContain('"mcpServers"');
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
    // 押したことは、ログインへ移る前に数える。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith(
      "ai_connect_sign_in",
      {},
    );
  });

  it("ゲストには、中身のないつながり状態の欄を出さない", async () => {
    renderWith(async () => ({ ...empty, signInRequired: true }), vi.fn());
    const dialog = await openDialog();
    await within(dialog).findByRole("button", {
      name: "Google でログインしてつなぐ",
    });
    expect(within(dialog).queryByTestId("ai-connect-status")).toBeNull();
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

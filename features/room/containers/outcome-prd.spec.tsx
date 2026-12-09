import { EditorView } from "@codemirror/view";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import {
  emptyPrdResponseFixture,
  prdResponseFixture,
} from "@/contracts/outcome-prd.fixture";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import { AiConnectProvider } from "@/features/ai-connect";
import type { PrdDocConnection } from "../logic/use-prd-doc";
import { OutcomePrd } from "./outcome-prd";

afterEach(() => {
  vi.unstubAllGlobals();
});

// 同時に書く文書の接続の代わり。サーバーから届いた・切れた・閉じたことにする操作を返す。
function connected(options: { synced?: boolean } = {}) {
  const state: {
    doc: Y.Doc | null;
    awareness: Awareness | null;
    sync: ((synced: boolean) => void)[];
    status: ((status: "connected" | "connecting" | "disconnected") => void)[];
    closed: ((code: number) => void)[];
  } = { doc: null, awareness: null, sync: [], status: [], closed: [] };
  const connect = (doc: Y.Doc): PrdDocConnection => {
    state.doc = doc;
    state.awareness = new Awareness(doc);
    return {
      awareness: state.awareness,
      onSync: (listener) => {
        state.sync.push(listener);
        if (options.synced !== false) queueMicrotask(() => listener(true));
      },
      onStatus: (listener) => state.status.push(listener),
      onClosed: (listener) => state.closed.push(listener),
      destroy: () => {},
    };
  };
  return {
    connect,
    state,
    text(section: string): Y.Text {
      if (!state.doc) throw new Error("つないでいません");
      return state.doc.getText(prdDocTextKey(section));
    },
  };
}

it("文書がそろうまでは読み込み中にし、そろったら節を出す。ほかの人が打った文字はその節に出る", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(emptyPrdResponseFixture())),
  );
  const fake = connected({ synced: false });
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  expect(await screen.findByText("PRD の下書きを読み込み中…")).toBeVisible();
  expect(screen.queryByRole("group", { name: "課題" })).toBeNull();
  act(() => {
    fake.text("problem").insert(0, "仲間が見つからない");
    for (const listener of fake.state.sync) listener(true);
  });
  const problem = await screen.findByRole("group", { name: "課題" });
  expect(within(problem).getByText("仲間が見つからない")).toBeVisible();
  // 空の節は畳み、書くと決めたら開く。保存のボタンは無い（打った分はすぐ届く）。
  const users = screen.getByRole("group", { name: "使う人" });
  expect(
    within(users).getByRole("button", { name: "使う人を書く" }),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "保存する" })).toBeNull();
  act(() => fake.text("users").insert(0, "通勤する人"));
  expect(await within(users).findByText("通勤する人")).toBeVisible();
});

it("AI が書いた節には、人が書き足すまで AI が書いたことを添える", async () => {
  const data = prdResponseFixture();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
  const fake = connected({ synced: false });
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  const ai = data.sections.find((section) => section.author === "ai");
  if (!ai) throw new Error("AI の節がありません");
  act(() => {
    for (const section of data.sections)
      fake.text(section.key).insert(0, section.body);
    for (const listener of fake.state.sync) listener(true);
  });
  const solution = await screen.findByRole("group", { name: "解決策" });
  expect(within(solution).getByText("AI が書きました")).toBeVisible();
  const problem = screen.getByRole("group", { name: "課題" });
  expect(within(problem).queryByText("AI が書きました")).toBeNull();
  act(() => fake.text(ai.key).insert(0, "人が足した "));
  await waitFor(() =>
    expect(
      within(screen.getByRole("group", { name: "解決策" })).queryByText(
        "AI が書きました",
      ),
    ).toBeNull(),
  );
});

it("いま一緒に開いている人を、名前と付箋の色で出す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(emptyPrdResponseFixture())),
  );
  const fake = connected();
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  await screen.findByRole("group", { name: "課題" });
  act(() => {
    const awareness = fake.state.awareness;
    if (!awareness) throw new Error("つないでいません");
    awareness.states.set(7, { user: { name: "Guest", colorId: "blue" } });
    awareness.meta.set(7, { clock: 1, lastUpdated: Date.now() });
    awareness.emit("change", [
      { added: [7], updated: [], removed: [] },
      "remote",
    ]);
  });
  const peers = await screen.findByRole("list", {
    name: "いま一緒に書いている人",
  });
  expect(within(peers).getByText("Guest")).toBeVisible();
  expect(within(peers).getByTestId("member-color-chip")).toBeVisible();
});

it("切れたら、打った分は残りつながると届くと知らせ、書くのは止めない", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(emptyPrdResponseFixture())),
  );
  const fake = connected();
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  await screen.findByRole("group", { name: "課題" });
  act(() => {
    for (const listener of fake.state.status) listener("disconnected");
  });
  const message =
    "つながっていません。打った内容はこの画面に残り、つながると届きます。";
  // 見える知らせと、読み上げの領域の両方に出す。
  expect(
    await screen.findByText(message, { selector: "p[aria-hidden]" }),
  ).toBeVisible();
  expect(
    screen.getByText(message, { selector: "[role=status]" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "課題" })).toBeVisible();
});

it("サーバーが閉じたら書けないことを知らせ、読み込み直せるようにする", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(prdResponseFixture())),
  );
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  const fake = connected();
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  await screen.findByRole("group", { name: "課題" });
  act(() => {
    fake.text("problem").insert(0, "届いていた課題");
    for (const listener of fake.state.closed) listener(4401);
  });
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("この PRD に書けなくなりました");
  fireEvent.click(screen.getByRole("button", { name: "読み込み直す" }));
  expect(reload).toHaveBeenCalled();
  // 届いていた本文は読めるまま残し、書けないようにする。
  const problem = screen.getByRole("group", { name: "課題" });
  expect(within(problem).getByRole("textbox")).toHaveAttribute(
    "aria-readonly",
    "true",
  );
});

it("読み込めないときは知らせて、もう一度読み込める", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json(emptyPrdResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomePrd roomId="room" connect={connected().connect} />);
  fireEvent.click(await screen.findByRole("button", { name: "再読み込み" }));
  expect(await screen.findByRole("group", { name: "課題" })).toBeVisible();
});

it("つなげる人には、自分の AI で書く案内と、この成果から Claude で始めるリンクを出し、つなぐダイアログを開ける", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        ...emptyPrdResponseFixture(),
        connector: { url: "https://ideaboost.test/api/mcp" },
      }),
    ),
  );
  render(
    <AiConnectProvider
      fetchConnections={async () => ({
        url: "https://ideaboost.test/api/mcp",
        signInRequired: false,
        connections: [],
      })}
    >
      <OutcomePrd
        roomId="9c7a1e2b-1111-4111-8111-111111111111"
        connect={connected().connect}
      />
    </AiConnectProvider>,
  );
  const guide = await screen.findByRole("region", {
    name: "自分の AI で書く",
  });
  const start = within(guide).getByRole("link", { name: /Claude で始める/ });
  const href = new URL(start.getAttribute("href") ?? "");
  expect(href.origin).toBe("https://claude.ai");
  expect(href.searchParams.get("q")).toContain(
    "9c7a1e2b-1111-4111-8111-111111111111",
  );
  expect(start).toHaveAttribute("target", "_blank");
  fireEvent.click(
    within(guide).getByRole("button", { name: "自分の AI をつなぐ" }),
  );
  expect(
    await screen.findByRole("dialog", { name: "自分の AI をつなぐ" }),
  ).toBeVisible();
});

it("つなげない人・環境には、自分の AI の案内を出さない", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ ...emptyPrdResponseFixture(), connector: null }),
      ),
  );
  render(<OutcomePrd roomId="room" connect={connected().connect} />);
  await screen.findByRole("group", { name: "課題" });
  expect(screen.queryByRole("region", { name: "自分の AI で書く" })).toBeNull();
});

it("ゲストには、この成果から始めるリンクを出さず、つなぐダイアログ（ログインしてつなぐ）への入口だけを出す", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        ...emptyPrdResponseFixture(),
        connector: {
          url: "https://ideaboost.test/api/mcp",
          signInRequired: true,
        },
      }),
    ),
  );
  render(
    <AiConnectProvider
      signIn={vi.fn()}
      fetchConnections={async () => ({
        url: "https://ideaboost.test/api/mcp",
        signInRequired: true,
        connections: [],
      })}
    >
      <OutcomePrd roomId="room" connect={connected().connect} />
    </AiConnectProvider>,
  );
  const guide = await screen.findByRole("region", {
    name: "自分の AI で書く",
  });
  expect(
    within(guide).queryByRole("link", { name: /Claude で始める/ }),
  ).toBeNull();
  fireEvent.click(
    within(guide).getByRole("button", { name: "自分の AI をつなぐ" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "自分の AI をつなぐ",
  });
  expect(
    await within(dialog).findByRole("button", {
      name: "Google でログインしてつなぐ",
    }),
  ).toBeVisible();
});

it("本文を全部消しても、開いた入力欄は閉じない（打ち直せる）", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(emptyPrdResponseFixture())),
  );
  const fake = connected({ synced: false });
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  act(() => {
    fake.text("problem").insert(0, "書き直す前");
    for (const listener of fake.state.sync) listener(true);
  });
  const problem = await screen.findByRole("group", { name: "課題" });
  act(() => {
    const text = fake.text("problem");
    text.delete(0, text.length);
  });
  expect(await within(problem).findByRole("textbox")).toBeVisible();
  expect(
    within(problem).queryByRole("button", { name: "課題を書く" }),
  ).toBeNull();
});

it("しばらくつながらなければ、つながらないことを知らせて読み込み直せるようにする", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json(emptyPrdResponseFixture())),
    );
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const fake = connected({ synced: false });
    render(<OutcomePrd roomId="room" connect={fake.connect} />);
    await screen.findByText("PRD の下書きを読み込み中…");
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("PRD の下書きにつながりません");
    fireEvent.click(screen.getByRole("button", { name: "読み込み直す" }));
    expect(reload).toHaveBeenCalled();
    // 後からつながれば、そのまま書ける。
    act(() => {
      for (const listener of fake.state.sync) listener(true);
    });
    expect(await screen.findByRole("group", { name: "課題" })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

// jsdom は文字の位置を測れないので、一覧を置く測りを空の矩形で代える。
function stubTextMeasure() {
  Range.prototype.getClientRects ??= () =>
    Object.assign([] as DOMRect[], {
      item: () => null,
    }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
}

it("節の入力欄で「/」から決めた課題を入れ、「自分の AI に頼む」でつなぐ案内へ移る", async () => {
  const data = {
    ...prdResponseFixture(),
    connector: { url: "https://ideaboost.test/api/mcp" },
  };
  stubTextMeasure();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
  const fake = connected({ synced: false });
  render(<OutcomePrd roomId="room" connect={fake.connect} />);
  await screen.findByText("PRD の下書きを読み込み中…");
  act(() => {
    fake.text("problem").insert(0, data.sections[0].body);
    for (const listener of fake.state.sync) listener(true);
  });
  const problem = await screen.findByRole("group", { name: "課題" });
  const editor = problem.querySelector(".cm-editor");
  if (!(editor instanceof HTMLElement)) throw new Error("入力欄がありません");
  const view = EditorView.findFromDOM(editor);
  if (!view) throw new Error("入力欄がありません");
  const typeSlash = () =>
    act(() => {
      for (const char of "\n/") {
        const end = view.state.doc.length;
        view.dispatch({
          changes: { from: end, insert: char },
          selection: { anchor: end + 1 },
          userEvent: "input.type",
        });
      }
    });
  typeSlash();
  fireEvent.mouseDown(
    screen.getByRole("option", { name: "決めた課題を入れる" }),
  );
  expect(fake.text("problem").toString()).toBe(
    `${data.sections[0].body}\n${data.source.issue}`,
  );
  typeSlash();
  fireEvent.mouseDown(screen.getByRole("option", { name: "自分の AI に頼む" }));
  expect(
    screen.getByRole("region", { name: "自分の AI で書く" }).parentElement,
  ).toHaveFocus();
});

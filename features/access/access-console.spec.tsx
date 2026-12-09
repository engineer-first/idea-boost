import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

// 付与・剥奪できたことは一覧の行の増減で分かるので、成功の通知は出さない。
const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));

import { AccessConsole } from "./access-console";
import { AccessManagement } from "./access-management";

afterEach(() => vi.unstubAllGlobals());

it("登録済みユーザーの付与・剥奪が一覧へ反映され、成功の通知は出さない", async () => {
  let users: Array<{ id: string; name: string; email: string }> = [];
  const fetcher = vi.fn(
    async (_path: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.method || init.method === "GET")
        return Response.json({ users });
      const { email } = JSON.parse(String(init.body)) as { email: string };
      if (init.method === "POST") users = [{ id: "1", name: "Reader", email }];
      else users = [];
      return Response.json({ ok: true });
    },
  );
  vi.stubGlobal("fetch", fetcher);
  render(<AccessConsole />);
  await screen.findByText("閲覧者はいません。");
  fireEvent.change(screen.getByRole("textbox", { name: "メールアドレス" }), {
    target: { value: "reader@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "追加" }));
  await screen.findByText("Reader");
  expect(screen.getByText("reader@example.test")).toBeInTheDocument();
  expect(toast.success).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", {
      name: "reader@example.test の閲覧権限を取り消す",
    }),
  );
  await screen.findByText("閲覧者はいません。");
  expect(
    fetcher.mock.calls.filter(([, init]) => init?.method === "POST"),
  ).toHaveLength(1);
  expect(
    fetcher.mock.calls.filter(([, init]) => init?.method === "DELETE"),
  ).toHaveLength(1);
});

it.each([
  ["POST", 400],
  ["DELETE", 404],
] as const)(
  "%sが%dで断られたときは、送り直しても変わらないので再試行を出さない",
  async (method, status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_path: RequestInfo | URL, init?: RequestInit) =>
        init?.method === method
          ? Response.json({ error: "断られました。" }, { status })
          : Response.json({
              users: [
                {
                  id: "u1",
                  email: "member@example.test",
                  name: "Member",
                },
              ],
            }),
      ),
    );
    render(<AccessConsole />);
    await screen.findByText("member@example.test");
    if (method === "POST") {
      fireEvent.change(
        screen.getByRole("textbox", { name: "メールアドレス" }),
        { target: { value: "new@example.test" } },
      );
      fireEvent.click(screen.getByRole("button", { name: "追加" }));
    } else {
      fireEvent.click(
        screen.getByRole("button", {
          name: "member@example.test の閲覧権限を取り消す",
        }),
      );
    }
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("断られました。"),
    );
    expect(
      screen.queryByRole("button", { name: "再試行" }),
    ).not.toBeInTheDocument();
  },
);

it("未登録メールの案内を表示して再入力できる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: RequestInfo | URL, init?: RequestInit) =>
      init?.method === "POST"
        ? Response.json(
            {
              error:
                "このユーザーはまだ Idea Boost に登録されていません。先に Google ログインしてください。",
            },
            { status: 404 },
          )
        : Response.json({ users: [] }),
    ),
  );
  render(<AccessConsole />);
  await screen.findByText("閲覧者はいません。");
  fireEvent.change(screen.getByRole("textbox", { name: "メールアドレス" }), {
    target: { value: "missing@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "追加" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      "先に Google ログインしてください",
    ),
  );
  expect(screen.getByRole("textbox", { name: "メールアドレス" })).toHaveValue(
    "missing@example.test",
  );
  // 同じメールアドレスで送り直しても結果は変わらないので、再試行は出さない。
  expect(
    screen.queryByRole("button", { name: "再試行" }),
  ).not.toBeInTheDocument();
});

it("一覧取得失敗を空一覧と混同せず、再試行で取得し直す", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ error: "unavailable" }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json({ users: [] }));
  vi.stubGlobal("fetch", fetcher);
  render(<AccessConsole />);
  await screen.findByRole("alert");
  expect(screen.queryByText("閲覧者はいません。")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "再試行" }));
  await screen.findByText("閲覧者はいません。");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each(["POST", "DELETE"] as const)(
  "%sの通信失敗は同じ操作を再試行し、処理中の二重操作を防ぐ",
  async (method) => {
    const reader = { id: "1", name: "Reader", email: "reader@example.test" };
    let attempts = 0;
    let users = method === "POST" ? [] : [reader];
    let complete: (() => void) | undefined;
    const fetcher = vi.fn(
      async (_path: RequestInfo | URL, init?: RequestInit) => {
        if (!init?.method) return Response.json({ users });
        attempts += 1;
        if (attempts === 1) throw new TypeError("Failed to fetch");
        await new Promise<void>((resolve) => {
          complete = resolve;
        });
        users = method === "POST" ? [reader] : [];
        return Response.json({ ok: true });
      },
    );
    vi.stubGlobal("fetch", fetcher);
    render(<AccessConsole />);
    await waitFor(() =>
      expect(screen.queryByRole("status")).not.toBeInTheDocument(),
    );
    const input = screen.getByRole("textbox", { name: "メールアドレス" });
    if (method === "POST") {
      fireEvent.change(input, { target: { value: reader.email } });
      fireEvent.click(screen.getByRole("button", { name: "追加" }));
    } else {
      fireEvent.click(
        screen.getByRole("button", {
          name: `${reader.email} の閲覧権限を取り消す`,
        }),
      );
    }
    await screen.findByRole("alert");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Failed to fetch");
    const retry = screen.getByRole("button", { name: "再試行" });
    fireEvent.click(retry);
    await waitFor(() => expect(attempts).toBe(2));
    expect(input).toBeDisabled();
    expect(screen.getByRole("button", { name: /追加/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /追加/ }));
    expect(attempts).toBe(2);
    complete?.();
    if (method === "POST") await screen.findByText("Reader");
    else await screen.findByText("閲覧者はいません。");
    expect(
      fetcher.mock.calls
        .filter(([, init]) => init?.method)
        .map(([, init]) => [init?.method, JSON.parse(String(init?.body))]),
    ).toEqual([
      [method, { email: reader.email }],
      [method, { email: reader.email }],
    ]);
  },
);

it("権限変更後の一覧取得だけが失敗した場合は完了と未確認を区別し、GETだけを再試行する", async () => {
  const reader = { id: "1", name: "Reader", email: "reader@example.test" };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ users: [] }))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(
      Response.json({ error: "unavailable" }, { status: 503 }),
    )
    .mockResolvedValueOnce(Response.json({ users: [reader] }));
  vi.stubGlobal("fetch", fetcher);
  render(<AccessConsole />);
  await screen.findByText("閲覧者はいません。");
  fireEvent.change(screen.getByRole("textbox", { name: "メールアドレス" }), {
    target: { value: reader.email },
  });
  fireEvent.click(screen.getByRole("button", { name: "追加" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("alert")).toHaveTextContent("追加は完了しました");
  fireEvent.click(screen.getByRole("button", { name: "再試行" }));
  await screen.findByText("Reader");
  expect(
    fetcher.mock.calls.filter(([, init]) => init?.method === "POST"),
  ).toHaveLength(1);
});

it.each([
  { status: 401, deniedAt: "GET" },
  { status: 403, deniedAt: "GET" },
  { status: 401, deniedAt: "DELETE" },
  { status: 403, deniedAt: "DELETE" },
])(
  "成功一覧の後の$deniedAtが$statusなら一覧と変更操作を消し、再試行は権限の再確認だけを行う",
  async ({ status, deniedAt }) => {
    const reader = { id: "1", name: "Reader", email: "reader@example.test" };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ users: [reader] }));
    if (deniedAt === "GET")
      fetcher.mockResolvedValueOnce(Response.json({ ok: true }));
    fetcher
      .mockResolvedValueOnce(Response.json({ error: "denied" }, { status }))
      .mockResolvedValueOnce(Response.json({ users: [reader] }));
    vi.stubGlobal("fetch", fetcher);
    render(<AccessConsole />);
    await screen.findByText("Reader");
    if (deniedAt === "GET") {
      fireEvent.change(
        screen.getByRole("textbox", { name: "メールアドレス" }),
        {
          target: { value: "next@example.test" },
        },
      );
      fireEvent.click(screen.getByRole("button", { name: "追加" }));
    } else {
      fireEvent.click(
        screen.getByRole("button", {
          name: `${reader.email} の閲覧権限を取り消す`,
        }),
      );
    }
    await screen.findByRole("alert");
    expect(screen.queryByText("Reader")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "メールアドレス" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /閲覧権限を取り消す/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("閲覧者はいません。")).not.toBeInTheDocument();
    if (status === 401)
      expect(
        screen.getByRole("link", { name: "ログインする" }),
      ).toHaveAttribute("href", "/login?next=%2Fadmin%2Faccess");
    const callsBeforeRetry = fetcher.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "再試行" }));
    await screen.findByText("Reader");
    expect(fetcher.mock.calls[callsBeforeRetry]?.[1]?.method).toBeUndefined();
    expect(fetcher.mock.calls.filter(([, init]) => init?.method)).toHaveLength(
      1,
    );
  },
);

it("意見のセクションは意見の閲覧者を表示し、付与・取消・再取得のすべてで意見権限を指定する", async () => {
  const fetcher = vi.fn(async (_path: RequestInfo | URL, _init?: RequestInit) =>
    Response.json({
      users: [
        {
          id: "feedback",
          name: "Feedback Reader",
          email: "feedback@example.test",
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  render(<AccessConsole permission="feedback:read" />);
  await screen.findByText("Feedback Reader");
  expect(
    screen.getByRole("heading", { name: "意見閲覧権限" }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "メールアドレス" }), {
    target: { value: "next@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: "追加" }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  fireEvent.click(
    screen.getByRole("button", {
      name: "feedback@example.test の閲覧権限を取り消す",
    }),
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(5));
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual(
    Array(5).fill("/api/admin/access?permission=feedback%3Aread"),
  );
});

it("意見側の取得拒否も対象のセクション内で案内し、mainを入れ子にしない", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: RequestInfo | URL) =>
      String(path).includes("feedback")
        ? Response.json({ error: "denied" }, { status: 403 })
        : Response.json({ users: [] }),
    ),
  );
  render(<AccessManagement />);
  await screen.findByRole("alert");
  expect(
    screen.getByRole("heading", { level: 1, name: "閲覧できる人" }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.getByRole("region", { name: "意見閲覧権限" })).toContainElement(
    screen.getByRole("alert"),
  );
});

// ブラウザはフォーカスのある要素が disabled になるとフォーカスを body へ外すが、jsdom は外さない。
// 追加・取り消しの後にフォーカスが消える不具合を DOM テストで再現するため、その振る舞いを真似る。
function emulateFocusFixup(): () => void {
  const observer = new MutationObserver(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.matches(":disabled"))
      active.blur();
  });
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ["disabled"],
    subtree: true,
  });
  return () => observer.disconnect();
}

it.each(["shared_outcomes:read", "feedback:read"] as const)(
  "%sで追加した後は、成功しても失敗しても同じ権限のメールアドレス欄にフォーカスを戻す",
  async (permission) => {
    onTestFinished(emulateFocusFixup());
    let users: Array<{ id: string; name: string; email: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_path: RequestInfo | URL, init?: RequestInit) => {
        if (!init?.method) return Response.json({ users });
        const { email } = JSON.parse(String(init.body)) as { email: string };
        if (email === "missing@example.test")
          return Response.json({ error: "not found" }, { status: 404 });
        users = [...users, { id: email, name: email, email }];
        return Response.json({ ok: true });
      }),
    );
    render(<AccessConsole permission={permission} />);
    await screen.findByText("閲覧者はいません。");
    const input = screen.getByRole("textbox", { name: "メールアドレス" });
    for (const value of ["reader@example.test", "missing@example.test"]) {
      input.focus();
      fireEvent.change(input, { target: { value } });
      fireEvent.submit(input);
      await waitFor(() => expect(input).toBeDisabled());
      await waitFor(() => expect(input).toBeEnabled());
      expect(input).toHaveFocus();
    }
    expect(screen.getByRole("alert")).toHaveTextContent("not found");
  },
);

it("取り消した後は、次の行・前の行・入力欄の順でフォーカスを移し、失敗したときは押したボタンに残す", async () => {
  onTestFinished(emulateFocusFixup());
  let users = ["a", "b", "c"].map((id) => ({
    id,
    name: id,
    email: `${id}@example.test`,
  }));
  let fail = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.method) return Response.json({ users });
      if (fail) return Response.json({ error: "failed" }, { status: 500 });
      const { email } = JSON.parse(String(init.body)) as { email: string };
      users = users.filter((user) => user.email !== email);
      return Response.json({ ok: true });
    }),
  );
  render(<AccessConsole />);
  await screen.findByText("a@example.test");
  const removeButton = (id: string): HTMLElement =>
    screen.getByRole("button", {
      name: `${id}@example.test の閲覧権限を取り消す`,
    });
  async function remove(id: string): Promise<void> {
    const button = removeButton(id);
    button.focus();
    fireEvent.click(button);
    await waitFor(() =>
      expect(screen.queryByText("閲覧権限を反映中…")).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(screen.queryByText("読み込み中…")).not.toBeInTheDocument(),
    );
  }
  fail = true;
  await remove("b");
  expect(removeButton("b")).toHaveFocus();
  fail = false;
  await remove("b");
  expect(removeButton("c")).toHaveFocus();
  await remove("c");
  expect(removeButton("a")).toHaveFocus();
  await remove("a");
  expect(screen.getByRole("textbox", { name: "メールアドレス" })).toHaveFocus();
});

it("失敗した操作を再試行した後は、もう一度失敗すれば再試行に、成功すれば同じ権限の入力欄にフォーカスを移す", async () => {
  onTestFinished(emulateFocusFixup());
  let attempts = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_path: RequestInfo | URL, init?: RequestInit) => {
      if (!init?.method) return Response.json({ users: [] });
      attempts += 1;
      if (attempts <= 2) throw new TypeError("Failed to fetch");
      return Response.json({ ok: true });
    }),
  );
  render(<AccessConsole />);
  await screen.findByText("閲覧者はいません。");
  const input = screen.getByRole("textbox", { name: "メールアドレス" });
  fireEvent.change(input, { target: { value: "reader@example.test" } });
  fireEvent.submit(input);
  await screen.findByRole("alert");
  for (const expected of ["retry", "input"] as const) {
    const retry = screen.getByRole("button", { name: "再試行" });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(input).toBeDisabled());
    await waitFor(() => expect(input).toBeEnabled());
    await waitFor(() =>
      expect(screen.queryByText("読み込み中…")).not.toBeInTheDocument(),
    );
    if (expected === "retry")
      expect(screen.getByRole("button", { name: "再試行" })).toHaveFocus();
    else expect(input).toHaveFocus();
  }
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

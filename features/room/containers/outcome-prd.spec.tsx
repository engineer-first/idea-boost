import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PrdResponse } from "@/contracts/outcome-prd";
import {
  emptyPrdResponseFixture,
  prdResponseFixture,
} from "@/contracts/outcome-prd.fixture";
import { OutcomePrd } from "./outcome-prd";

afterEach(() => {
  vi.unstubAllGlobals();
});

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as RequestInit).body as string);
}
function withSection(
  base: PrdResponse,
  key: string,
  patch: Partial<PrdResponse["sections"][number]>,
): PrdResponse {
  return {
    ...base,
    sections: base.sections.map((section) =>
      section.key === key ? { ...section, ...patch } : section,
    ),
  };
}

it("節ごとに書いて、その節の版を付けて保存する", async () => {
  const empty = emptyPrdResponseFixture();
  const saved = withSection(empty, "problem", {
    body: "仲間が見つからない",
    revision: 1,
    updatedAt: 1,
    author: "person",
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(Response.json(saved));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomePrd roomId="room" />);
  const problem = await screen.findByRole("group", { name: "課題" });
  // 空の節は畳んであり、書くと開いて入力欄へフォーカスが移る。
  expect(within(problem).queryByRole("textbox")).toBeNull();
  fireEvent.click(within(problem).getByRole("button", { name: "課題を書く" }));
  expect(within(problem).getByRole("textbox")).toHaveFocus();
  fireEvent.change(within(problem).getByRole("textbox"), {
    target: { value: "仲間が見つからない" },
  });
  fireEvent.click(within(problem).getByRole("button", { name: "保存する" }));
  expect(
    await within(problem).findByText("保存しました", {
      selector: '[role="status"]',
    }),
  ).toBeInTheDocument();
  expect(fetch.mock.calls[1][0]).toBe("/api/completed-rooms/room/prd");
  expect(bodyOf(fetch.mock.calls[1])).toEqual({
    section: "problem",
    revision: 0,
    body: "仲間が見つからない",
  });
});

it("AI が書いた節には、AI が書いたことを添える", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(prdResponseFixture())),
  );
  render(<OutcomePrd roomId="room" />);
  const solution = await screen.findByRole("group", { name: "解決策" });
  expect(within(solution).getByText("AI が書きました")).toBeVisible();
  const problem = screen.getByRole("group", { name: "課題" });
  expect(within(problem).queryByText("AI が書きました")).toBeNull();
});

it("ほかの人が先に同じ節を保存したら、書きかけを残して最新に戻せるようにする", async () => {
  const empty = emptyPrdResponseFixture();
  const latest = withSection(empty, "users", {
    body: "先に書かれた使う人",
    revision: 1,
    updatedAt: 1,
    author: "person",
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(empty))
      .mockResolvedValueOnce(
        Response.json({ error: "conflict", latest }, { status: 409 }),
      ),
  );
  render(<OutcomePrd roomId="room" />);
  const users = await screen.findByRole("group", { name: "使う人" });
  fireEvent.click(within(users).getByRole("button", { name: "使う人を書く" }));
  const field = within(users).getByRole("textbox");
  fireEvent.change(field, { target: { value: "私の書きかけ" } });
  fireEvent.click(within(users).getByRole("button", { name: "保存する" }));
  expect(await within(users).findByRole("status")).toHaveTextContent(
    /ほかの人がこの節を先に保存しました/,
  );
  expect(field).toHaveValue("私の書きかけ");
  fireEvent.click(
    within(users).getByRole("button", { name: "最新の内容にする" }),
  );
  expect(field).toHaveValue("先に書かれた使う人");
  // 押したボタンは消えるので、本文の欄へフォーカスを戻す。
  expect(field).toHaveFocus();
});

it("保存できなかったら知らせ、書きかけを残す", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(emptyPrdResponseFixture()))
      .mockResolvedValueOnce(new Response(null, { status: 500 })),
  );
  render(<OutcomePrd roomId="room" />);
  const metrics = await screen.findByRole("group", { name: "成功の指標" });
  fireEvent.click(
    within(metrics).getByRole("button", { name: "成功の指標を書く" }),
  );
  const field = within(metrics).getByRole("textbox");
  fireEvent.change(field, { target: { value: "週 3 回使われる" } });
  fireEvent.click(within(metrics).getByRole("button", { name: "保存する" }));
  expect(await within(metrics).findByRole("alert")).toHaveTextContent(
    "保存できませんでした",
  );
  expect(field).toHaveValue("週 3 回使われる");
});

it("保存の返事を待つ間は、もう一度押しても送らない", async () => {
  let finish: (response: Response) => void = () => {};
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(emptyPrdResponseFixture()))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("fetch", fetch);
  render(<OutcomePrd roomId="room" />);
  const features = await screen.findByRole("group", { name: "機能" });
  fireEvent.click(within(features).getByRole("button", { name: "機能を書く" }));
  fireEvent.change(within(features).getByRole("textbox"), {
    target: { value: "募集の一覧" },
  });
  const save = within(features).getByRole("button", { name: "保存する" });
  fireEvent.click(save);
  fireEvent.click(save);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(save).toHaveAttribute("aria-disabled", "true");
  finish(
    Response.json(
      withSection(emptyPrdResponseFixture(), "features", {
        body: "募集の一覧",
        revision: 1,
        updatedAt: 1,
        author: "person",
      }),
    ),
  );
  expect(
    await within(features).findByText("保存しました", {
      selector: '[role="status"]',
    }),
  ).toBeInTheDocument();
});

it("読み込めないときは知らせて、もう一度読み込める", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json(emptyPrdResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomePrd roomId="room" />);
  fireEvent.click(await screen.findByRole("button", { name: "再読み込み" }));
  expect(await screen.findByRole("group", { name: "課題" })).toBeVisible();
});

it("つなげる人には、自分の Claude で書く案内と、この成果から始めるリンクを出す", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        ...emptyPrdResponseFixture(),
        connector: { url: "https://ideaboost.test/api/mcp" },
      }),
    ),
  );
  render(<OutcomePrd roomId="9c7a1e2b-1111-4111-8111-111111111111" />);
  const guide = await screen.findByRole("region", {
    name: "自分の Claude で書く",
  });
  const start = within(guide).getByRole("link", { name: /Claude で始める/ });
  const href = new URL(start.getAttribute("href") ?? "");
  expect(href.origin).toBe("https://claude.ai");
  expect(href.searchParams.get("q")).toContain(
    "9c7a1e2b-1111-4111-8111-111111111111",
  );
  expect(start).toHaveAttribute("target", "_blank");
  fireEvent.click(within(guide).getByText("はじめてのとき：Claude につなぐ"));
  fireEvent.click(
    within(guide).getByRole("button", { name: "つなぐ URL をコピー" }),
  );
  expect(writeText).toHaveBeenCalledWith("https://ideaboost.test/api/mcp");
  expect(await within(guide).findByText("コピーしました")).toBeVisible();
});

it("つなげない人・環境には、自分の Claude の案内を出さない", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ ...emptyPrdResponseFixture(), connector: null }),
      ),
  );
  render(<OutcomePrd roomId="room" />);
  await screen.findByRole("group", { name: "課題" });
  expect(
    screen.queryByRole("region", { name: "自分の Claude で書く" }),
  ).toBeNull();
});

it("ゲストには、ログインすれば自分の Claude で書けると伝え、押すとこの段へ戻るログインを始める", async () => {
  const onSignIn = vi.fn().mockResolvedValue(undefined);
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
  render(<OutcomePrd roomId="room" onSignIn={onSignIn} />);
  const guide = await screen.findByRole("region", {
    name: "自分の Claude で書く",
  });
  expect(
    within(guide).queryByRole("link", { name: /Claude で始める/ }),
  ).toBeNull();
  fireEvent.click(
    within(guide).getByRole("button", { name: "Google でログインしてつなぐ" }),
  );
  expect(onSignIn).toHaveBeenCalled();
});

it("ログインなどで画面を離れても、書きかけの節を同じタブに残して戻す", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(async () => Response.json(emptyPrdResponseFixture())),
  );
  const first = render(<OutcomePrd roomId="room-draft" userId="user-a" />);
  const problem = await screen.findByRole("group", { name: "課題" });
  fireEvent.click(within(problem).getByRole("button", { name: "課題を書く" }));
  fireEvent.change(within(problem).getByRole("textbox"), {
    target: { value: "書きかけの課題" },
  });
  first.unmount();
  // 同じタブでも、ほかの人には書きかけを出さない。
  const other = render(<OutcomePrd roomId="room-draft" userId="user-b" />);
  const otherProblem = await screen.findByRole("group", { name: "課題" });
  expect(within(otherProblem).queryByRole("textbox")).toBeNull();
  other.unmount();
  render(<OutcomePrd roomId="room-draft" userId="user-a" />);
  const restored = await screen.findByRole("group", { name: "課題" });
  expect(within(restored).getByRole("textbox")).toHaveValue("書きかけの課題");
  expect(
    within(restored).getByRole("button", { name: "保存する" }),
  ).toHaveAttribute("aria-disabled", "false");
  window.sessionStorage.clear();
});

it("離れている間にほかの人が同じ節を保存していたら、戻した書きかけで黙って上書きせず知らせる", async () => {
  const empty = emptyPrdResponseFixture();
  const later = withSection(empty, "solution", {
    body: "離れている間に書かれた解決策",
    revision: 1,
    updatedAt: 1,
    author: "ai",
  });
  const fetch = vi
    .fn()
    .mockImplementationOnce(async () => Response.json(empty))
    .mockImplementation(async () => Response.json(later));
  vi.stubGlobal("fetch", fetch);
  const first = render(<OutcomePrd roomId="room-away" userId="user-a" />);
  const solution = await screen.findByRole("group", { name: "解決策" });
  fireEvent.click(
    within(solution).getByRole("button", { name: "解決策を書く" }),
  );
  fireEvent.change(within(solution).getByRole("textbox"), {
    target: { value: "私の書きかけ" },
  });
  first.unmount();
  render(<OutcomePrd roomId="room-away" userId="user-a" />);
  const restored = await screen.findByRole("group", { name: "解決策" });
  expect(within(restored).getByRole("textbox")).toHaveValue("私の書きかけ");
  expect(within(restored).getByRole("status")).toHaveTextContent(
    /ほかの人がこの節を先に保存しました/,
  );
  window.sessionStorage.clear();
});

it("成果の PRD の段から、カードを組み立てるキャンバスへ移れる", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(async () => Response.json(emptyPrdResponseFixture())),
  );
  render(<OutcomePrd roomId="room" canvasHref="/completed-rooms/room/graph" />);
  expect(
    await screen.findByRole("link", { name: "キャンバスで組み立てる" }),
  ).toHaveAttribute("href", "/completed-rooms/room/graph");
});

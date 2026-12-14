// キャンバスそのものはブラウザの stories で確かめる。ここでは同じ操作を持つスマホ幅の一覧で、
// カードを選ぶ・置く・合流させる・自分の Claude で実行する流れを確かめる。
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import { GRAPH_ROOT_ID, type GraphResponse } from "@/contracts/outcome-graph";
import {
  emptyGraphResponseFixture,
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import { prdResponseFixture } from "@/contracts/outcome-prd.fixture";
import { prdDocTextKey } from "@/contracts/outcome-prd-doc";
import type { PrdDocConnection } from "../logic/use-prd-doc";
import { mockPhoneWidth } from "../logic/use-wide-board.fixture";
import { OutcomeGraph } from "./outcome-graph";

beforeEach(() => {
  mockPhoneWidth();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as RequestInit).body as string);
}
function cardButton(name: RegExp | string) {
  return within(screen.getByRole("list", { name: "カード" })).getByRole(
    "button",
    { name },
  );
}

it("決めた内容の先に AI への指示を置き、置いたカードを選んで自分の Claude で実行できるようにする", async () => {
  const empty = emptyGraphResponseFixture();
  const placed: GraphResponse = {
    ...empty,
    cards: [
      {
        id: ids.pain,
        kind: "prompt",
        parents: [GRAPH_ROOT_ID],
        instruction: "誰の困りごとかを 3 行で",
        answer: null,
        x: 360,
        y: 0,
        createdAt: 1,
        mine: true,
      },
    ],
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(Response.json(placed));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeGraph roomId="room" signedIn />);
  // 始めは決めた内容を選んであり、そのまま先に書ける。
  expect(
    await screen.findByRole("button", { name: /決めた内容/ }),
  ).toHaveAttribute("aria-pressed", "true");
  fireEvent.change(screen.getByRole("textbox", { name: "AI への指示" }), {
    target: { value: "誰の困りごとかを 3 行で" },
  });
  fireEvent.click(screen.getByRole("button", { name: "置く" }));
  expect(
    await screen.findByRole("link", { name: /自分の Claude で実行/ }),
  ).toHaveAttribute(
    "href",
    expect.stringContaining(encodeURIComponent(ids.pain)),
  );
  expect(fetch.mock.calls[1][0]).toBe("/api/completed-rooms/room/graph");
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({
    action: "create",
    kind: "prompt",
    parents: [GRAPH_ROOT_ID],
    instruction: "誰の困りごとかを 3 行で",
  });
  expect(cardButton(/誰の困りごとかを 3 行で/)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

it("合流させると、選んだカードをすべて親にして置く", async () => {
  const graph = graphResponseFixture();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(graph))
    .mockResolvedValueOnce(Response.json(graph));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeGraph roomId="room" signedIn />);
  fireEvent.click(
    await screen.findByRole("button", { name: /1 画面に絞ると/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "合流させる" }));
  fireEvent.click(cardButton(/モックで良かったところ/));
  fireEvent.click(screen.getByRole("radio", { name: "文脈を足す" }));
  fireEvent.change(screen.getByRole("textbox", { name: "足す文脈" }), {
    target: { value: "学内の掲示板は見られていない" },
  });
  fireEvent.click(screen.getByRole("button", { name: "置く" }));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({
    action: "create",
    kind: "note",
    parents: [ids.mvpOne, ids.mockup],
  });
});

it("回答待ちのカードの先には書かせず、ほかの人のカードは置いた人の AI を待つと示す", async () => {
  const graph = graphResponseFixture();
  const others: GraphResponse = {
    ...graph,
    cards: graph.cards.map((card) =>
      card.id === ids.merge ? { ...card, mine: false } : card,
    ),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async () => Response.json(others)),
  );
  render(<OutcomeGraph roomId="room" signedIn />);
  fireEvent.click(await screen.findByRole("button", { name: /PRD の骨子に/ }));
  expect(screen.queryByRole("button", { name: "置く" })).toBeNull();
  expect(
    screen.queryByRole("link", { name: /自分の Claude で実行/ }),
  ).toBeNull();
  expect(
    screen.getByText("置いた人の AI の回答を待っています。"),
  ).toBeInTheDocument();
});

it("ゲストには、自分のカードの実行の代わりに Google でログインしてつなぐ入口を出す", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(async () => Response.json(graphResponseFixture())),
  );
  const onSignIn = vi.fn(async () => {});
  render(<OutcomeGraph roomId="room" signedIn={false} onSignIn={onSignIn} />);
  fireEvent.click(await screen.findByRole("button", { name: /PRD の骨子に/ }));
  expect(
    screen.queryByRole("link", { name: /自分の Claude で実行/ }),
  ).toBeNull();
  expect(
    screen.getByRole("button", { name: "Google でログインして実行" }),
  ).toBeInTheDocument();
});

it("開いている間は、ほかの人が置いたカードや入った回答を読み直して出す", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const empty = emptyGraphResponseFixture();
  const later = graphResponseFixture();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockImplementation(async () => Response.json(later));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeGraph roomId="room" signedIn />);
  await screen.findByRole("button", { name: /決めた内容/ });
  expect(screen.queryByRole("button", { name: /PRD の骨子に/ })).toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6000);
  });
  expect(
    await screen.findByRole("button", { name: /PRD の骨子に/ }),
  ).toBeInTheDocument();
});

it("読み込めなければ、読み直す操作を出す", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "x" }, { status: 500 }))
    .mockResolvedValueOnce(Response.json(graphResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeGraph roomId="room" signedIn />);
  fireEvent.click(
    await screen.findByRole("button", { name: "もう一度読み込む" }),
  );
  expect(
    await screen.findByRole("button", { name: /PRD の骨子に/ }),
  ).toBeInTheDocument();
});

it("決めていない課題・問い（フリーボードから決めた部屋）は、決めた内容のカードに空の行で出さない", async () => {
  const empty = emptyGraphResponseFixture();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        ...empty,
        source: { issue: "", question: "", idea: "駅前で朝市を開く" },
      }),
    ),
  );
  render(<OutcomeGraph roomId="room" signedIn />);
  const root = await screen.findByRole("button", { name: /決めた内容/ });
  expect(root).toHaveTextContent("駅前で朝市を開く");
  expect(root).not.toHaveTextContent("—");
});

it("成果の PRD にすでに書いた節と AI が書いた版を、PRD の欄で読める", async () => {
  const prd = prdResponseFixture();
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL) =>
        String(input).endsWith("/prd")
          ? Response.json(prd)
          : Response.json(graphResponseFixture()),
      ),
  );
  // 文書の接続の代わり。つないだら、保存済みの節の本文が届いたことにする。
  const connectPrd = (doc: Y.Doc): PrdDocConnection => ({
    awareness: new Awareness(doc),
    onSync: (listener) =>
      queueMicrotask(() => {
        for (const section of prd.sections)
          doc.getText(prdDocTextKey(section.key)).insert(0, section.body);
        listener(true);
      }),
    onStatus: () => {},
    onClosed: () => {},
    destroy: () => {},
  });
  render(<OutcomeGraph roomId="room" signedIn connectPrd={connectPrd} />);
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "PRD" }));
  const ai = prd.sections.find((section) => section.author === "ai");
  if (!ai) throw new Error("AI の節がありません");
  const solution = await screen.findByRole("group", { name: "解決策" });
  // 節の本文は文書がつながってから届くので、出るのを待つ。
  expect(await within(solution).findByText(ai.body)).toBeVisible();
  expect(within(solution).getByText("AI が書きました")).toBeVisible();
});

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { GraphResponse } from "@/contracts/outcome-graph";
import {
  emptyGraphResponseFixture,
  MOCKUP_FIXTURE_IDS,
  mockupGraphResponseFixture,
} from "@/contracts/outcome-graph.fixture";
import { OutcomeMockup } from "./outcome-mockup";

afterEach(() => {
  vi.unstubAllGlobals();
});

function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse((call[1] as RequestInit).body as string);
}
const code = `<html><head><title>マイページ</title></head><body>
<h1>参加した募集</h1><button>取り消す</button></body></html>`;

it("取り込んだ画面を、縮小画像・要約・良かったところつきのカードで並べる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(mockupGraphResponseFixture())),
  );
  render(<OutcomeMockup roomId="room" />);
  const home = await screen.findByRole("article", { name: "ホーム" });
  expect(within(home).getByRole("img")).toHaveAttribute(
    "src",
    `/api/completed-rooms/room/graph/mockups/${MOCKUP_FIXTURE_IDS.home}/image`,
  );
  expect(within(home).getByText(/ボタン: 参加する/)).toBeInTheDocument();
  expect(
    within(home).getByRole("textbox", { name: "ホームの良かったところ" }),
  ).toHaveValue("募集が一目で分かる");
  // 画像の無い画面（コードを貼った）は画像を出さない。
  expect(
    within(screen.getByRole("article", { name: "募集の詳細" })).queryByRole(
      "img",
    ),
  ).not.toBeInTheDocument();
});

it("貼ったコードを要約つきの画面として入れ、キャンバスのカードに加える", async () => {
  const placed: GraphResponse = {
    ...emptyGraphResponseFixture(),
    cards: [
      {
        ...mockupGraphResponseFixture().cards[0],
        instruction: "マイページ",
        mockup: { summary: "見出し: 参加した募集", image: false, liked: "" },
      } as GraphResponse["cards"][number],
    ],
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(emptyGraphResponseFixture()))
    .mockResolvedValueOnce(Response.json(placed));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeMockup roomId="room" />);
  fireEvent.click(await screen.findByText("コードを貼る"));
  fireEvent.change(screen.getByRole("textbox", { name: "画面のコード" }), {
    target: { value: code },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "コードから入れる" }));
  });
  const body = bodyOf(fetch.mock.calls[1]);
  expect(body).toMatchObject({
    action: "mockup",
    title: "マイページ",
    image: null,
  });
  expect(body.summary).toContain("ボタン: 取り消す");
  expect(
    await screen.findByRole("article", { name: "マイページ" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("1 画面を入れました");
});

it("画像を入れると、縮小してから画面として送る", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(emptyGraphResponseFixture()))
    .mockResolvedValue(Response.json(mockupGraphResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  const shrink = vi.fn().mockResolvedValue("data:image/jpeg;base64,AAAA");
  render(<OutcomeMockup roomId="room" shrink={shrink} />);
  const input = await screen.findByLabelText("できた画面を入れる");
  await act(async () => {
    fireEvent.change(input, {
      target: {
        files: [
          new File([new Uint8Array([1])], "home.png", { type: "image/png" }),
        ],
      },
    });
  });
  expect(shrink).toHaveBeenCalledTimes(1);
  expect(bodyOf(fetch.mock.calls[1])).toMatchObject({
    action: "mockup",
    title: "home",
    summary: "",
    image: "data:image/jpeg;base64,AAAA",
  });
  // キャンバスでは、ほかの子と同じく決めた内容の右に置く（線が根の右から出る）。
  expect(bodyOf(fetch.mock.calls[1]).x).toBeGreaterThan(0);
});

it("読めない zip は、分かる言葉で知らせて何も送らない", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json(emptyGraphResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeMockup roomId="room" />);
  const input = await screen.findByLabelText("できた画面を入れる");
  await act(async () => {
    fireEvent.change(input, {
      target: {
        files: [
          new File(["zip ではない"], "stitch.zip", { type: "application/zip" }),
        ],
      },
    });
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "zip を読めませんでした",
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("良かったところは、書き終えて欄を離れたときに送る", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json(mockupGraphResponseFixture()));
  vi.stubGlobal("fetch", fetch);
  render(<OutcomeMockup roomId="room" />);
  const liked = await screen.findByRole("textbox", {
    name: "募集の詳細の良かったところ",
  });
  // 人と同じく、欄に入ってから書く。
  fireEvent.focus(liked);
  fireEvent.change(liked, { target: { value: "参加までが短い" } });
  expect(fetch).toHaveBeenCalledTimes(1);
  await act(async () => {
    fireEvent.blur(liked);
  });
  expect(bodyOf(fetch.mock.calls[1])).toEqual({
    action: "liked",
    cardId: MOCKUP_FIXTURE_IDS.detail,
    liked: "参加までが短い",
  });
});

it("同じ段から、決めた内容を入れた依頼文で Stitch を開ける", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(mockupGraphResponseFixture())),
  );
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  render(<OutcomeMockup roomId="room" />);
  const link = await screen.findByRole("link", { name: /Stitch/ });
  expect(link).toHaveAttribute("href", "https://stitch.google.com/");
  await act(async () => {
    fireEvent.click(link);
  });
  const prompt = writeText.mock.calls[0]?.[0] as string;
  expect(prompt).toContain(emptyGraphResponseFixture().source.idea);
  expect(prompt).toContain("画面のたたき台");
});

it("決めていない課題・問い（フリーボードから決めた部屋）は、Stitch への依頼文に空の見出しで入れない", async () => {
  const graph = mockupGraphResponseFixture();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        ...graph,
        source: { issue: "", question: "", idea: "駅前で朝市を開く" },
      }),
    ),
  );
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  render(<OutcomeMockup roomId="room" />);
  const link = await screen.findByRole("link", { name: /Stitch/ });
  await act(async () => {
    fireEvent.click(link);
  });
  const prompt = writeText.mock.calls[0]?.[0] as string;
  expect(prompt).toContain("駅前で朝市を開く");
  expect(prompt).not.toContain("課題");
  expect(prompt).not.toMatch(/問い/);
});

it("AI を使えない環境では、Stitch へ移る入口を出さず、画面を入れることはできる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json(mockupGraphResponseFixture())),
  );
  render(<OutcomeMockup roomId="room" handoff={false} />);
  expect(
    await screen.findByRole("article", { name: "ホーム" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: /Stitch/ }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("できた画面を入れる")).toBeInTheDocument();
});

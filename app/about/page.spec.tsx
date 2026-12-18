// /about は運営者のページ。誰が運営し、誰が作って書いているかを、人にも検索エンジンや AI にも示す。
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ user: vi.fn() }));
vi.mock("@/lib/session/current-user", () => ({ getCurrentUser: mocks.user }));

import AboutPage, { metadata } from "./page";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function renderPage(next?: string | string[]) {
  return render(await AboutPage({ searchParams: Promise.resolve({ next }) }));
}

function graphOf(container: HTMLElement): Record<string, unknown>[] {
  const script = container.querySelector('script[type="application/ld+json"]');
  return JSON.parse(script?.textContent ?? "{}")["@graph"] ?? [];
}

it("LP と別の title で検索に出し、自身の URL を正とする", () => {
  expect(metadata.title).toBe("運営者情報 | Idea Boost");
  expect(metadata.robots).toEqual({ index: true, follow: true });
  expect(metadata.alternates).toMatchObject({
    canonical: "https://ideaboost.dev/about",
    languages: { en: "https://ideaboost.dev/en/about" },
  });
});

it("運営者・書き手・発信先・問い合わせ先と、数字で見る Idea Boost を出す", async () => {
  mocks.user.mockResolvedValue(null);
  const { container } = await renderPage();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
    "運営者情報",
  );
  expect(screen.getByText("Idea Boost 運営チーム（ギリ学生）")).toBeVisible();
  const author = container.querySelector("#author-jun");
  if (!(author instanceof HTMLElement)) throw new Error("書き手の節がない");
  expect(within(author).getByText("じゅん")).toBeVisible();
  expect(within(author).getByRole("link", { name: "X" })).toHaveAttribute(
    "href",
    "https://x.com/junhat6",
  );
  expect(within(author).getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/junhat6",
  );
  const main = screen.getByRole("main");
  expect(
    within(main).getAllByRole("link", { name: "note" })[0],
  ).toHaveAttribute("href", "https://note.com/giri_gakusei");
  expect(
    within(main).getAllByRole("link", {
      name: "お問い合わせ（Googleフォーム）",
    }).length,
  ).toBeGreaterThan(0);
  // 冒頭で一言とキャッチコピー、もう1本の軸を1か所だけ示す。
  const header = screen.getByRole("heading", { level: 1 }).closest("header");
  expect(header).toHaveTextContent("進行役のいらない、アイデア出しツール");
  expect(header).toHaveTextContent(
    "Google 生まれのデザインスプリントに、進行役はもう要らない。",
  );
  expect(
    screen.getAllByText(/AI 時代だからこそ、アイデアの質を。/),
  ).toHaveLength(1);
  const facts = screen.getByRole("region", { name: "数字で見る Idea Boost" });
  for (const value of ["15ステップ", "84分", "0円", "6文字", "180日"])
    expect(facts).toHaveTextContent(value);
});

it("AboutPage・Organization・Person を JSON-LD で示し、書き手の URL はこのページの節を指す", async () => {
  mocks.user.mockResolvedValue(null);
  const graph = graphOf((await renderPage()).container);
  const byType = (type: string) => graph.find((node) => node["@type"] === type);
  expect(byType("AboutPage")).toMatchObject({
    url: "https://ideaboost.dev/about",
    inLanguage: "ja",
    about: { "@id": "https://ideaboost.dev/#organization" },
  });
  expect(byType("Organization")).toMatchObject({ name: "ギリ学生" });
  expect(byType("Person")).toMatchObject({
    name: "じゅん",
    url: "https://ideaboost.dev/about#author-jun",
    worksFor: { "@id": "https://ideaboost.dev/#organization" },
  });
});

it.each([false, true])(
  "ログイン状態=%sでも、招待から来た人の開始リンクは招待先を保持する",
  async (loggedIn) => {
    mocks.user.mockResolvedValue(loggedIn ? { sub: "user" } : null);
    await renderPage("/invite/ABC123");
    expect(
      screen.getByRole("link", { name: "招待の参加確認へ進む" }),
    ).toHaveAttribute("href", "/invite/ABC123");
  },
);

it("nextが複数指定された場合は通常開始に戻す", async () => {
  mocks.user.mockResolvedValue(null);
  await renderPage(["/invite/ABC123", "/about"]);
  expect(screen.getByRole("link", { name: "無料で始める" })).toHaveAttribute(
    "href",
    "/login?next=%2Fhome",
  );
});

it("専用環境では、設定した運営者名と窓口を出す", async () => {
  vi.stubEnv("OPERATOR_NAME", "株式会社アクメ 情報システム部");
  vi.stubEnv("OPERATOR_CONTACT_URL", "https://intra.acme.co.jp/help");
  mocks.user.mockResolvedValue(null);
  await renderPage();
  expect(screen.getByText("株式会社アクメ 情報システム部")).toBeVisible();
  expect(
    screen.getByRole("link", { name: "お問い合わせ窓口" }),
  ).toHaveAttribute("href", "https://intra.acme.co.jp/help");
});

it("専用環境では、数字で見る Idea Boost にその環境の保存日数を出し、ゲストを使えない環境ではゲストの行を出さない", async () => {
  vi.stubEnv("OUTCOME_RETENTION_DAYS", "30");
  vi.stubEnv("ALLOWED_EMAIL_DOMAINS", "acme.example");
  mocks.user.mockResolvedValue(null);
  await renderPage();
  const facts = screen.getByRole("region", { name: "数字で見る Idea Boost" });
  expect(facts).toHaveTextContent("30日");
  expect(facts).not.toHaveTextContent("180日");
  expect(facts).not.toHaveTextContent("ゲスト");
});

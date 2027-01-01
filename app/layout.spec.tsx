import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const fonts = vi.hoisted(() => ({
  zen: vi.fn(),
  site: vi.fn((_options: Record<string, unknown>) => ({ variable: "site" })),
}));
const language = vi.hoisted(() => ({ value: "en" }));
const currentUser = vi.hoisted(() => ({
  value: null as null | { sub: string; kind: "account" },
}));
const documentLang = vi.hoisted(() => ({ value: null as string | null }));

vi.mock("next/font/google", () => ({
  Zen_Maru_Gothic: fonts.zen,
  Geist_Mono: () => ({ variable: "mono" }),
}));
vi.mock("next/font/local", () => ({ default: fonts.site }));
const fullNoto = vi.hoisted(() => ({ afterLoad: [] as boolean[] }));
vi.mock("@/app/full-noto-font", () => ({
  FullNotoFont: ({ afterLoad }: { afterLoad: boolean }) => {
    fullNoto.afterLoad.push(afterLoad);
    return null;
  },
}));
const provided = vi.hoisted(() => ({ messages: [] as unknown[] }));
vi.mock("@/app/app-messages", () => ({
  AppMessages: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/session/current-user", () => ({
  getCurrentUser: async () => currentUser.value,
}));
vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("next/headers", () => ({
  headers: async () => {
    const headers = new Headers({ "accept-language": language.value });
    if (documentLang.value)
      headers.set("x-ideaboost-document-lang", documentLang.value);
    return headers;
  },
}));
vi.mock("next-intl/server", () => ({
  getLocale: async () => language.value,
  getMessages: async () => ({
    app: { common: {}, routeStatus: {}, login: {} },
  }),
}));
vi.mock("next-intl", () => ({
  NextIntlClientProvider: ({
    children,
    messages,
  }: {
    children: React.ReactNode;
    messages: unknown;
  }) => {
    provided.messages.push(messages);
    return children;
  },
}));

beforeEach(() => {
  vi.resetModules();
  language.value = "en";
  documentLang.value = null;
  currentUser.value = null;
  fullNoto.afterLoad = [];
  provided.messages = [];
});

it.each([
  ["en", "en"],
  ["ja", "ja"],
])(
  "選択された表示言語 %s を文書の lang に設定する",
  async (header, expected) => {
    language.value = header;
    const { default: RootLayout } = await import("./layout");
    const markup = renderToStaticMarkup(
      await RootLayout({ children: <main>ログイン</main> }),
    );
    const document = new DOMParser().parseFromString(markup, "text/html");
    expect(document.documentElement.lang).toBe(expected);
  },
);

it.each([
  ["ja", "en", "en"],
  ["en", "ja", "ja"],
  ["en", "fr", "en"],
])(
  "表示言語 %s でも、URL から決まる文書の言語 %s があればそれを lang にする",
  async (header, pathLang, expected) => {
    language.value = header;
    documentLang.value = pathLang;
    const { default: RootLayout } = await import("./layout");
    const markup = renderToStaticMarkup(
      await RootLayout({ children: <main>本文</main> }),
    );
    const document = new DOMParser().parseFromString(markup, "text/html");
    expect(document.documentElement.lang).toBe(expected);
  },
);

it.each([
  ["公開ページ", "ja"],
  ["ログインや招待の画面", null],
])(
  "ログインしていない人の%sでは、文言に無い文字の Noto を load の後に読む",
  async (_name, lang) => {
    documentLang.value = lang;
    const { default: RootLayout } = await import("./layout");
    const tree = await RootLayout({ children: <main>本文</main> });
    const markup = renderToStaticMarkup(tree);
    expect(fullNoto.afterLoad).toEqual([true]);
    expect(markup).not.toContain("Zen");
    expect(fonts.zen).not.toHaveBeenCalled();
  },
);

it.each([
  ["アプリの画面", null],
  ["公開ページ", "ja"],
])(
  "ログインした人の%sでは、文言に無い文字の Noto を最初から読む",
  async (_name, lang) => {
    documentLang.value = lang;
    currentUser.value = { sub: "user-1", kind: "account" };
    const { default: RootLayout } = await import("./layout");
    renderToStaticMarkup(await RootLayout({ children: <main>本文</main> }));
    expect(fullNoto.afterLoad).toEqual([false]);
  },
);

it("文言の文字だけの Noto を先に読み、ほかの文字は Google の Noto で描く", async () => {
  const { default: RootLayout } = await import("./layout");
  const markup = renderToStaticMarkup(
    await RootLayout({ children: <main>本文</main> }),
  );
  const document = new DOMParser().parseFromString(markup, "text/html");
  expect(document.documentElement.classList.contains("site")).toBe(true);
  expect(fonts.site).toHaveBeenCalledWith(
    expect.objectContaining({
      src: "./fonts/noto-sans-jp-site.woff2",
      variable: "--font-noto-sans-jp-site",
      display: "swap",
      // 先読みすると、最初の表示より前に約 300 KB を取りに行くため。
      preload: false,
      // 自動の代わりの書体（Arial）を挟むと、この Noto に無い記号が Google の Noto より先に Arial で描かれるため。
      adjustFontFallback: false,
    }),
  );
});

it("公開ページを未ログインで開くと、Noto は読み込みが終わってから使い始める", async () => {
  documentLang.value = "ja";
  const { default: RootLayout } = await import("./layout");
  const markup = renderToStaticMarkup(
    await RootLayout({ children: <main>本文</main> }),
  );
  const document = new DOMParser().parseFromString(markup, "text/html");
  expect(document.documentElement.classList.contains("fonts-deferred")).toBe(
    true,
  );
  const script = document.querySelector("head script")?.textContent ?? "";
  expect(script).toContain("fonts-deferred");
  expect(script).toContain("load");
});

it("公開ページでない画面は、最初から文言用の Noto を使う", async () => {
  const { default: RootLayout } = await import("./layout");
  const markup = renderToStaticMarkup(
    await RootLayout({ children: <main>本文</main> }),
  );
  const document = new DOMParser().parseFromString(markup, "text/html");
  expect(document.documentElement.classList.contains("fonts-deferred")).toBe(
    false,
  );
  expect(document.querySelector("head script")).toBeNull();
});

it("ログインした人は、公開ページでも最初から Noto を使う", async () => {
  documentLang.value = "ja";
  currentUser.value = { sub: "user-1", kind: "account" };
  const { default: RootLayout } = await import("./layout");
  const markup = renderToStaticMarkup(
    await RootLayout({ children: <main>本文</main> }),
  );
  const document = new DOMParser().parseFromString(markup, "text/html");
  expect(document.documentElement.classList.contains("fonts-deferred")).toBe(
    false,
  );
});

it.each([
  ["未ログインの公開ページには、使う文言だけ", "ja", null, false],
  ["公開ページでない画面には、全部の文言", null, null, true],
  [
    "ログインした人には、公開ページでも全部の文言",
    "ja",
    { sub: "user-1", kind: "account" as const },
    true,
  ],
])("%sを HTML に載せる", async (_name, lang, user, all) => {
  documentLang.value = lang;
  currentUser.value = user;
  const { default: RootLayout } = await import("./layout");
  renderToStaticMarkup(await RootLayout({ children: <main>本文</main> }));
  const [messages] = provided.messages as { app: object }[];
  expect("login" in messages.app).toBe(all);
});

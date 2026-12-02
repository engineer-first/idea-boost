import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { CompletedRooms } from "./completed-rooms";
import { formatCompletedDate } from "./completed-rooms-content";
import { CompletedRoomsView } from "./completed-rooms-view";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
        onError: (error) => {
          throw error;
        },
      }),
  };
});

afterEach(() => {
  language.value = "ja";
  vi.unstubAllGlobals();
});

const props = {
  loading: false,
  error: null,
  hasMore: false,
  onRefresh: vi.fn(),
  onRetry: vi.fn(),
  onMore: vi.fn(),
};

// 成果の画面と同じく、ホームへのリンクを「ホームへ戻る」と呼ぶ。
it("ホームへのリンクを成果の画面と同じ「ホームへ戻る」で出す", () => {
  render(<CompletedRoomsView {...props} rooms={[]} />);
  expect(screen.getByRole("link", { name: "ホームへ戻る" })).toHaveAttribute(
    "href",
    "/home",
  );
});

// 英語表示で一覧を開くと、見出しから成果の行まで英語で読める。
it("英語表示では過去の成果の一覧を英語で出す", () => {
  language.value = "en";
  render(
    <CompletedRoomsView
      {...props}
      rooms={[
        {
          roomId: "11111111-1111-4111-8111-111111111111",
          idea: "採用したアイデアの本文",
          completedAt: Date.UTC(2026, 11, 1, 7, 57),
          expiresAt: Date.UTC(2027, 4, 30, 7, 57),
        },
      ]}
    />,
  );
  expect(
    screen.getByRole("heading", { level: 1, name: "Past outcomes" }),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
    "href",
    "/home",
  );
  expect(
    screen.getByRole("button", { name: "Get the latest list" }),
  ).toBeVisible();
  expect(screen.getByText("Selected idea")).toBeVisible();
  expect(screen.getByText("Completed (Japan time)")).toBeVisible();
  expect(
    screen.getByText(formatCompletedDate(Date.UTC(2026, 11, 1, 7, 57), "en")),
  ).toHaveTextContent(/^December 1, 2026/);
  expect(screen.getByRole("link", { name: "View outcome" })).toHaveAttribute(
    "href",
    "/completed-rooms/11111111-1111-4111-8111-111111111111",
  );
});

it.each([
  [false, "No past outcomes yet."],
  [
    true,
    "There are no rooms to show on this page. Use “Show next rooms” to see more.",
  ],
] as const)(
  "英語表示で0件のときの案内を英語で出す（続きあり：%s）",
  (hasMore, text) => {
    language.value = "en";
    render(<CompletedRoomsView {...props} hasMore={hasMore} rooms={[]} />);
    expect(screen.getByText(text)).toBeVisible();
  },
);

it.each([
  [
    401,
    "We can’t confirm who you are, so the outcomes can’t be shown. Open this page in the same browser you used when the outcome was saved.",
  ],
  [500, "Couldn’t load past outcomes. Please try “Retry”."],
] as const)(
  "英語表示で取得に失敗した（%s）ときの知らせを英語で出す",
  async (status, text) => {
    language.value = "en";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status })),
    );
    render(<CompletedRooms />);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
  },
);

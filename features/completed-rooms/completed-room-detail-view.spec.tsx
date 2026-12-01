import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import {
  CompletedRoomDetailView,
  type CompletedRoomDetailViewProps,
} from "./completed-room-detail-view";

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
      }),
  };
});

afterEach(() => {
  language.value = "ja";
});

const JAPANESE = /[぀-ヿ一-鿿]/;
const noop = () => {};
function props(
  overrides: Partial<CompletedRoomDetailViewProps> = {},
): CompletedRoomDetailViewProps {
  return {
    room: completedRoomFixture(),
    loading: false,
    error: null,
    expanded: true,
    selected: "idea-decision",
    // 盤面の付箋は利用者の入力なので、盤面の代わりに場面の状態の説明を出す。
    scene: {
      scene: {
        kind: "idea-decision",
        recordedAt: 1790683000000,
        status: "pending",
      },
      board: null,
    },
    sceneLoading: false,
    sceneError: null,
    onRetry: noop,
    onToggle: noop,
    onSelect: noop,
    onSceneRetry: noop,
    ...overrides,
  };
}

it("英語表示では、記録情報・検討の経緯・一覧へのリンクを英語で出す", () => {
  language.value = "en";
  render(<CompletedRoomDetailView {...props()} />);
  const record = screen.getByRole("region", { name: "Record details" });
  expect(record.textContent).not.toMatch(JAPANESE);
  const history = screen.getByRole("button", {
    name: /See how you got here/,
  });
  expect(history).toHaveAttribute("aria-expanded", "true");
  const historyPanel = document.getElementById("completed-history");
  expect(historyPanel?.textContent).not.toMatch(JAPANESE);
  expect(
    screen.getByRole("link", { name: "Back to past outcomes" }),
  ).toHaveAttribute("href", "/completed-rooms");
});

it("英語表示で成果を読めないときも、一覧へのリンクと再取得を英語で出す", () => {
  language.value = "en";
  render(<CompletedRoomDetailView {...props({ room: null })} />);
  expect(
    screen.getByRole("link", { name: "Back to past outcomes" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("alert").textContent).not.toMatch(JAPANESE);
  expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
});

it("日本語表示はこれまでどおりの文言で出す", () => {
  render(<CompletedRoomDetailView {...props()} />);
  expect(screen.getByRole("region", { name: "記録情報" })).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /検討の経緯を見る/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "過去の成果の一覧へ" }),
  ).toBeInTheDocument();
});

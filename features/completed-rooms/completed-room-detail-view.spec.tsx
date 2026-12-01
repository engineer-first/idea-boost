import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  completedBoardFixture,
  completedRoomFixture,
} from "@/contracts/completed-rooms.fixture";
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

// 付箋の本文とグループ名は利用者の入力なので、英字にして画面の固定文言だけを見る。
function englishBoard(phase: 1 | 3, empty = false) {
  const board = completedBoardFixture({ phase });
  board.notes = empty
    ? []
    : board.notes.map((note, index) => ({
        ...note,
        content: `note ${index}`,
        excluded: index === 1,
      }));
  board.groups = board.groups.map((group) => ({ ...group, name: "Starters" }));
  board.decisions = empty
    ? []
    : [{ phase, noteId: board.notes[0].id, content: board.notes[0].content }];
  return board;
}

it.each([
  ["2軸の配置", englishBoard(3)],
  ["グループの配置", englishBoard(1)],
  ["付箋が0枚の場面", englishBoard(1, true)],
])(
  "英語表示で検討の経緯の%sを開くと、配置図と付箋の全文の文言も英語で出す",
  (_label, board) => {
    language.value = "en";
    render(
      <CompletedRoomDetailView
        {...props({
          scene: {
            scene: {
              kind: "idea-decision",
              recordedAt: 1790683000000,
              status: "saved",
            },
            board,
          },
        })}
      />,
    );
    const history = document.getElementById("completed-history");
    expect(history?.textContent).not.toMatch(JAPANESE);
    for (const element of document.querySelectorAll("[aria-label]"))
      expect(element.getAttribute("aria-label")).not.toMatch(JAPANESE);
  },
);

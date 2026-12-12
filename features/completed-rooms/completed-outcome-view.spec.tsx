import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { CompletedBoard } from "@/contracts/completed-rooms";
import {
  completedBoardFixture,
  completedRoomFixture,
} from "@/contracts/completed-rooms.fixture";
import { nextStepFixture } from "@/contracts/outcome-follow-through.fixture";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { CompletedHistoryView } from "./completed-history-view";
import {
  CompletedOutcomeView,
  type CompletedOutcomeViewProps,
} from "./completed-outcome-view";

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
function historyOf(status: "pending" | "saved", board: CompletedBoard | null) {
  const room = completedRoomFixture();
  return (
    <div id="completed-history">
      <CompletedHistoryView
        scenes={room.scenes}
        boards={{
          "problem-grouping": {
            status: "loaded",
            response: {
              scene: {
                kind: "problem-grouping",
                recordedAt: 1790683000000,
                status,
              },
              board,
            },
          },
        }}
        selectedIndex={0}
        onSelect={noop}
        onRetry={noop}
      />
    </div>
  );
}
function props(
  overrides: Partial<CompletedOutcomeViewProps> = {},
): CompletedOutcomeViewProps {
  return {
    room: completedRoomFixture(),
    loading: false,
    error: null,
    // 盤面の付箋は利用者の入力なので、盤面の代わりに場面の状態の説明を出す。
    history: historyOf("pending", null),
    onOpenHistory: noop,
    onRetry: noop,
    ...overrides,
  };
}

it("英語表示では、検討の経緯の入口と経緯の中身を英語で出す", () => {
  language.value = "en";
  render(<CompletedOutcomeView {...props()} />);
  expect(
    screen.getByRole("button", { name: /See how you got here/ }),
  ).toBeInTheDocument();
  const historyPanel = document.getElementById("completed-history");
  expect(historyPanel?.textContent).not.toMatch(JAPANESE);
});

it("経緯を開けないとき（入口を渡さない）は、検討の経緯の入口を出さない", () => {
  render(<CompletedOutcomeView {...props({ onOpenHistory: undefined })} />);
  expect(screen.queryByRole("button", { name: "検討の経緯を見る" })).toBeNull();
});

it("英語表示で成果を読めないときも、一覧へのリンクと再取得を英語で出す", () => {
  language.value = "en";
  render(<CompletedOutcomeView {...props({ room: null })} />);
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
      <CompletedOutcomeView
        {...props({ history: historyOf("saved", board) })}
      />,
    );
    const history = document.getElementById("completed-history");
    expect(history?.textContent).not.toMatch(JAPANESE);
    for (const element of document.querySelectorAll("[aria-label]"))
      expect(element.getAttribute("aria-label")).not.toMatch(JAPANESE);
  },
);

it("英語表示では、成果をコピーした文の次の一歩も英語の書き方で入れる", async () => {
  language.value = "en";
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <CompletedOutcomeView
      {...props()}
      nextSteps={[
        nextStepFixture({
          owner: "Sam",
          action: "ask five classmates",
          due: "2026-12-08",
          status: "doing",
        }),
        nextStepFixture({
          id: "4c6f1d2e-8a1b-4c3d-9e7f-0a1b2c3d4e5f",
          owner: "Kim",
          action: "draft the notice",
          due: null,
          status: "dropped",
        }),
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Copy results" }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  expect(writeText.mock.calls[0][0]).toContain(
    "What to try next\n- On Tue, Dec 8, Sam will ask five classmates (In progress)\n- Kim will draft the notice (Dropped)\n",
  );
});

it("決めたアイデアだけの部屋（フリーボード）は、課題と問いの欄を空で出さず、コピーする文にも入れない", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  render(
    <CompletedOutcomeView
      {...props({
        room: completedRoomFixture({
          idea: "駅前で朝市を開く",
          decisions: [
            { phase: 3, noteId: "idea", content: "駅前で朝市を開く" },
          ],
          scenes: [
            {
              kind: "idea-decision",
              recordedAt: 1790683000000,
              status: "pending",
            },
          ],
        }),
      })}
    />,
  );
  expect(screen.getAllByText("駅前で朝市を開く").length).toBeGreaterThan(0);
  expect(screen.queryByText("決定した課題")).not.toBeInTheDocument();
  expect(screen.queryByText("決定した問い")).not.toBeInTheDocument();
  expect(screen.queryByText("課題・問いを見返す")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "成果をコピー" }));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  const text = writeText.mock.calls[0][0] as string;
  expect(text).toContain("3. 採用したアイデア\n駅前で朝市を開く");
  expect(text).not.toContain("決定した課題");
  expect(text).not.toContain("決定した問い");
});

it("1 人で完了した部屋は、見返す成果の見出しで「チーム」と言わない", () => {
  render(
    <CompletedOutcomeView
      {...props({ room: completedRoomFixture({ solo: true }) })}
    />,
  );
  expect(
    screen.getByRole("heading", { level: 1, name: "決めた成果" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("チームで決めた成果")).not.toBeInTheDocument();
});

it("「盤面を開く」は見出しの横に置き、読めたときも過去の成果の一覧へ戻れる", () => {
  render(
    <CompletedOutcomeView
      {...props({
        openBoard: <button type="button">盤面を開く</button>,
      })}
    />,
  );
  const heading = screen.getByRole("heading", { level: 1 });
  const open = screen.getByRole("button", { name: "盤面を開く" });
  // 見出しと同じ行（見出しの次）にあり、保存・共有の欄より前に来る。
  expect(heading.nextElementSibling).toBe(open);
  expect(
    open.compareDocumentPosition(
      screen.getByRole("heading", { name: "成果を保存・共有する" }),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "過去の成果の一覧へ" }),
  ).toHaveAttribute("href", "/completed-rooms");
});

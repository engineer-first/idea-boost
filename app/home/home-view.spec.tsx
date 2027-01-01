// ホーム template の単体テスト。
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/features/room-lifecycle/logic/room-creation-storage", () => ({
  readRoomCreationIntent: vi.fn().mockResolvedValue(null),
  listRoomCreationIntents: vi.fn().mockResolvedValue([]),
  subscribeRoomCreations: () => () => {},
}));

// CreateRoomSection / JoinRoomSection の Server Actions は描画だけでは
// 呼ばれないため、ここではモックせずそのまま import する。作成の受付だけは押して確かめる。
const issue = vi.hoisted(() => vi.fn());
vi.mock("@/features/room-lifecycle/logic/actions", async (original) => ({
  ...(await original<object>()),
  issueRoomCreation: issue,
}));

import { OUTCOME_NOTE_COLORS } from "@/features/room";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { HomeView } from "./home-view";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ rooms: [], nextCursor: null })),
  );
  // 自分でカスタマイズを開くと、外に出した一覧を見える所まで送る。jsdom はスクロールを持たない。
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

function renderView(
  overrides: Partial<React.ComponentProps<typeof HomeView>> = {},
) {
  return render(
    <HomeView
      currentUserId="11111111-1111-4111-8111-111111111111"
      accountLinkStatus="guest"
      {...overrides}
    />,
  );
}

describe("HomeView", () => {
  // 作成・参加処理の成功/失敗は room-lifecycle の container spec で検証する。
  // ここではホームから両方の操作を始められることを守る。
  it("ルーム作成と招待コードによる参加の入口を同時に提供する", async () => {
    renderView();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "新しいルームを作成" }),
      ).toBeEnabled(),
    );
    expect(screen.getByRole("textbox", { name: "招待コード" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "参加する" })).toBeDisabled();
  });

  it("作成を押すとホームの上に開始待ちを重ね、作れなければホームへ戻す", async () => {
    let fail = (_: unknown) => {};
    issue.mockReturnValue(
      new Promise((resolve) => {
        fail = resolve;
      }),
    );
    renderView();
    fireEvent.click(
      await screen.findByRole("button", { name: "新しいルームを作成" }),
    );
    const preview = await screen.findByTestId("room-creating-preview");
    // スクロールする枠の外に置き、ホームの位置に左右されない。
    expect(screen.getByTestId("home-view")).not.toContainElement(preview);
    await act(async () => fail({ ok: false }));
    await waitFor(() => expect(preview).not.toBeInTheDocument());
  });

  it("招待された人の入口は、見出しの頭の言葉だけで分かり、説明文を出さない", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 2, name: "招待された方" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/共有された英数字6桁/)).toBeNull();
  });

  it("見出しの一言を出さなくても、ページの見出しを読み上げで辿れる", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "ホーム" }),
    ).toBeInTheDocument();
  });

  it("error があるとき role=alert で表示する", () => {
    renderView({
      error:
        "参加できるルームが見つかりません。ルームが終了したか、招待コードが無効な可能性があります。招待元に確認してください。",
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "参加できるルームが見つかりません。ルームが終了したか、招待コードが無効な可能性があります。招待元に確認してください。",
    );
  });

  it("外されて戻ったときの案内は閉じられ、再読み込みで出し直さないよう URL から外す", () => {
    window.history.replaceState(null, "", "/home?notice=removed");
    renderView({ notice: "removed" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "ほかの参加者にルームから外されました",
    );
    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("error が無いとき alert は出ない", () => {
    renderView();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
it("過去の成果はホーム内に取得せず、同じタブの専用一覧へのリンクで案内する", () => {
  renderView();
  const history = screen.getByRole("link", { name: /過去の成果を見る/ });
  expect(history).toHaveAttribute("href", "/completed-rooms");
  expect(history).not.toHaveAttribute("target", "_blank");
  expect(history).not.toHaveAttribute("aria-expanded");
  expect(
    screen.queryByRole("button", { name: "最新の一覧を取得" }),
  ).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

it("ゲストの連携入口より前に作成・参加の主操作と成果のリンクを配置する", async () => {
  renderView({ accountLinkStatus: "guest" });
  const link = screen.getByRole("button", {
    name: "Googleと連携する",
  });
  for (const primary of [
    await screen.findByRole("button", { name: "新しいルームを作成" }),
    screen.getByRole("button", { name: "参加する" }),
    screen.getByRole("navigation", { name: "過去の成果" }),
  ]) {
    expect(
      primary.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }
});

it("Googleでログインした本人には、アカウントの記録から最近のルームを出す", async () => {
  const roomId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        rooms: [{ roomId, label: "チームA", status: "active" }],
      }),
    ),
  );
  renderView({ accountLinkStatus: "linked" });
  expect(
    await screen.findByRole("region", { name: "最近のルーム" }),
  ).toHaveTextContent("チームA");
  expect(fetch).toHaveBeenCalledWith("/api/recent-rooms", {
    cache: "no-store",
  });
});

it("ゲストにはアカウントの記録を読みに行かない", async () => {
  renderView({ accountLinkStatus: "guest" });
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "新しいルームを作成" }),
    ).toBeEnabled(),
  );
  expect(fetch).not.toHaveBeenCalledWith(
    "/api/recent-rooms",
    expect.anything(),
  );
});

it("自分でカスタマイズを開くと、流れの一覧は盤面と作成の欄の後ろに出る", async () => {
  renderView();
  fireEvent.click(screen.getByRole("button", { name: "自分でカスタマイズ" }));
  const option = await screen.findByRole("radio", {
    name: /課題からアイデアまで/,
  });
  const board = screen.getByRole("img", {
    name: "これからすることとできあがりの例",
  });
  const create = screen.getByRole("button", { name: "新しいルームを作成" });
  for (const before of [board, create])
    expect(
      before.compareDocumentPosition(option) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  expect(create.closest("[data-testid=home-create-room]")).not.toContainElement(
    option,
  );
});

it("完了したルームの付箋は、開いた盤面で決めたアイデアと同じ色にする", () => {
  const { container } = renderView();
  const colored = container.querySelector<HTMLElement>(
    '[style*="--home-note-completed"]',
  );
  expect(colored?.style.getPropertyValue("--home-note-completed")).toBe(
    NOTE_COLOR_STYLES[OUTCOME_NOTE_COLORS.idea].backgroundColor,
  );
});

// 共通ヘッダーのプレゼンテーション層テスト。
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const navigationMocks = vi.hoisted(() => ({ pathname: "/home" }));
const displayNameMocks = vi.hoisted(() => ({
  load: vi.fn(async () => ({ ok: true, name: "保存済みの名前" })),
  save: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationMocks.pathname,
}));

vi.mock("@/features/auth/logic/display-name-actions", () => ({
  loadDisplayName: displayNameMocks.load,
  saveDisplayName: displayNameMocks.save,
}));

vi.mock("@/features/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth")>()),
  signOut: vi.fn(),
}));

import { AppHeader } from "@/app/app-header";
import { UserMenu } from "@/app/user-menu";
import { signOut } from "@/features/auth";
import {
  readLastRoom,
  rememberLastRoom,
} from "@/lib/room-client/last-room-storage";

// DOMの操作を検証するため、next/dynamicの読み込み完了を待つ。
// 初期bundleへの混入とSSRはproduction buildのHTTP/ブラウザ検証で確認する。
async function renderHeader(ui: ReactElement) {
  await import("./user-menu");
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(ui);
  });
  return result;
}

describe("AppHeader", () => {
  beforeEach(() => {
    navigationMocks.pathname = "/home";
  });

  it("data-testid=app-header で描画される", async () => {
    await renderHeader(<AppHeader userName="田中太郎" />);
    expect(screen.getByTestId("app-header")).toBeInTheDocument();
  });

  it("左に Idea Boost を表示する", async () => {
    await renderHeader(<AppHeader userName="田中太郎" />);
    expect(screen.getByTestId("app-header-brand")).toHaveTextContent(
      "Idea Boost",
    );
  });

  it.each(["/home", "/completed-rooms", "/shared-outcomes", "/feedback"])(
    "ルームの外（%s）では左上の Idea Boost ロゴからログイン中でも見られる LP へ移動できる",
    async (pathname) => {
      navigationMocks.pathname = pathname;
      await renderHeader(<AppHeader userName="田中太郎" />);
      const link = screen.getByRole("link", { name: "Idea Boost" });
      expect(link).toHaveAttribute("href", "/?view=lp");
      expect(link).toBe(screen.getByTestId("app-header-brand"));
    },
  );

  it.each([
    "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/start",
    "/invite/ABC123",
    "/team-device",
  ])(
    "ルームに入る途中（%s）では左上の Idea Boost ロゴをリンクにしない",
    async (pathname) => {
      navigationMocks.pathname = pathname;
      await renderHeader(<AppHeader userName="田中太郎" />);
      expect(
        screen.queryByRole("link", { name: "Idea Boost" }),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId("app-header-brand")).toHaveTextContent(
        "Idea Boost",
      );
    },
  );

  it("ブランド名の前に LP と同じアイコンを添える", async () => {
    await renderHeader(<AppHeader userName="田中太郎" />);
    const icon = screen
      .getByTestId("app-header-brand")
      .querySelector("img[src='/brand/ideaboost-icon-96.png']");
    expect(icon).not.toBeNull();
    // 名前はテキストで読めるので、アイコンは読み上げない。
    expect(icon).toHaveAttribute("alt", "");
  });

  it("ユーザー名をメニューのボタン内に表示し、読み上げ名も見えている名前から始める", async () => {
    await renderHeader(<AppHeader userName="田中太郎" />);
    expect(screen.getByTestId("app-header-user-name")).toHaveTextContent(
      "田中太郎",
    );
    // 音声入力で見えている名前を言っても押せるよう、読み上げ名に表示名を含める（WCAG 2.5.3）。
    expect(
      screen.getByRole("button", { name: "田中太郎 ユーザーメニュー" }),
    ).toHaveTextContent("田中太郎");
  });

  it("メールアドレスは表示しない", async () => {
    await renderHeader(<AppHeader userName="田中太郎" />);
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });

  it("userName が空ならユーザー名は描画しない", async () => {
    await renderHeader(<AppHeader userName="" />);
    expect(
      screen.queryByTestId("app-header-user-name"),
    ).not.toBeInTheDocument();
    // アイコンだけのときは、メニューであることだけを読み上げる。
    expect(
      screen.getByRole("button", { name: "ユーザーメニュー" }),
    ).toBeInTheDocument();
  });

  it("進行中のルームボードでは共通ヘッダーを表示しない", async () => {
    navigationMocks.pathname = "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    await renderHeader(<AppHeader userName="田中太郎" />);

    expect(screen.queryByTestId("app-header")).not.toBeInTheDocument();
  });

  it.each(["/", "/en", "/about", "/en/about"])(
    "LP・運営者のページ（%s）では LP 自身のヘッダーを使うため共通ヘッダーを表示しない",
    async (pathname) => {
      navigationMocks.pathname = pathname;

      await renderHeader(<AppHeader userName="田中太郎" />);

      expect(screen.queryByTestId("app-header")).not.toBeInTheDocument();
    },
  );

  it.each([
    "/guides",
    "/guides/brainstorming",
    "/en/guides",
    "/en/guides/brainstorming",
  ])(
    "解説ページ（%s）では解説ページ自身のヘッダーを使うため共通ヘッダーを表示しない",
    async (pathname) => {
      navigationMocks.pathname = pathname;

      await renderHeader(<AppHeader userName="田中太郎" />);

      expect(screen.queryByTestId("app-header")).not.toBeInTheDocument();
    },
  );

  it("/guides で始まるだけの別の画面では共通ヘッダーを表示する", async () => {
    navigationMocks.pathname = "/guidesx";

    await renderHeader(<AppHeader userName="田中太郎" />);

    expect(screen.getByTestId("app-header")).toBeInTheDocument();
  });

  it("スプリント開始前のロビーでは共通ヘッダーを表示する", async () => {
    navigationMocks.pathname =
      "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/start";

    await renderHeader(<AppHeader userName="田中太郎" />);

    expect(screen.getByTestId("app-header")).toBeInTheDocument();
  });
});

it("ログアウト送信時にブラウザの候補を消す", async () => {
  const userId = "11111111-1111-4111-8111-111111111111";
  rememberLastRoom(userId, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  navigationMocks.pathname = "/home";
  await renderHeader(<AppHeader userName="田中" />);
  fireEvent.click(
    screen.getByRole("button", { name: "田中 ユーザーメニュー" }),
  );
  const form = screen
    .getByRole("button", { name: "ログアウト" })
    .closest("form");
  if (!form) throw new Error("ログアウトフォームがありません");
  fireEvent.submit(form);
  expect(readLastRoom(userId)).toBeNull();
});
it("控えめなユーザーメニューから表示名の変更を開ける", async () => {
  navigationMocks.pathname = "/home";
  await renderHeader(
    <AppHeader
      userName="はな"
      currentUserId="11111111-1111-4111-8111-111111111111"
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
    {
      button: 0,
      ctrlKey: false,
    },
  );
  expect(
    await screen.findByRole("button", { name: "表示名を変更" }),
  ).toBeInTheDocument();
});

// 共通ヘッダーを出す画面。LP（/about）は LP 自身のヘッダーを使うので含めない。
const headerPaths = [
  "/home",
  "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/start",
  "/invite/ABC123",
  "/shared-outcomes",
];

it("UserMenuのログアウトは渡されたアクションを呼ぶ", async () => {
  const signOutAction = vi.fn(async () => {});
  render(
    <UserMenu
      userName="はな"
      isHome={false}
      sessionKind="account"
      signOutAction={signOutAction}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
  await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
});

it.each(
  headerPaths.flatMap((pathname) =>
    (["guest", "account"] as const).map((sessionKind) => ({
      pathname,
      sessionKind,
      lastItem:
        sessionKind === "guest"
          ? "このブラウザから本人情報を消す"
          : "ログアウト",
    })),
  ),
)(
  "$pathnameの$sessionKindのメニューはホームだけに改名と説明の入口を出し、サインアウトとアカウントの削除を末尾に置く",
  async ({ pathname, sessionKind, lastItem }) => {
    navigationMocks.pathname = pathname;
    await renderHeader(
      <AppHeader
        userName="はな"
        sessionKind={sessionKind}
        currentUserId="11111111-1111-4111-8111-111111111111"
      />,
    );
    const trigger = screen.getByRole("button", {
      name: "はな ユーザーメニュー",
    });
    expect(trigger).toHaveTextContent("はな");
    expect(trigger.tagName).toBe("BUTTON");
    expect(trigger).not.toBeDisabled();
    expect(trigger.tabIndex).toBe(0);
    trigger.focus();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    if (pathname === "/home") {
      expect(
        screen.getByRole("button", { name: "表示名を変更" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Idea Boostについて" }),
      ).toHaveAttribute("href", "/?view=lp");
    } else {
      expect(
        screen.queryByRole("button", { name: "表示名を変更" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Idea Boostについて" }),
      ).not.toBeInTheDocument();
    }
    const menu = within(screen.getByRole("dialog"));
    const items = menu.getAllByRole("button");
    expect(items.at(-2)).toHaveAccessibleName(lastItem);
    expect(items.at(-1)).toHaveAccessibleName("アカウントを削除");
    expect(
      menu.queryByRole("link", { name: "アカウントを削除" }),
    ).not.toBeInTheDocument();
  },
);

it("ホームで表示名変更を選ぶと保存済みの名前を編集できる", async () => {
  navigationMocks.pathname = "/home";
  await renderHeader(
    <AppHeader
      userName="はな"
      currentUserId="11111111-1111-4111-8111-111111111111"
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "表示名を変更" }));
  expect(
    await screen.findByRole("dialog", { name: "表示名を変更" }),
  ).toBeInTheDocument();
  expect(
    await screen.findByDisplayValue("保存済みの名前"),
  ).toHaveAccessibleName("表示名");
});

it("メニューを開いてから別画面へ移動し、ホームへ戻っても自動で開かない", async () => {
  navigationMocks.pathname = "/home";
  const props = {
    userName: "はな",
    currentUserId: "11111111-1111-4111-8111-111111111111",
  };
  const { rerender } = await renderHeader(<AppHeader {...props} />);
  fireEvent.click(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
  );
  await screen.findByRole("button", { name: "表示名を変更" });
  navigationMocks.pathname =
    "/rooms/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/start";
  rerender(<AppHeader {...props} />);
  expect(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
  ).toHaveAttribute("aria-expanded", "false");
  navigationMocks.pathname = "/home";
  rerender(<AppHeader {...props} />);
  expect(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "表示名を変更" }),
  ).not.toBeInTheDocument();
});

it("ホームのユーザーメニューの Idea Boost は運営者のページでなく LP を開く", async () => {
  navigationMocks.pathname = "/home";
  await renderHeader(<AppHeader userName="はな" />);
  fireEvent.click(
    screen.getByRole("button", { name: "はな ユーザーメニュー" }),
  );
  expect(
    await screen.findByRole("link", { name: "Idea Boostについて" }),
  ).toHaveAttribute("href", "/?view=lp");
  expect(
    screen.queryByRole("link", { name: /運営者/ }),
  ).not.toBeInTheDocument();
  expect(
    screen
      .getAllByRole("link")
      .some((link) => link.getAttribute("href") === "/about"),
  ).toBe(false);
});

describe("本人情報の削除確認", () => {
  beforeEach(() => {
    vi.mocked(signOut).mockClear();
  });
  it.each(headerPaths)(
    "%sのゲストは確認して消すまでsignOutを送信しない",
    async (pathname) => {
      navigationMocks.pathname = pathname;
      await renderHeader(<AppHeader userName="はな" sessionKind="guest" />);
      expect(
        screen.queryByRole("button", { name: "ログアウト" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: "このブラウザから本人情報を消す",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "ログアウト" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      ).toHaveTextContent("はな");
      fireEvent.click(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      );
      const removal = screen.getByRole("button", {
        name: "このブラウザから本人情報を消す",
      });
      removal.focus();
      fireEvent.click(removal);
      const dialog = await screen.findByRole("alertdialog", {
        name: "本人情報を消しますか？",
      });
      expect(dialog).toHaveTextContent(
        "消すと、このブラウザからルームや成果に戻れなくなります。",
      );
      expect(signOut).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole("button", { name: "消す" }));
      await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    },
  );
  it.each(headerPaths)(
    "%sの削除確認をキャンセルすると本人情報を維持する",
    async (pathname) => {
      navigationMocks.pathname = pathname;
      await renderHeader(<AppHeader userName="はな" sessionKind="guest" />);
      expect(
        screen.queryByRole("button", {
          name: "このブラウザから本人情報を消す",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "ログアウト" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      ).toHaveTextContent("はな");
      fireEvent.click(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      );
      const removal = screen.getByRole("button", {
        name: "このブラウザから本人情報を消す",
      });
      removal.focus();
      fireEvent.click(removal);
      const dialog = await screen.findByRole("alertdialog", {
        name: "本人情報を消しますか？",
      });
      fireEvent.click(
        within(dialog).getByRole("button", { name: "キャンセル" }),
      );
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(signOut).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "はな ユーザーメニュー" }),
        ).toHaveFocus(),
      );
    },
  );
  it.each(headerPaths)(
    "%sのアカウントの削除をやめると、何も消さず名前のボタンへフォーカスを戻す",
    async (pathname) => {
      navigationMocks.pathname = pathname;
      await renderHeader(
        <AppHeader
          userName="はな"
          sessionKind="account"
          currentUserId="11111111-1111-4111-8111-111111111111"
        />,
      );
      fireEvent.click(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "アカウントを削除" }));
      const dialog = await screen.findByRole("alertdialog", {
        name: "アカウントを削除しますか？",
      });
      fireEvent.click(within(dialog).getByRole("button", { name: "やめる" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "はな ユーザーメニュー" }),
        ).toHaveFocus(),
      );
    },
  );
  it.each(headerPaths)(
    "%sのaccountは確認なしでログアウトを送信する",
    async (pathname) => {
      navigationMocks.pathname = pathname;
      await renderHeader(<AppHeader userName="はな" sessionKind="account" />);
      expect(
        screen.queryByRole("button", { name: "ログアウト" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: "このブラウザから本人情報を消す",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      ).toHaveTextContent("はな");
      fireEvent.click(
        screen.getByRole("button", { name: "はな ユーザーメニュー" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "ログアウト" }));
      await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    },
  );
});

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { UserMenu } from "./user-menu";

const meta = {
  title: "App/UserMenu",
  component: UserMenu,
  args: {
    userName: "はな",
    isHome: true,
    currentUserId: "11111111-1111-4111-8111-111111111111",
    signOutAction: fn(),
    deleteAccountAction: fn(),
  },
  decorators: [
    (Story) => (
      <div className="flex items-center gap-3">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof UserMenu>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SavedName: Story = {};
export const Unset: Story = { args: { userName: "" } };
export const LongName: Story = { args: { userName: "あ".repeat(40) } };
// 表示名は上限15文字。PC 幅のヘッダーでは、上限の名前を「…」で切らずに最後まで出す。
// 「…」で切れた要素も visible と判定されるため、はみ出していないことを確かめる。
export const MaxLengthName: Story = {
  args: { userName: "ながいなまえのじぶんのなまえだ" },
  play: async ({ canvasElement }) => {
    const name = within(canvasElement).getByText(
      "ながいなまえのじぶんのなまえだ",
    );
    await expect(name).toBeVisible();
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  },
};

export const Guest: Story = { args: { sessionKind: "guest" } };

export const Account: Story = { args: { sessionKind: "account" } };
export const NonHomeGuest: Story = {
  args: { isHome: false, sessionKind: "guest" },
};
export const NonHomeAccount: Story = {
  args: { isHome: false, sessionKind: "account" },
};
export const GuestMenuOpen: Story = {
  args: { sessionKind: "guest" },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "はな ユーザーメニュー",
      }),
    );
  },
};
export const NonHomeMenuOpen: Story = {
  ...GuestMenuOpen,
  args: { isHome: false, sessionKind: "account" },
};

export const AccountMenuOpen: Story = {
  ...GuestMenuOpen,
  args: { sessionKind: "account" },
};
export const NonHomeGuestMenuOpen: Story = {
  ...GuestMenuOpen,
  args: { isHome: false, sessionKind: "guest" },
};
export const GuestRemovalConfirmation: Story = {
  args: { sessionKind: "guest" },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      body.getByRole("button", { name: "はな ユーザーメニュー" }),
    );
    await userEvent.click(
      body.getByRole("button", { name: "このブラウザから本人情報を消す" }),
    );
    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", { name: "本人情報を消しますか？" }),
      ).toBeVisible();
    });
  },
};
export const AccountDeletionConfirmation: Story = {
  args: { isHome: false, sessionKind: "account" },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      body.getByRole("button", { name: "はな ユーザーメニュー" }),
    );
    await userEvent.click(
      body.getByRole("button", { name: "アカウントを削除" }),
    );
    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", { name: "アカウントを削除しますか？" }),
      ).toBeVisible();
    });
  },
};

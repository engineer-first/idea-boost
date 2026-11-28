import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { GUEST_IDENTITY_UNAVAILABLE_ACTION_MESSAGE } from "../logic/guest-identity-message";
import { InviteCodeDialogView } from "./invite-code-dialog-view";

const meta = {
  title: "RoomLifecycle/InviteCodeDialog",
  component: InviteCodeDialogView,
  parameters: { layout: "fullscreen" },
  args: {
    inviteCode: "ABC234",
    hostName: "田中太郎",
    open: true,
    pending: false,
    onOpenChange: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof InviteCodeDialogView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// テーマが設定されたルーム。招待コードの代わりにテーマで入る先を確かめる。
export const WithTheme: Story = {
  args: {
    roomName: "部活の連絡が届かない",
  },
};

// 参加処理中（多重押下防止でボタンが無効・文言が「参加中…」）。
export const Joining: Story = {
  args: {
    pending: true,
  },
};

export const IdentityUnavailable: Story = {
  args: {
    message: GUEST_IDENTITY_UNAVAILABLE_ACTION_MESSAGE,
  },
};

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

// 長いテーマ。スマホ縦（360）でテーマと見出しが語の途中で折り返さないことを見る。
export const WithLongTheme: Story = {
  args: {
    roomName: "朝練の生徒が通学バスで毎日座れず重い荷物で立ち続ける問題",
  },
};

// 区切りの無い上限30文字のテーマ（カタカナの複合語）。スマホ縦（360）でダイアログが画面の右へはみ出さないことを見る。
export const WithUnbrokenTheme: Story = {
  args: {
    roomName: "アプリケーションユーザーインターフェースデザインガイドライン",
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

// 参加できなかった理由は、押したボタンのあるダイアログの中に出す。
export const JoinFailed: Story = {
  args: {
    message:
      "参加できるルームが見つかりません。ルームが終了したか、招待コードが無効な可能性があります。招待元に確認してください。",
  },
};

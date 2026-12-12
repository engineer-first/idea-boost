import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { AccountDeletionMenuItemView } from "./account-deletion-menu-item-view";

const meta = {
  title: "Auth/AccountDeletionMenuItemView",
  component: AccountDeletionMenuItemView,
  args: {
    confirming: false,
    pending: false,
    error: null,
    onConfirmingChange: fn(),
    onConfirm: fn(),
    className: "min-h-11 w-80 justify-start gap-3 px-2",
  },
} satisfies Meta<typeof AccountDeletionMenuItemView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Confirming: Story = { args: { confirming: true } };
export const Pending: Story = { args: { confirming: true, pending: true } };
export const Failed: Story = {
  args: {
    confirming: true,
    error:
      "削除を完了できませんでした。接続を確認して、もう一度お試しください。",
  },
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  AccountDeletedView,
  AccountDeletionView,
} from "./account-deletion-view";

const meta = {
  title: "Auth/AccountDeletionView",
  component: AccountDeletionView,
  args: {
    sessionKind: "account",
    confirming: false,
    pending: false,
    error: null,
    onConfirmingChange: () => {},
    onConfirm: () => {},
  },
} satisfies Meta<typeof AccountDeletionView>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
export const Guest: StoryObj<typeof meta> = { args: { sessionKind: "guest" } };
export const Confirming: StoryObj<typeof meta> = { args: { confirming: true } };
export const Pending: StoryObj<typeof meta> = { args: { pending: true } };
export const Failed: StoryObj<typeof meta> = {
  args: {
    error:
      "削除を完了できませんでした。接続を確認して、もう一度お試しください。",
  },
};
export const Deleted: StoryObj<typeof meta> = {
  render: () => <AccountDeletedView />,
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { DeleteRoomDialog } from "./delete-room-dialog";

const meta = {
  title: "SharedOutcomes/DeleteRoomDialog",
  component: DeleteRoomDialog,
  args: {
    roomLabel: "週次定例のふりかえり",
    deleting: false,
    error: null,
    onConfirm: fn(),
    defaultOpen: true,
  },
} satisfies Meta<typeof DeleteRoomDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Confirm: Story = {};
export const Deleting: Story = { args: { deleting: true } };
export const Failed: Story = {
  args: { error: "削除できませんでした。時間をおいて再試行してください。" },
};
export const Closed: Story = { args: { defaultOpen: false } };

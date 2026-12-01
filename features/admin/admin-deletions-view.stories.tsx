import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { buildDataDeletionRecord } from "@/contracts/data-deletion.fixture";
import { AdminDeletionsView } from "./admin-deletions-view";

const meta = {
  title: "Admin/AdminDeletionsView",
  component: AdminDeletionsView,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AdminDeletionsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Records: Story = {
  args: {
    state: "ready",
    nextHref: "/admin/deletions?cursor=1",
    records: [
      buildDataDeletionRecord({ id: 4, target: "shared_outcome" }),
      buildDataDeletionRecord({ id: 3, target: "progress_history" }),
      buildDataDeletionRecord({ id: 2, target: "completed_room" }),
      buildDataDeletionRecord({
        id: 1,
        cause: "expired",
        requestedBy: null,
        requestedByEmail: null,
        roomId: "223e4567-e89b-42d3-a456-426614174000",
        // 表示 ID を持たない前からの記録は、内部の ID で出る。
        roomDisplayId: null,
      }),
    ],
  },
};
export const Empty: Story = {
  args: { state: "ready", records: [], nextHref: null },
};
export const Forbidden: Story = { args: { state: "forbidden" } };
export const Unavailable: Story = { args: { state: "unavailable" } };

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  emptyFollowThroughResponseFixture,
  followThroughResponseFixture,
} from "@/contracts/outcome-follow-through.fixture";
import { OutcomeFollowThroughView } from "./outcome-follow-through-view";

const meta = {
  title: "Room/OutcomeFollowThrough",
  component: OutcomeFollowThroughView,
  args: {
    data: followThroughResponseFixture(),
    loading: false,
    error: null,
    notice: null,
    saving: null,
    saved: null,
    returned: false,
    returnUrl: "https://ideaboost.example/completed-rooms/room?checkin=1",
    defaultCheckInDate: "2026-12-07",
    checkInCopy: "idle",
    onRetry: fn(),
    onSave: fn(),
    onDownloadIcs: fn(),
    onCopyLink: fn(),
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OutcomeFollowThroughView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Filled: Story = {};
export const Empty: Story = {
  args: { data: emptyFollowThroughResponseFixture() },
};
export const Loading: Story = { args: { data: null, loading: true } };
export const LoadError: Story = {
  args: { data: null, error: "次の一歩を読み込めませんでした。" },
};
export const Returned: Story = { args: { returned: true } };
export const Saving: Story = { args: { saving: "steps" } };
export const Conflict: Story = {
  args: {
    notice:
      "ほかの参加者が同じカードを先に保存しました。最新の内容を表示しています。必要なら書き直して保存してください。",
  },
};
export const SaveError: Story = {
  args: {
    error: "保存できませんでした。時間をおいてもう一度保存してください。",
  },
};
export const CopyFailed: Story = { args: { checkInCopy: "failed" } };

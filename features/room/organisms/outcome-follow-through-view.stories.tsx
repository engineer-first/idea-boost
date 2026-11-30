import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { FOLLOW_THROUGH_STEPS_MAX } from "@/contracts/outcome-follow-through";
import {
  emptyFollowThroughResponseFixture,
  followThroughResponseFixture,
  nextStepFixture,
} from "@/contracts/outcome-follow-through.fixture";
import { OutcomeFollowThroughView } from "./outcome-follow-through-view";

const saved = fn(async () => true);
const meta = {
  title: "Room/OutcomeFollowThrough",
  component: OutcomeFollowThroughView,
  args: {
    data: followThroughResponseFixture(),
    loading: false,
    loadError: null,
    feedback: null,
    saving: null,
    returned: false,
    returnUrl: "https://ideaboost.example/completed-rooms/room?checkin=1",
    defaultCheckInDate: "2026-12-07",
    checkInCopy: "idle",
    onRetry: fn(),
    onSave: saved,
    onStepChange: saved,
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
  args: { data: null, loadError: "次の一歩を読み込めませんでした。" },
};
export const Returned: Story = { args: { returned: true } };
export const Saved: Story = {
  args: { feedback: { section: "test-card", kind: "saved" } },
};
export const SaveError: Story = {
  args: { feedback: { section: "check-in", kind: "error" } },
};
export const StepsFull: Story = {
  args: {
    data: followThroughResponseFixture({
      plan: {
        ...followThroughResponseFixture().plan,
        steps: Array.from({ length: FOLLOW_THROUGH_STEPS_MAX }, (_, index) =>
          nextStepFixture({
            id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
            action: `一歩 ${index + 1}`,
          }),
        ),
      },
    }),
  },
};
export const CopyFailed: Story = { args: { checkInCopy: "failed" } };

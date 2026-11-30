import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type ComponentProps, useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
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
    onAssumptionChange: saved,
    onCopyToTestCard: saved,
    onPremortemChange: saved,
    onPremortemToAssumption: saved,
    onExperimentDrafted: fn(),
    storyboardExportFailed: false,
    onExportStoryboard: fn(),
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
export const Saving: Story = { args: { saving: "test-card" } };
export const StepOutdated: Story = {
  args: { feedback: { section: "steps", kind: "outdated" } },
};

/** 書きかけの途中で、ほかの参加者が同じカードを保存したとき。 */
function WithOthersSave(args: ComponentProps<typeof OutcomeFollowThroughView>) {
  const [data, setData] = useState(args.data);
  return (
    <div className="space-y-4">
      <OutcomeFollowThroughView {...args} data={data} />
      <button
        type="button"
        className="rounded border px-3 py-2 text-sm"
        onClick={() => {
          if (!data) return;
          setData({
            ...data,
            revision: data.revision + 1,
            plan: {
              ...data.plan,
              testCard: { ...data.plan.testCard, threshold: "10人中7人" },
            },
          });
        }}
      >
        （Story 用）ほかの参加者がテストカードを保存する
      </button>
    </div>
  );
}
export const Stale: Story = {
  render: (args) => <WithOthersSave {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const threshold = await canvas.findByLabelText("合格ライン");
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "5人中4人");
    await userEvent.click(
      canvas.getByRole("button", {
        name: /ほかの参加者がテストカードを保存する/,
      }),
    );
    await expect(
      await canvas.findByText(/ほかの参加者がこのカードを先に保存しました/),
    ).toBeVisible();
    await expect(threshold).toHaveValue("5人中4人");
  },
};
export const StoryboardExportFailed: Story = {
  args: { storyboardExportFailed: true },
};

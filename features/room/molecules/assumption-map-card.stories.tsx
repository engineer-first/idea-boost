import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { FOLLOW_THROUGH_ASSUMPTIONS_MAX } from "@/contracts/outcome-follow-through";
import { followThroughPlanFixture } from "@/contracts/outcome-follow-through.fixture";
import { AssumptionMapCard } from "./assumption-map-card";

const saved = fn(async () => true);
const meta = {
  title: "Room/AssumptionMapCard",
  component: AssumptionMapCard,
  args: {
    map: followThroughPlanFixture().assumptions,
    saving: null,
    feedback: null,
    onChange: saved,
    onCopyToTestCard: saved,
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AssumptionMapCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Placed: Story = {};
export const Empty: Story = {
  args: { map: { items: [], firstId: null } },
};
/** まだ印が無いとき。「重要・根拠がない」の前提に印を付ける案内が出る。 */
export const NoFirst: Story = {
  args: { map: { ...followThroughPlanFixture().assumptions, firstId: null } },
};
export const Saving: Story = { args: { saving: "assumptions" } };
export const Outdated: Story = {
  args: { feedback: { section: "assumptions", kind: "outdated" } },
};
export const Full: Story = {
  args: {
    map: {
      items: Array.from({ length: FOLLOW_THROUGH_ASSUMPTIONS_MAX }, (_, i) => ({
        id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        text: `前提 ${i + 1}`,
        importance: i % 2 === 0 ? "high" : "low",
        evidence: i % 3 === 0 ? "weak" : "strong",
        fromPremortem: null,
      })),
      firstId: null,
    },
  },
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { followThroughPlanFixture } from "@/contracts/outcome-follow-through.fixture";
import { StoryboardCard } from "./storyboard-card";

const meta = {
  title: "Room/StoryboardCard",
  component: StoryboardCard,
  args: {
    panels: followThroughPlanFixture().storyboard,
    saving: null,
    feedback: null,
    exportFailed: false,
    onSave: fn(),
    onExport: fn(),
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-4xl p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StoryboardCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Written: Story = {};
export const Empty: Story = { args: { panels: [] } };
export const EightPanels: Story = {
  args: {
    panels: [
      ...followThroughPlanFixture().storyboard,
      "同じ学部の友達にも紹介する",
      "空きコマが、一人で過ごす時間から仲間と進める時間に変わった",
    ],
  },
};
export const ExportFailed: Story = { args: { exportFailed: true } };

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { NextPathTags, OutcomeRim, OutcomeToolsCard } from "./outcome-rim";

const meta = {
  title: "Room/OutcomeRim",
  component: OutcomeRim,
  parameters: { layout: "fullscreen" },
  args: {
    bounds: { x: 24, y: 40, width: 520, height: 344 },
    onOpenExport: fn(),
  },
  render: (args) => (
    <div className="relative h-[420px] w-[900px] bg-muted/40">
      <OutcomeRim {...args} />
      <OutcomeToolsCard
        bounds={{ x: 48, y: 288, width: 280, height: 72 }}
        onOpen={fn()}
      />
      <NextPathTags
        tags={[
          { key: "take", bounds: { x: 576, y: 40, width: 280, height: 72 } },
          { key: "mockup", bounds: { x: 576, y: 128, width: 280, height: 72 } },
          { key: "prd", bounds: { x: 576, y: 216, width: 280, height: 72 } },
        ]}
        disabled={args.disabled}
        onSelect={fn()}
      />
    </div>
  ),
} satisfies Meta<typeof OutcomeRim>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 開いた直後：台紙と 3 つの札。台紙の中の下に「次の一歩と検証の道具」の札。 */
export const Fresh: Story = {};

/** つながっていない間。 */
export const Disabled: Story = { args: { disabled: true } };

/** 後日：モックアップと PRD を使い始め、札は持って帰るだけが残る。 */
export const Later: Story = {
  render: (args) => (
    <div className="relative h-[420px] w-[900px] bg-muted/40">
      <OutcomeRim {...args} />
      <NextPathTags
        tags={[
          { key: "take", bounds: { x: 576, y: 40, width: 280, height: 72 } },
        ]}
        onSelect={fn()}
      />
    </div>
  ),
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { NextPathTags, OutcomeRim } from "./outcome-rim";

const meta = {
  title: "Room/OutcomeRim",
  component: OutcomeRim,
  parameters: { layout: "fullscreen" },
  args: {
    bounds: { x: 24, y: 40, width: 520, height: 344 },
    onOpenExport: fn(),
    onOpenTools: fn(),
    copyMarkdown: "- 採用したアイデア：前日の夕方に持ち物を知らせる",
    onOpenHistory: fn(),
  },
  render: (args) => (
    <div className="relative h-[420px] w-[900px] bg-muted/40">
      <OutcomeRim {...args} />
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

/** 開いた直後：台紙と 3 つの札。「次の一歩と検証の道具」・まとめのコピー・検討の経緯はつまみのアイコンから使う。 */
export const Fresh: Story = {};

/** 道具を開けず、成果も読めていない人には、つまみに保存・共有だけを出す。 */
export const ExportOnly: Story = {
  name: "保存・共有だけ",
  args: {
    onOpenTools: undefined,
    copyMarkdown: undefined,
    onOpenHistory: undefined,
  },
};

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

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { DecidedCardShare } from "./decided-card-share";

const meta = {
  title: "Room/DecidedCardShare",
  component: DecidedCardShare,
  parameters: { layout: "centered" },
  args: {
    image: new Blob(["png"], { type: "image/png" }),
    withIdea: false,
    onWithIdeaChange: fn(),
    onNext: fn(),
  },
} satisfies Meta<typeof DecidedCardShare>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};

/** アイデアのカードも一緒に出す。 */
export const WithIdea: Story = { args: { withIdea: true } };

/** 画像を作っている間。 */
export const Preparing: Story = { args: { image: null } };

/** 画像を作れなかった。次へは進める。 */
export const Failed: Story = { args: { image: "failed" } };

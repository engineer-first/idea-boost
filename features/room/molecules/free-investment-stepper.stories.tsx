import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { FreeInvestmentStepper } from "./free-investment-stepper";

const meta = {
  title: "Room/FreeInvestmentStepper",
  component: FreeInvestmentStepper,
  args: {
    investCase: {
      turnIndex: 1,
      presenter: {
        userId: "22222222-2222-4222-8222-222222222222",
        name: "たろう",
      },
      amount: 3,
      max: 15,
      remaining: 12,
      budget: 20,
    },
    name: "たろう",
    disabled: false,
    onChange: fn(),
  },
  decorators: [
    (Story) => (
      // 盤面の下の中央、書く欄の上に積む。
      <div className="flex min-h-40 items-end justify-center bg-muted p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FreeInvestmentStepper>;
export default meta;
type Story = StoryObj<typeof meta>;

// 案が開いた所。自分が入れた額と残りだけが見える。
export const Open: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "$1 増やす" }),
    );
    await expect(args.onChange).toHaveBeenCalledWith(4);
  },
};

// まだ入れていない。減らせない。
export const Empty: Story = {
  args: {
    investCase: { ...meta.args.investCase, amount: 0, remaining: 15 },
  },
};

// 持ち金を使い切った。増やせない。
export const Spent: Story = {
  args: {
    investCase: { ...meta.args.investCase, amount: 15, remaining: 0 },
  },
};

// 長い名前。スマホ縦でも 1 行に収め、名前を切り詰める。
export const PhoneLongName: Story = {
  args: { name: "とても長い名前のメンバーさんです" },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

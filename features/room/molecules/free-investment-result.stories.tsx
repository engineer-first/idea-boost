import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ProtocolMember } from "@/contracts/room-protocol";
import { FreeInvestmentResultPanel } from "./free-investment-result";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const members: ProtocolMember[] = [
  { userId: A, name: "はな", color: "blue" },
  { userId: B, name: "たろう", color: "yellow" },
];

const meta = {
  title: "Room/FreeInvestmentResultPanel",
  component: FreeInvestmentResultPanel,
  args: {
    result: {
      presentationId: "55555555-5555-4555-8555-555555555555",
      budget: 20,
      closedAt: 1,
      totals: [
        {
          turnIndex: 0,
          presenterUserId: A,
          name: "はな",
          amount: 18,
          imageIds: [],
        },
        {
          turnIndex: 1,
          presenterUserId: B,
          name: "たろう",
          amount: 0,
          imageIds: [],
        },
        // 抜けた人の案も合計に残る。
        {
          turnIndex: 3,
          presenterUserId: C,
          name: "",
          amount: 22,
          imageIds: [],
        },
      ],
    },
    members,
    onDismiss: fn(),
  },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <div className="flex min-h-[24rem] justify-end p-4">
          <Story />
        </div>
      </TooltipProvider>
    ),
  ],
} satisfies Meta<typeof FreeInvestmentResultPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

// 発表を閉じた後の右上。次の発表を始めるまで見返せる。
export const Closed: Story = {};

// 開いた所。案ごとの合計だけを出す。
export const Opened: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "投資の結果" }),
    );
    await expect(
      within(document.body).getByRole("dialog", { name: "投資の結果" }),
    ).toBeVisible();
  },
};

// スマホ縦。右上のボタンは絵だけにする。
export const PhoneOpened: Story = {
  play: Opened.play,
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

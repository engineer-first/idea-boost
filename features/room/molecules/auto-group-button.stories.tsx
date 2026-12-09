import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AutoGroupButton } from "./auto-group-button";

const proposal = {
  groups: [
    {
      name: "通学の移動",
      notes: [
        { id: "a", content: "朝の電車が混んでいて座れない" },
        { id: "b", content: "バスが時間どおりに来ない" },
        { id: "c", content: "自転車置き場が駅から遠い" },
      ],
    },
    {
      name: "お金",
      notes: [
        { id: "d", content: "学食の昼食が高い" },
        { id: "e", content: "教科書代が毎学期かさむ" },
      ],
    },
    {
      name: "連絡網",
      notes: [
        { id: "f", content: "休講の知らせが届くのが遅い" },
        { id: "g", content: "サークルの連絡がアプリごとにばらばら" },
      ],
    },
  ],
};

const meta = {
  title: "Room/AutoGroupButton",
  component: AutoGroupButton,
  args: {
    status: "ready",
    reason: null,
    pending: false,
    connected: true,
    open: false,
    previewing: false,
    proposal: null,
    proposalError: null,
    onPreview: fn(),
    onClose: fn(),
    onApply: fn(),
  },
  decorators: [
    (Story) => (
      // 案のカードはボタンの上に開くので、上に場所を空けて置く。
      <div className="flex min-h-[32rem] items-end justify-center p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AutoGroupButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {};
export const Computing: Story = { args: { status: "computing" } };
export const Failed: Story = { args: { status: "failed" } };
export const Disabled: Story = {
  args: { status: "unavailable", reason: "disabled" },
};
export const LimitReached: Story = {
  args: { status: "unavailable", reason: "limit" },
};
export const Previewing: Story = { args: { open: true, previewing: true } };
export const Proposal: Story = { args: { open: true, proposal } };
// スマホ縦（390px）。カードが画面の端に貼りつかず、上端を越えないことを見る。
export const ProposalPhone: Story = {
  args: { open: true, proposal },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
export const Applying: Story = {
  args: { open: true, proposal, pending: true },
};
export const ProposalFailed: Story = {
  args: {
    open: true,
    proposalError: "failed",
  },
};
export const LimitReachedInCard: Story = {
  args: { open: true, proposalError: "limit" },
};
export const NoGroups: Story = {
  args: { open: true, proposal: { groups: [] } },
};

// 分け方を選べるカード。既定は「似た内容」で、変えたい人だけが選ぶ。
export const ProposalWithStyles: Story = {
  args: { open: true, proposal, style: "similar", onStyleChange: fn() },
};

// 分け方を変えて、その分け方の案を待っている。
export const ProposalStyleLoading: Story = {
  args: {
    open: true,
    previewing: true,
    style: "broad",
    onStyleChange: fn(),
  },
};

// フリーボードの左の道具欄に置く形。押すと右にカードを開く。
export const ToolInFreeBoard: Story = {
  // 道具欄（CanvasZoomControls）が TooltipProvider を持つので、ここでも同じく包む。
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  args: {
    variant: "tool",
    triggerClassName: "size-11",
    side: "right",
    open: true,
    proposal,
    style: "similar",
    onStyleChange: fn(),
  },
};

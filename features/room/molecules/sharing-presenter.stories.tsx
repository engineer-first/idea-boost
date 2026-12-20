import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn, userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  buildMembers,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { SharingPresenter } from "./sharing-presenter";

const meta = {
  title: "Room/SharingPresenter",
  component: SharingPresenter,
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  args: {
    sharing: buildSharingState(),
  },
} satisfies Meta<typeof SharingPresenter>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Ready: Story = {};
export const Active: Story = {
  args: {
    sharing: buildSharingState({
      status: "active",
      currentIndex: 1,
      results: ["done"],
    }),
  },
};
// 人数が多く、並びが枠に収まらない。今の発表者（後ろのほう）へ寄せて見せる。
export const ManyPresenters: Story = {
  args: {
    sharing: buildSharingState({
      order: buildMembers(10, "11111111-1111-4111-8111-111111111111"),
      status: "active",
      currentIndex: 8,
      results: [
        "done",
        "done",
        "passed",
        "done",
        "done",
        "done",
        "done",
        "done",
      ],
    }),
  },
};
export const Complete: Story = {
  args: {
    sharing: buildSharingState({
      status: "complete",
      results: ["done", "passed", "done"],
    }),
  },
};

export const Starting: Story = {
  args: {
    sharing: buildSharingState({
      status: "active",
      currentIndex: 1,
      results: ["done"],
      startsAt: 2_000,
    }),
  },
};

// 順番メニューの発表中の行にパスを出す。切断中の発表者は確認なしでパスする。
export const PassAwayPresenter: Story = {
  args: {
    sharing: buildSharingState({
      status: "active",
      currentIndex: 1,
      results: ["done"],
    }),
    currentUserId: "11111111-1111-4111-8111-111111111111",
    connectedUserIds: ["11111111-1111-4111-8111-111111111111"],
    onPassPresenter: () => {},
    onSelectMember: () => {},
  },
};

// 順番の一覧を開いた状態。各行の色見本とアイコンの作者色の輪、途中参加・退出・同名の人を見る。
const openOrderSharing = buildSharingState({
  order: buildMembers(5, "11111111-1111-4111-8111-111111111111"),
  status: "active",
  currentIndex: 2,
  results: ["done", "passed"],
});
export const OrderWithColorChips: Story = {
  args: {
    sharing: openOrderSharing,
    currentUserId: openOrderSharing.order[0].userId,
    members: [
      ...openOrderSharing.order
        .slice(0, 4)
        .map((member, index) =>
          index === 3
            ? { ...member, name: openOrderSharing.order[1].name }
            : member,
        ),
      {
        userId: "99999999-9999-4999-8999-999999999999",
        name: "途中参加",
        color: "orange",
      },
    ],
    onSelectMember: fn(),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: /発表者と全体の順番を確認$/,
      }),
    );
  },
};

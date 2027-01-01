import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Member } from "../logic/room-reducer";
import { INITIAL_PHASE_PROGRESS } from "../logic/room-reducer";
import { RoomMembersPopover } from "./room-members-popover";

const members: Member[] = [
  { userId: "user-1", name: "はな", color: "blue" },
  { userId: "user-2", name: "そら", color: "pink" },
  { userId: "user-3", name: "りく", color: "green" },
];

const meta = {
  title: "Room/RoomMembersPopover",
  component: RoomMembersPopover,
  parameters: { layout: "centered" },
  args: {
    open: false,
    onOpenChange: () => {},
    hasTrigger: true,
    members,
    aiSeats: [],
    currentUserId: "user-2",
    completedMemberIds: [],
    progress: INITIAL_PHASE_PROGRESS,
    selfFirst: true,
    disabled: false,
    onEditSelf: () => {},
    onSelectMember: () => {},
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <TooltipProvider>
        <RoomMembersPopover {...args} open={open} onOpenChange={setOpen} />
      </TooltipProvider>
    );
  },
} satisfies Meta<typeof RoomMembersPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 閉じているときは、参加者の顔だけを並べる。 */
export const Closed: Story = {};

/** 押すと、名前の一覧が開く。自分は名前を変え、ほかの人は外せる。 */
export const Opened: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    await expect(await screen.findByTestId("member-row-user-1")).toBeVisible();
  },
};

/** 投票で票を使い切った人に印が付き、自分の AI の席が数と一緒に出る。2 席あるときは番号で見分けて外せる。 */
export const VotingWithAiSeats: Story = {
  args: {
    open: true,
    aiSeats: [
      { seatId: "33333333-3333-4333-8333-333333333333" },
      { seatId: "44444444-4444-4444-8444-444444444444" },
    ],
    completedMemberIds: ["user-1"],
  },
};

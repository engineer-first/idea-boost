import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, userEvent, within } from "storybook/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RoomMenu } from "./room-menu";

const meta = {
  title: "Room/RoomMenu",
  component: RoomMenu,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
  args: {
    overComposer: false,
    memberCount: 3,
    aiSeatCount: 0,
    roomName: "毎朝の準備を楽にする",
    onRenameRoom: () => {},
    renameDisabled: false,
    self: { userId: "user-1", name: "はな", color: "blue" },
    selfConnected: true,
    selfDisabled: false,
    onEditSelf: () => {},
    sound: {
      enabled: false,
      playbackBlocked: false,
      onEnable: async () => {},
      onMute: () => {},
      volume: 0.5,
      onVolumeChange: () => {},
    },
    inviteAvailable: true,
    inviteCode: "ABC123",
    inviteUrl: "https://example.test/join/ABC123",
    onOpenFeedback: () => {},
    published: false,
    isLeaving: false,
    leaveDisabled: false,
    onLeave: () => {},
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByTestId("room-menu-trigger"),
    );
    await expect(await screen.findByRole("dialog")).toBeVisible();
  },
} satisfies Meta<typeof RoomMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 進行中のルーム。テーマと自分の名前を変え、人を招き、退出できる。 */
export const Default: Story = {};

/** スマホ縦。参加者の一覧もこのメニューから開く。 */
export const WithMembersEntry: Story = {
  args: { onOpenMembers: () => {}, aiSeatCount: 1 },
};

/** 成果を公開した後。招待と退出の代わりに、ホームへ戻る道を出す。 */
export const Published: Story = {
  args: {
    published: true,
    inviteAvailable: false,
    onRenameRoom: undefined,
    onEditSelf: undefined,
  },
};

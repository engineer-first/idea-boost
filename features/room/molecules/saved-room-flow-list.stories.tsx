import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import { fitStepMinutes } from "../logic/fit-step-minutes";
import { roomSetupOf } from "../logic/room-setup";
import { SavedRoomFlowList } from "./saved-room-flow-list";

const flow = (id: number, name: string, setup = DEFAULT_ROOM_SETUP) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  name,
  setup,
  createdAt: id,
});

const meta = {
  title: "Room/SavedRoomFlowList",
  component: SavedRoomFlowList,
  parameters: { layout: "padded" },
  args: {
    hrefOf: (saved) => `/home/flow?flow=${saved.id}`,
    flows: [
      flow(1, "定例の30分", {
        ...DEFAULT_ROOM_SETUP,
        stepMinutes: fitStepMinutes(DEFAULT_ROOM_SETUP, 30),
      }),
      flow(2, "アイデアだけ・短め", roomSetupOf("ideas-only")),
      flow(3, "自由に広げる", roomSetupOf("free-board")),
      flow(4, "とても長い名前の流れ（二十文字ちょうどです）"),
    ],
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SavedRoomFlowList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const LoadFailed: Story = { args: { flows: [], loadFailed: true } };
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 358 }}>
        <Story />
      </div>
    ),
  ],
};

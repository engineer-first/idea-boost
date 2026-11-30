import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import { RoomOutcomeView } from "../molecules/room-outcome-view";
import { OutcomeFollowThrough } from "./outcome-follow-through";

const meta = {
  title: "Room/OutcomeFollowThroughContainer",
  component: OutcomeFollowThrough,
  parameters: { outcomeFollowThrough: true },
  args: { roomId: completedRoomFixture().roomId },
} satisfies Meta<typeof OutcomeFollowThrough>;
export default meta;
export const Default: StoryObj<typeof meta> = {};

const room = completedRoomFixture();
/** 成果画面の中で、決定内容のすぐ下に置いたときの見え方。 */
export const OutcomePage: StoryObj<typeof meta> = {
  parameters: { layout: "fullscreen" },
  render: (args) => (
    <div style={{ height: "100dvh" }}>
      <RoomOutcomeView
        authorized
        outcome={{
          issue: room.decisions[0].content,
          hmw: room.decisions[1].content,
          idea: room.decisions[2].content,
        }}
        followThrough={<OutcomeFollowThrough {...args} />}
      />
    </div>
  ),
};

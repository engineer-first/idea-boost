import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import { prdResponseFixture } from "@/contracts/outcome-prd.fixture";
import { previewPrdDoc } from "../logic/use-prd-doc.fixture";
import { RoomOutcomeView } from "../molecules/room-outcome-view";
import { OutcomePrd } from "./outcome-prd";

const meta = {
  title: "Room/OutcomePrdContainer",
  component: OutcomePrd,
  parameters: { outcomePrd: true },
  args: {
    roomId: completedRoomFixture().roomId,
    // 同時に書く文書はサーバーの代わりに手元で作る。
    connect: previewPrdDoc(prdResponseFixture()),
  },
} satisfies Meta<typeof OutcomePrd>;
export default meta;
export const Default: StoryObj<typeof meta> = {};

const room = completedRoomFixture();
/** 成果画面の中で、決めたアイデアの後に置いたときの見え方。道しるべに PRD の段が加わる。 */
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
        prd={<OutcomePrd {...args} />}
      />
    </div>
  ),
};

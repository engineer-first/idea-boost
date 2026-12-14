import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import { prdResponseFixture } from "@/contracts/outcome-prd.fixture";
import { previewPrdDoc } from "../logic/use-prd-doc.fixture";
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

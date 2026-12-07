import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import { OutcomeMockup } from "./outcome-mockup";

/** 手元のモック（app/mocks/outcome-mockup.ts）につないだ ② モックアップを作る段。 */
const meta = {
  title: "Room/OutcomeMockupContainer",
  component: OutcomeMockup,
  parameters: { outcomeMockup: true },
  args: { roomId: completedRoomFixture().roomId },
} satisfies Meta<typeof OutcomeMockup>;
export default meta;
export const Default: StoryObj<typeof meta> = {};

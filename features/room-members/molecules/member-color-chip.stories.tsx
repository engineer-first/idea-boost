import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { MEMBER_COLOR_ASSIGNMENT_ORDER } from "@/contracts/room-protocol";
import { MemberColorChip } from "./member-color-chip";

const meta = {
  title: "RoomMembers/MemberColorChip",
  component: MemberColorChip,
  args: { color: "yellow" },
} satisfies Meta<typeof MemberColorChip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// 淡い色（薄い水色・薄い黄色など）でも、白い面の上で四角が見える。
export const AllColors: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {MEMBER_COLOR_ASSIGNMENT_ORDER.map((color) => (
        <MemberColorChip key={color} color={color} />
      ))}
    </div>
  ),
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { BoardHeading } from "./board-heading";

// 見た目には出ない。アクセシビリティのツリーで h1 の名前を確かめる。
const meta = {
  title: "Room/BoardHeading",
  component: BoardHeading,
  args: { phase: buildPhaseStep(1, 2) },
} satisfies Meta<typeof BoardHeading>;
export default meta;
type Story = StoryObj<typeof meta>;
export const PersonalStep: Story = {};
export const FreeBoard: Story = { args: { phase: { kind: "free" } } };

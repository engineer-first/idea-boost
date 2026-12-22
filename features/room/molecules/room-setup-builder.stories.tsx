import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { DEFAULT_ROOM_SETUP } from "@/contracts/room-setup";
import { fitStepMinutes } from "../logic/fit-step-minutes";
import { roomSetupOf } from "../logic/room-setup";
import { FlowSampleSlot } from "./flow-sample-slot";
import { RoomSetupBuilder } from "./room-setup-builder";

const meta = {
  title: "Room/RoomSetupBuilder",
  component: RoomSetupBuilder,
  parameters: { layout: "padded" },
  args: { name: "setup", initial: DEFAULT_ROOM_SETUP },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 680 }}>
        <Story />
        {/* 広い画面では、見本を親の画面が用意する置き場所へ描く。 */}
        <div style={{ height: 420 }}>
          <FlowSampleSlot className="h-full" />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof RoomSetupBuilder>;
export default meta;
type Story = StoryObj<typeof meta>;

// 課題からアイデアまでをもとに組み立てる（ホームで何も選ばずに「自分でカスタム」へ来たとき）。
export const FromThorough: Story = {
  args: { initial: roomSetupOf("thorough") },
};
// ホームで「投票だけで決める」を選んでから来たとき。
export const FromQuick: Story = { args: { initial: roomSetupOf("quick") } };
export const FromIdeasOnly: Story = {
  args: { initial: roomSetupOf("ideas-only") },
};
export const FromFreeBoard: Story = {
  args: { initial: roomSetupOf("free-board") },
};
// フリーボードで「ふきだし」を選んだところ。広い画面では、置き場所の見本もふきだしになる。
export const FreeBoardBubble: Story = {
  args: { initial: { ...roomSetupOf("free-board"), noteStyle: "bubble" } },
};
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 358 }}>
        <Story />
      </div>
    ),
  ],
};

// 「全体の時間を合わせる」で 30 分にそろえたところ。
export const FittedTo30: Story = {
  args: {
    initial: {
      ...DEFAULT_ROOM_SETUP,
      stepMinutes: fitStepMinutes(DEFAULT_ROOM_SETUP, 30),
    },
  },
};

// 並べ替えた流れを開き直したところ（保存した流れから来たとき）。課題で投票を整理の前へ、
// アイデアで投票を2軸評価の前へ動かしてある。「プリセットの順に戻す」が出る。
const ARRANGED = (() => {
  const steps = defaultFlowSteps([], 1);
  for (const id of ["1-3", "3-3"]) {
    const index = steps.findIndex((step) => step.id === id);
    [steps[index], steps[index + 1]] = [steps[index + 1], steps[index]];
  }
  return steps;
})();
export const Arranged: Story = {
  args: { initial: { ...DEFAULT_ROOM_SETUP, steps: ARRANGED } },
};
export const ArrangedNarrow: Story = {
  args: { initial: { ...DEFAULT_ROOM_SETUP, steps: ARRANGED } },
  decorators: Narrow.decorators,
};

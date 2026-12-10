import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import {
  answeredStitchAiRequestFixture,
  stitchAiRequestFixture,
} from "@/contracts/ai-requests.fixture";
import { AiAssistThread } from "./ai-assist-thread";

const answered = answeredStitchAiRequestFixture();
const waiting = stitchAiRequestFixture({
  id: "22222222-2222-4222-8222-222222222222",
  message: "ボタンをもっと大きく",
  createdAt: 2,
});
const working = stitchAiRequestFixture({ ...waiting, status: "working" });
const canceled = stitchAiRequestFixture({
  id: "33333333-3333-4333-8333-333333333333",
  status: "canceled",
  message: "色を変えて",
});

const meta = {
  title: "Room/AiAssistThread",
  component: AiAssistThread,
  decorators: [
    (Story) => (
      <div className="w-[min(400px,100vw)] bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    listening: true,
    requests: [],
    disabled: false,
    onSend: fn(() => true),
    onCancel: fn(),
    onUndo: fn(),
    onConnect: fn(),
  },
} satisfies Meta<typeof AiAssistThread>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 待ち受け中で、まだ頼んでいない。 */
export const Listening: Story = {};

/** 自分の AI がつながっていない。送れず、始め方へ案内する。 */
export const NotListening: Story = { args: { listening: false } };

/** 頼んで、AI が受け取る前。やめられる。 */
export const Waiting: Story = { args: { requests: [waiting, answered] } };

/** AI が受け取って書いている。やめられない。 */
export const Working: Story = { args: { requests: [working, answered] } };

/** 答えが届いた。頼む前の文に戻せる。やめた依頼も残る。 */
export const Answered: Story = { args: { requests: [answered, canceled] } };

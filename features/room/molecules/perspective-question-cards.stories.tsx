import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PerspectiveQuestionCards } from "./perspective-question-cards";

const meta = {
  title: "Room/PerspectiveQuestionCards",
  component: PerspectiveQuestionCards,
  args: {
    questions: [
      "毎日使う人は、どこで手が止まる？",
      "反対する人は、何を心配する？",
      "ほかの業界なら、どう解く？",
    ],
  },
} satisfies Meta<typeof PerspectiveQuestionCards>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// 長い問い（上限の 60 文字）でもカードの中で折り返す。
export const LongQuestions: Story = {
  args: {
    questions: [
      "あ".repeat(60),
      "反対する人は、何を心配する？",
      "ほかの業界なら、どう解く？",
    ],
  },
};

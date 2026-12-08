import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AiNoTrainingNote } from "./ai-no-training-note";

const meta = {
  title: "Room/AiNoTrainingNote",
  component: AiNoTrainingNote,
} satisfies Meta<typeof AiNoTrainingNote>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Workers AI を呼ぶ操作の近くに置く一言。説明のページへ新しいタブで開ける。 */
export const Default: Story = {};

/** 盤面の操作欄のような狭い所。短い文だけ。 */
export const Compact: Story = { args: { compact: true } };

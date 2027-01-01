import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, within } from "storybook/test";
import { WordSwapAid } from "./word-swap-aid";

const problem = "昼休みの学食で、学生が行列に手間取るうちに、時間がなくなる";

const meta = {
  title: "Room/WordSwapAid",
  component: WordSwapAid,
  args: {
    swaps: {
      problem,
      onOpen: () => {},
      state: {
        status: "ready",
        parts: [
          {
            kind: "when",
            words: ["昼休み", "雨の日", "試験の前", "朝いちばん"],
          },
          { text: "の学食で、" },
          {
            kind: "who",
            words: ["学生", "食堂の人", "はじめて来た人", "ひとりで来た人"],
          },
          { text: "が" },
          {
            kind: "what",
            words: ["行列", "席さがし", "メニュー選び", "食器の返却"],
          },
          { text: "に手間取るうちに、時間がなくなる" },
        ],
      },
    },
    draft: {
      color: "yellow",
      value: "",
      onValueChange: () => {},
      saving: false,
      canPaste: false,
      paste: () => {},
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "言葉をつまむ" }),
    );
  },
} satisfies Meta<typeof WordSwapAid>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = {
  args: { swaps: { problem, onOpen: () => {}, state: { status: "loading" } } },
};

export const Failed: Story = {
  args: {
    swaps: {
      problem,
      onOpen: () => {},
      state: { status: "failed", retryable: true },
    },
  },
};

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

/** 言葉を替えた後。付箋の欄と「元の文」が並ぶ。長い課題・長い言葉の折り返しもここで見る。 */
export const Changed: Story = {
  args: {
    swaps: {
      problem,
      onOpen: () => {},
      state: {
        status: "ready",
        parts: [
          { text: "発表の前の日になってから、\n" },
          {
            kind: "who",
            words: [
              "はじめて同じグループになった人たち",
              "ひとりで準備を全部引き受けている人",
              "先生",
            ],
          },
          {
            text: "が、だれがどこまで進めたのか分からず、同じ所を二人で作っていて、",
          },
          { kind: "what", words: ["作り直し", "連絡もれ", "資料さがし"] },
          { text: "に時間がかかる" },
        ],
      },
    },
  },
  play: async (context) => {
    await meta.play(context);
    await userEvent.click(
      within(context.canvasElement).getByRole("button", { name: /^だれ/ }),
    );
  },
};

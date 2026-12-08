import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { OutcomeMap } from "./outcome-map";

const outcome = {
  issue: "会議で意見が出そろわない",
  hmw: "どうすれば全員が先に書き出せるだろう？",
  idea: "5 分の個人ワークを必ず先に置く",
};
const data = {
  issue: ["話す人がいつも同じ", "メモが残らない"],
  hmw: ["どうすれば声の大きさで決まらなくなるだろう？"],
  idea: ["書いた枚数を見せる", "名前なしで投票する", "理由を 1 行で添える"],
};

const meta = {
  title: "Room/OutcomeMap",
  component: OutcomeMap,
  args: { outcome },
} satisfies Meta<typeof OutcomeMap>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 成果画面のまとめマップ。決めた課題 → 問い → アイデアをつなぐ。 */
export const Decided: Story = {};

/** 過去の成果では、段ごとにほかに出た案の枝を開ける。 */
export const BranchesOpen: Story = {
  args: { alternatives: { status: "loaded", data, onLoad: fn() } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: /ほかに出たアイデア/ }),
    );
    await expect(
      canvas.getByRole("list", { name: "ほかに出たアイデア" }),
    ).toBeVisible();
  },
};

/** 枝を開いたが、ほかに出た案が無い段。 */
export const BranchEmpty: Story = {
  args: {
    alternatives: {
      status: "loaded",
      data: { ...data, hmw: [] },
      onLoad: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /ほかに出た問い/ }),
    );
  },
};

/** 記録の前に完了した部屋など、その場面の記録が無い段。 */
export const BranchNoRecord: Story = {
  args: {
    alternatives: {
      status: "loaded",
      data: { ...data, issue: null },
      onLoad: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "ほかに出た課題" }),
    );
  },
};

/** 枝を開いて、記録を読んでいる間。 */
export const BranchLoading: Story = {
  args: { alternatives: { status: "loading", data: null, onLoad: fn() } },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "ほかに出た問い" }),
    );
  },
};

/** 記録を読めなかったとき。もう一度読める。 */
export const BranchFailed: Story = {
  args: { alternatives: { status: "failed", data: null, onLoad: fn() } },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "ほかに出た課題" }),
    );
  },
};

/** フリーボードから決めた部屋は、採用したアイデアだけ。 */
export const FreeBoard: Story = {
  args: { outcome: { issue: null, hmw: null, idea: outcome.idea } },
};

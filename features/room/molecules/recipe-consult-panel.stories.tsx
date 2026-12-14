import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { recipeConsultationFixture } from "@/contracts/recipe-consult.fixture";
import { RecipeConsultPanel } from "./recipe-consult-panel";

// 開始待ちの説明パネルの内側と同じ幅で見る。PC は 518px、スマホ縦（390px の画面）は 324px。
const meta = {
  title: "Room/RecipeConsultPanel",
  component: RecipeConsultPanel,
  args: {
    state: { remaining: 2, consultations: [] },
    pending: false,
    failed: false,
    disabled: false,
    applyDisabled: false,
    onConsult: fn(),
    onApply: fn(),
  },
  decorators: [
    (Story, context) => (
      <div style={{ width: context.parameters.panelWidth ?? 518 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RecipeConsultPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

// まだ相談していない。
export const Empty: Story = {};

// 返事を待っている。
export const Pending: Story = {
  args: { pending: true, disabled: true },
};

// 返事が届いた。カードから選ぶか、見本から直接選ぶ。
export const Answered: Story = {
  args: {
    state: { remaining: 1, consultations: [recipeConsultationFixture] },
  },
};

// 断られた・返事が来なかった。見本から選ぶよう知らせる。
export const Failed: Story = {
  args: { failed: true },
};

// 2 回使い切った。入力欄を出さず、見本からだけ選べる。
export const UsedUp: Story = {
  args: {
    state: {
      remaining: 0,
      consultations: [
        recipeConsultationFixture,
        { ...recipeConsultationFixture, scene: "社内のふりかえり" },
      ],
    },
  },
};

// 2 回とも返事が来なかった。使えない欄は出さず、見本のチップから選ぶ。
export const UsedUpWithoutAnswers: Story = {
  args: { state: { remaining: 0, consultations: [] }, disabled: true },
};

// 当てた見本は、カードのボタンと見本のチップを選択の線で示す。
export const Applied: Story = {
  args: { ...Answered.args, currentRecipeId: "quick" },
};

// 開始中などで当てられない。押せないボタンは破線。
export const ApplyDisabled: Story = {
  args: { ...Answered.args, applyDisabled: true },
};

export const Mobile: Story = {
  args: Applied.args,
  parameters: { panelWidth: 324 },
};

export const MobileUsedUp: Story = {
  args: UsedUp.args,
  parameters: { panelWidth: 324 },
};

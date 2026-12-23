import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { DecidedCardShow } from "./decided-card-show";

const COLORS = ["#FFE86D", "#86B4F9", "#FDC8CE", "#B7E4C7"];

const meta = {
  title: "Room/DecidedCardShow",
  component: DecidedCardShow,
  parameters: { layout: "fullscreen" },
  args: {
    idea: "いま勉強中ボタン：参加歓迎の人をキャンパスマップに表示",
    theme: "空きコマを一緒に過ごす仲間を見つけるには",
    memberCount: 4,
    notes: Array.from({ length: 18 }, (_, index) => ({
      id: `note-${index}`,
      color: COLORS[index % COLORS.length],
      decided: index === 7,
    })),
    onDone: fn(),
  },
} satisfies Meta<typeof DecidedCardShow>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 付箋が集まってパックになる。封をなぞるか押すと開く。 */
export const Pack: Story = {};

async function skip({ canvasElement }: { canvasElement: HTMLElement }) {
  const body = within(canvasElement.ownerDocument.body);
  const button = body.queryByRole("button", { name: "スキップ" });
  if (button) await userEvent.click(button);
  await expect(
    await body.findByRole("button", { name: "次へ" }),
  ).toBeInTheDocument();
}

/** 開けた後。カードを触ると傾いて光る。 */
export const Card: Story = { play: skip };

export const LongIdea: Story = {
  args: {
    idea: "授業の合間に少しずつ進められるように、先輩の失敗メモを集めて、困った時にその場で引ける入学ガイドを作り、毎年の新入生が書き足していく。".repeat(
      2,
    ),
  },
  play: skip,
};

/** 1 人で、テーマが無いルーム。 */
export const Solo: Story = {
  args: { idea: "置きランチ", theme: null, memberCount: 1 },
  play: skip,
};

/** アイデアのカードも一緒に出す。 */
export const WithIdea: Story = {
  play: async (context) => {
    await skip(context);
    const body = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(
      body.getByRole("radio", { name: "アイデアも一緒に" }),
    );
    await expect(
      await body.findByRole("img", { name: /^決まったアイデアのカード/ }),
    ).toBeVisible();
  },
};

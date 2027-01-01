import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import { GraphAnswerDialog } from "./graph-answer-dialog";

const card = graphResponseFixture().cards.find((item) => item.id === ids.pain);
if (!card) throw new Error("カードがありません");

const meta = {
  title: "Room/GraphAnswerDialog",
  component: GraphAnswerDialog,
  args: {
    readable: { card, number: 1 },
    open: true,
    onOpenChange: fn(),
  },
} satisfies Meta<typeof GraphAnswerDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 指示と回答を省かずに読む。回答したモデルを添える。 */
export const Default: Story = { name: "回答の全文" };

/** 盤面では「直す」で AI の回答を人が直せる。AI の回答は消さずに残り、直した文を出す。 */
export const Editable: Story = {
  name: "直せる",
  args: { onEdit: fn(async () => "saved" as const) },
};

/** 「直す」を押した後。 */
export const Editing: Story = {
  name: "直している",
  args: { onEdit: fn(async () => "saved" as const), startEditing: true },
};

/** 直している間にほかの人が先に直した。書いた文は残し、今の文を見せる。 */
export const Conflicted: Story = {
  name: "ほかの人が先に直した",
  args: {
    readable: {
      card: {
        ...card,
        answer: card.answer
          ? { ...card.answer, edited: "ほかの人が直した文", editedAt: 2 }
          : null,
      },
      number: 1,
    },
    onEdit: fn(async () => "conflict" as const),
    startEditing: true,
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "保存" }));
    await expect(await screen.findByRole("alert")).toBeVisible();
    await expect(screen.getByRole("textbox")).toBeVisible();
  },
};

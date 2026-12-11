import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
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

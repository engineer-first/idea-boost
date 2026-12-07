import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { graphResponseFixture } from "@/contracts/outcome-graph.fixture";
import {
  GraphCardBody,
  GraphRootBody,
  graphCardSelectedClass,
  graphCardSurfaceClass,
} from "./graph-card-body";

const graph = graphResponseFixture();
const [pain, mvpOne, , mockup, merge] = graph.cards;
if (!pain || !mvpOne || !mockup || !merge) throw new Error("fixture");

const meta = {
  title: "Room/GraphCardBody",
  component: GraphCardBody,
  args: { card: pain, number: 1 },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6">
        <div className={graphCardSurfaceClass}>
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof GraphCardBody>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 自分の AI が答えた指示。 */
export const Answered: Story = {};
/** ほかの人のカード。 */
export const Others: Story = { args: { card: mvpOne, number: 2 } };
/** 人が足した文脈。回答を持たない。 */
export const Note: Story = { args: { card: mockup, number: 4 } };
/** 3 枚から合流し、回答を待っている指示。 */
export const WaitingMerge: Story = { args: { card: merge, number: 5 } };
export const LongAnswer: Story = {
  args: {
    card: {
      ...pain,
      instruction: "とても長い指示。".repeat(40),
      answer: pain.answer
        ? { ...pain.answer, body: "長い回答の行。\n".repeat(40) }
        : null,
    },
  },
};
/** 決めた内容（根）。選んだときの輪も見せる。 */
export const RootSelected: Story = {
  render: () => (
    <div className={`${graphCardSurfaceClass} ${graphCardSelectedClass}`}>
      <GraphRootBody source={graph.source} />
    </div>
  ),
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6">
        <Story />
      </div>
    ),
  ],
};

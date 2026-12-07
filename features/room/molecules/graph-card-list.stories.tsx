import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { GRAPH_ROOT_ID } from "@/contracts/outcome-graph";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import { GraphCardList } from "./graph-card-list";

const graph = graphResponseFixture();
const numbers = new Map(graph.cards.map((card, index) => [card.id, index + 1]));

const meta = {
  title: "Room/GraphCardList",
  component: GraphCardList,
  parameters: { viewport: { defaultViewport: "mobile1" } },
  args: {
    graph,
    selected: [ids.merge],
    path: new Set([
      GRAPH_ROOT_ID,
      ids.pain,
      ids.mvpOne,
      ids.mvpThree,
      ids.mockup,
      ids.merge,
    ]),
    labelOf: (id: string) =>
      id === GRAPH_ROOT_ID ? "決めた内容" : `#${numbers.get(id) ?? 0}`,
    onSelect: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-canvas p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GraphCardList>;
export default meta;
type Story = StoryObj<typeof meta>;

/** スマホ縦の一覧。合流のカードを選び、経路のカードを淡い輪で示す。 */
export const Default: Story = {};
export const Empty: Story = {
  args: {
    graph: { ...graph, cards: [] },
    selected: [GRAPH_ROOT_ID],
    path: new Set([GRAPH_ROOT_ID]),
  },
};

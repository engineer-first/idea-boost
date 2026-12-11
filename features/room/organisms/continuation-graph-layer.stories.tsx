import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import {
  graphBoardLayout,
  graphPositionMap,
} from "../logic/continuation-graph-layout";
import { pathOf } from "../logic/outcome-graph-layout";
import { ContinuationGraphLayer } from "./continuation-graph-layer";

const continuation: RoomContinuation = {
  originRoomId: "11111111-1111-4111-8111-111111111111",
  cards: [
    { phase: 1, content: "空きコマに一人で過ごす 1・2 年生がいる", x: 0, y: 0 },
    { phase: 2, content: "一緒に勉強する相手をどう見つける？", x: 0, y: 190 },
    { phase: 3, content: "科目と空き時間で募集を出せるアプリ", x: 0, y: 380 },
  ],
};
const layout = graphBoardLayout(continuation);
if (!layout) throw new Error("札がありません");
const graph = graphResponseFixture();

/** 札の列の左上を、見本の枠の左上から少し離して置く（板の座標をそのまま px で置く）。 */
const meta = {
  title: "Room/ContinuationGraphLayer",
  component: ContinuationGraphLayer,
  decorators: [
    (Story) => (
      <div className="relative h-[1100px] w-[1600px] overflow-hidden bg-canvas">
        <div className="absolute top-0 left-0 translate-x-[480px] translate-y-[-560px]">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    graph,
    layout,
    positions: graphPositionMap([]),
    selected: [],
    path: new Set<string>(),
    getZoom: () => 1,
    onSelect: fn(),
    onMove: fn(),
  },
} satisfies Meta<typeof ContinuationGraphLayer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** まだ動かしていないカードは、決めた札の下に元のキャンバスの並びのまま置く。 */
export const Default: Story = { name: "元の並び" };

/** 選んだカードと、AI に渡る経路の線を選択の色にする。 */
export const Selected: Story = {
  name: "選んだカード",
  args: {
    selected: [ids.merge],
    path: pathOf(graph.cards, [ids.merge]),
  },
};

/** 盤面で動かしたカードは、続きのルームが覚えた位置に置き、線もついていく。 */
export const Moved: Story = {
  name: "動かしたカード",
  args: {
    positions: graphPositionMap([{ cardId: ids.mockup, x: 900, y: 600 }]),
  },
};

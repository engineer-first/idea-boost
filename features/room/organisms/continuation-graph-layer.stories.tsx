import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import type { RoomContinuation } from "@/contracts/canvas-continuation";
import {
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
  mockupGraphResponseFixture,
} from "@/contracts/outcome-graph.fixture";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  graphBoardLayout,
  graphPositionMap,
} from "../logic/continuation-graph-layout";
import { pathOf } from "../logic/outcome-graph-layout";
import type { TouchScreenControls } from "../logic/use-touch-screens";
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

// 取り込んだ画面の見本（縦長の画面の上に見出しと 2 つのボタン）。
const MOCKUP_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844"><rect width="390" height="844" fill="#f4f5f7"/><rect x="24" y="48" width="200" height="28" rx="6" fill="#1f2937"/><rect x="24" y="120" width="342" height="96" rx="12" fill="#ffffff" stroke="#d1d5db"/><rect x="24" y="240" width="342" height="96" rx="12" fill="#ffffff" stroke="#d1d5db"/><rect x="24" y="760" width="160" height="48" rx="24" fill="#2563eb"/><rect x="206" y="760" width="160" height="48" rx="24" fill="#e5e7eb"/></svg>',
)}`;

/** 成果に足した画面のカードは、取り込んだ絵を小さく出す。絵の無い画面は文字だけ。 */
export const Mockups: Story = {
  name: "画面のカード",
  args: {
    graph: mockupGraphResponseFixture(),
    imageSrcOf: () => MOCKUP_IMAGE,
  },
};

// 直していて、置いたときの見込みより背の伸びた画面案。
const tallPages = touchPagesFixture();
tallPages[0]?.parts.push({
  id: "n1",
  kind: "body",
  text: "近くの店だけを出すので、迷わずに決められます。",
});
const tallControls: TouchScreenControls = {
  pages: tallPages,
  sharedPages: () => tallPages,
  writing: [],
  refused: [],
  canUndo: false,
  edit: () => true,
  focusText: fn(),
  typeText: fn(),
  blurText: fn(),
  resolveText: fn(),
  undo: fn(),
};

/** 背の伸びた画面案は下のカードに重なる。触ったカードが手前に出て、外を押すと戻る。右は隣に置いた付箋。 */
export const Overlapped: Story = {
  name: "背が伸びて重なった画面案",
  args: {
    positions: graphPositionMap([
      { cardId: ids.mvpOne, x: 0, y: 600 },
      { cardId: ids.mvpThree, x: 0, y: 1080 },
      { cardId: ids.pain, x: 720, y: 600 },
      { cardId: ids.mockup, x: 720, y: 900 },
      { cardId: ids.merge, x: 720, y: 1200 },
    ]),
    touchScreenOf: (id) => (id === ids.mvpOne ? tallControls : null),
    touchExtrasOf: () => ({
      ai: { pending: [], last: null, url: null, ask: () => true },
      onAddToPrd: async () => "added" as const,
    }),
  },
  render: (args) => (
    <>
      <ContinuationGraphLayer {...args} />
      <div
        className="absolute top-[600px] left-[290px] z-50 h-[600px] w-[200px] rounded-note p-4"
        style={{ background: NOTE_COLOR_STYLES.yellow.backgroundColor }}
      >
        隣の付箋
      </div>
    </>
  ),
};

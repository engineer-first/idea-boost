import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { boardAreas } from "../logic/board-minimap";
import { BoardMinimap } from "./board-minimap";

// 続きのキャンバスの見本の並び（板の座標）。成果の札の右に AI のカード、左上に PRD の札。
const areas = boardAreas({
  outcome: [
    { x: -720, y: 0, width: 420, height: 520 },
    { x: -260, y: 0, width: 200, height: 540 },
  ],
  mockup: [{ x: 520, y: 700, width: 280, height: 200 }],
  ai: [
    { x: 160, y: 120, width: 280, height: 200 },
    { x: 160, y: 700, width: 280, height: 200 },
  ],
  prd: [{ x: -360, y: -560, width: 360, height: 420 }],
});
const items = [
  { x: 600, y: -200, width: 200, height: 150 },
  { x: 840, y: -120, width: 200, height: 150 },
];

/** 右下に置く地図。見本では画面の右下に寄せて出す。 */
const meta = {
  title: "Room/BoardMinimap",
  component: BoardMinimap,
  decorators: [
    (Story) => (
      <div className="relative h-[480px] w-[720px] bg-canvas">
        <div className="absolute right-3 bottom-3">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    areas,
    items,
    camera: { x: 600, y: 300, zoom: 0.75 },
    getViewportSize: () => ({ width: 1280, height: 800 }),
    onAreaSelect: fn(),
    onCenter: fn(),
    onZoomIn: fn(),
    onZoomOut: fn(),
    onResetZoom: fn(),
    onFitAll: fn(),
  },
} satisfies Meta<typeof BoardMinimap>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 中に物がある区画に名前を付け、今見えている範囲を枠で示す。 */
export const Default: Story = { name: "区画と見えている範囲" };

/** 板に何も無いときは、ズームの列だけを出す。 */
export const Empty: Story = {
  name: "板に何も無い",
  args: { areas: [], items: [] },
};

/** 遠くに物があって区画が小さく描かれるときは、名前の代わりに印を出す（入らなければ何も出さない）。 */
export const SmallAreas: Story = {
  name: "小さい区画は印",
  args: {
    areas: boardAreas({
      outcome: [{ x: 0, y: 0, width: 420, height: 520 }],
      mockup: [],
      ai: [],
      prd: [{ x: 2600, y: 0, width: 360, height: 420 }],
    }),
    items: [{ x: 9000, y: 6000, width: 200, height: 150 }],
  },
};

/** 成果にだけ物があるとき。先の区画（モックアップ・AI・PRD）は点線と薄い文字でうっすら待たせる。 */
export const UpcomingAreas: Story = {
  name: "先の区画はうっすら",
  args: {
    areas: boardAreas({
      outcome: [{ x: 0, y: 0, width: 960, height: 640 }],
      mockup: [],
      ai: [],
      prd: [],
    }),
    items: [],
    camera: { x: 0, y: 0, zoom: 0.75 },
  },
};

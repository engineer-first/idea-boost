import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import { prdResponseFixture } from "@/contracts/outcome-prd.fixture";
import type { PrdBoardMaterials } from "@/contracts/prd-board-materials";
import { prdBoardMaterialsFixture } from "@/contracts/prd-board-materials.fixture";
import { previewPrdDoc } from "../logic/use-prd-doc.fixture";
import { ContinuationPrd } from "./continuation-prd";

const meta = {
  title: "Room/ContinuationPrd",
  component: ContinuationPrd,
  parameters: { outcomePrd: true },
  decorators: [
    (Story) => (
      <div className="relative h-[1400px] w-[660px] bg-canvas">
        <Story />
      </div>
    ),
  ],
  args: {
    originRoomId: completedRoomFixture().roomId,
    card: { x: 40, y: 24 },
    view: "board",
    onViewChange: fn(),
    onCloseSide: fn(),
    inlineEditable: false,
    sideHost: null,
    getZoom: () => 1,
    onMove: fn(),
    onResize: fn(),
    materials: (): PrdBoardMaterials | null => prdBoardMaterialsFixture(),
    // 同時に書く文書はサーバーの代わりに手元で作る。
    connect: previewPrdDoc(prdResponseFixture()),
  },
} satisfies Meta<typeof ContinuationPrd>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 盤面を小さく見ているときの札。成果の PRD と同じ文字を読むだけにし、開き方を選んでもらう。 */
export const OnBoard: Story = { name: "盤面の札（読むだけ）" };

/** 盤面の札の上でその場で書く。 */
export const OnBoardInline: Story = {
  name: "盤面の札（その場で書く）",
  args: { inlineEditable: true },
};

const fullPrd = prdResponseFixture();
/** 8 節とも 1 行ずつ書いた札。 */
export const OnBoardInlineWritten: Story = {
  name: "盤面の札（全部の節を書いた）",
  args: {
    inlineEditable: true,
    connect: previewPrdDoc({
      ...fullPrd,
      sections: fullPrd.sections.map((section) => ({
        ...section,
        body: "空きコマの学生",
      })),
    }),
  },
};

/** 角を引いて大きくした札の上でその場で書く。 */
export const OnBoardInlineResized: Story = {
  name: "盤面の札（大きくしてその場で書く）",
  args: { inlineEditable: true, card: { x: 40, y: 24, width: 540 } },
};

/** 全画面。「画面と流れ」に盤面の材料を入れるボタンが出る。 */
export const FullScreen: Story = { name: "全画面", args: { view: "full" } };

/** 盤面にまだ画面も投資も無い。材料を入れるボタンは押せない。 */
export const NoMaterials: Story = {
  name: "材料なし",
  args: { view: "full", materials: () => null },
};

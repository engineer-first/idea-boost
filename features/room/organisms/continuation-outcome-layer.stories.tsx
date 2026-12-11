import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { nextStepFixture } from "@/contracts/outcome-follow-through.fixture";
import { outcomeItemRects } from "../logic/continuation-outcome-layout";
import { ContinuationOutcomeLayer } from "./continuation-outcome-layer";

const rects = outcomeItemRects(
  {
    originRoomId: "11111111-1111-4111-8111-111111111111",
    cards: [{ phase: 3, content: "アイデア", x: 0, y: 0 }],
  },
  [],
  ["map", "nextSteps"],
);

/** 決めた札の列の左に置く 2 枚。見本では札の列の左端を枠の右寄りに置く（板の座標をそのまま px で置く）。 */
const meta = {
  title: "Room/ContinuationOutcomeLayer",
  component: ContinuationOutcomeLayer,
  decorators: [
    (Story) => (
      <div className="relative h-[1100px] w-[720px] overflow-hidden bg-canvas">
        <div className="absolute top-4 left-[680px]">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    rects,
    outcome: {
      issue: "空きコマに一緒に勉強する仲間が見つからない",
      hmw: "どうすれば気軽に学び合う仲間と出会えるだろう？",
      idea: "空きコマに学び合う仲間と出会える勉強マッチ",
    },
    alternatives: { status: "idle", data: null, onLoad: fn() },
    steps: [
      nextStepFixture(),
      nextStepFixture({
        id: "22222222-2222-4222-8222-222222222222",
        owner: "B さん",
        action: "募集の文を 1 枚書く",
        due: null,
        status: "planned",
      }),
    ],
    getZoom: () => 1,
    onMove: fn(),
  },
} satisfies Meta<typeof ContinuationOutcomeLayer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** まとめマップは読むだけで、枝を開くとほかに出た案を読む。次に試すことは成果の画面と同じ言い方で並べる。 */
export const Default: Story = { name: "まとめマップと次に試すこと" };

/** 次に試すことが無いときは、まとめマップだけを出す。 */
export const MapOnly: Story = {
  name: "まとめマップだけ",
  args: { steps: [] },
};

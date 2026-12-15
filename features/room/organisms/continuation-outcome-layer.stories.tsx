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
  ["nextSteps"],
);

/** 重ねた決定の札の左に置く札。見本では札の列の左端を枠の右寄りに置く（板の座標をそのまま px で置く）。 */
const meta = {
  title: "Room/ContinuationOutcomeLayer",
  component: ContinuationOutcomeLayer,
  decorators: [
    (Story) => (
      <div className="relative h-[420px] w-[720px] overflow-hidden bg-canvas">
        <div className="absolute top-4 left-[700px]">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    rects,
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

/** 次に試すことは成果の画面と同じ言い方で並べる。担当の名前は出さない。 */
export const Default: Story = { name: "次に試すこと" };

/** AI に一緒に頼む物として選んだ札は、輪で示す。 */
export const Selected: Story = {
  name: "選んだ札",
  args: { selected: new Set(["nextSteps"]), onSelect: fn() },
};

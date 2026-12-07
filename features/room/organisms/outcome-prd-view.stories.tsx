import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import type { PrdResponse } from "@/contracts/outcome-prd";
import {
  emptyPrdResponseFixture,
  prdResponseFixture,
} from "@/contracts/outcome-prd.fixture";
import { type ConnectPrdDoc, usePrdDoc } from "../logic/use-prd-doc";
import { linkedPrdDocs, previewPrdDoc } from "../logic/use-prd-doc.fixture";
import { PrdConnectorGuide } from "../molecules/prd-connector-guide";
import { OutcomePrdView, type OutcomePrdViewProps } from "./outcome-prd-view";

/** 手元の文書（サーバーの代わり）につないだ PRD。 */
function Connected({
  connect,
  roomId = "room",
  ...props
}: Partial<OutcomePrdViewProps> & {
  data: PrdResponse | null;
  connect: ConnectPrdDoc;
  roomId?: string;
}) {
  const doc = usePrdDoc(roomId, { connect });
  return (
    <OutcomePrdView
      loading={false}
      loadError={null}
      onRetry={fn()}
      onReload={fn()}
      {...doc}
      {...props}
    />
  );
}

const data = prdResponseFixture();
const meta = {
  title: "Room/OutcomePrdView",
  component: Connected,
  args: { data, connect: previewPrdDoc(data) },
} satisfies Meta<typeof Connected>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 課題を人が、解決策を AI が書いた下書き。AI が書いた節には、人が書き足すまで印を添える。 */
export const Default: Story = {};
/** ほかの人が同じ PRD を開き、課題の途中にカーソルを置いている。名前と付箋の色で出す。 */
export const WithPeer: Story = {
  args: {
    connect: previewPrdDoc(data, {
      peer: { name: "佐藤", colorId: "blue", section: "problem", index: 12 },
    }),
  },
};
export const Empty: Story = {
  args: {
    data: emptyPrdResponseFixture(),
    connect: previewPrdDoc(emptyPrdResponseFixture()),
  },
};
/** 文書がそろうまで。 */
export const Loading: Story = {
  args: { connect: previewPrdDoc(data, { synced: false }) },
};
export const LoadError: Story = {
  args: { data: null, loadError: "PRD の下書きを読み込めませんでした。" },
};
/** 切れた。打った分は残り、つながると届く。書くのは止めない。 */
export const Offline: Story = { args: { status: "offline" } };
/** サーバーが閉じた（ログインの期限・閲覧できなくなった）。 */
export const Closed: Story = { args: { status: "closed" } };
/** Google でログインした人に、自分の Claude で書く案内を見出しの下に置く。 */
export const WithConnector: Story = {
  args: {
    guide: (
      <PrdConnectorGuide
        url="https://ideaboost.dev/api/mcp"
        roomId="9c7a1e2b-1111-4111-8111-111111111111"
      />
    ),
  },
};
/** 成果の PRD の段。カードを組み立てるキャンバスへの入口を出す。 */
export const WithCanvasEntry: Story = {
  args: { canvasHref: "/completed-rooms/room/graph" },
};

const [connectMe, connectOther] = linkedPrdDocs(data, [
  { name: "田中", colorId: "yellow" },
  { name: "佐藤", colorId: "blue" },
]);
/** 2 人が同じ PRD を開いた。左で打った文字とカーソルが、右に届く（サーバーの代わりに手元でつなぐ）。 */
export const TwoPeople: Story = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <div className="grid gap-6 p-4 md:grid-cols-2">
      <div data-testid="me">
        <Connected data={data} connect={connectMe} roomId="me" />
      </div>
      <div data-testid="other">
        <Connected data={data} connect={connectOther} roomId="other" />
      </div>
    </div>
  ),
};

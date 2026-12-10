import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { prdAiRequestFixture } from "@/contracts/ai-requests.fixture";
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
/** Google でログインした人に、自分の AI で書く案内を見出しの下に置く。 */
export const WithConnector: Story = {
  args: {
    guide: <PrdConnectorGuide roomId="9c7a1e2b-1111-4111-8111-111111111111" />,
  },
};

/** 続きのキャンバスの札から開いたとき。「画面と流れ」に盤面の材料を入れるボタン、書いた節に「続きを自分の AI に頼む」が出る。 */
export const OnContinuationCanvas: Story = {
  args: {
    materials: {
      available: true,
      build: () => "盤面の画面（写した時点）\n- 画面 1（画像）",
    },
    continueUrl: () => "https://claude.ai/new",
  },
};
/** 自分の AI が待ち受け中。「続きを自分の AI に頼む」は外へ移らず、その場で頼むボタンになる（ADR 0057）。 */
export const WithAiListening: Story = {
  args: {
    ...OnContinuationCanvas.args,
    aiAsk: {
      listening: true,
      pending: () => null,
      ask: () => {},
      cancel: () => {},
    },
  },
};
/** 課題の節を頼んで、AI が受け取る前。「回答待ち」とやめるを出す。 */
export const WithAiWaiting: Story = {
  args: {
    ...OnContinuationCanvas.args,
    aiAsk: {
      listening: true,
      pending: (section) =>
        section === "problem" ? prdAiRequestFixture() : null,
      ask: () => {},
      cancel: () => {},
    },
  },
};
/** AI が受け取って書いている。やめられない。 */
export const WithAiWorking: Story = {
  args: {
    ...OnContinuationCanvas.args,
    aiAsk: {
      listening: true,
      pending: (section) =>
        section === "problem"
          ? prdAiRequestFixture({ status: "working" })
          : null,
      ask: () => {},
      cancel: () => {},
    },
  },
};
/** 続きのキャンバスに、まだ画面も投資も無い。材料のボタンは押せず、わけを添える。 */
export const NoBoardMaterials: Story = {
  args: { materials: { available: false, build: () => null } },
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

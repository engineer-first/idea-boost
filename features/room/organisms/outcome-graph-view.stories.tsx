import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { GRAPH_ROOT_ID, type GraphResponse } from "@/contracts/outcome-graph";
import {
  emptyGraphResponseFixture,
  graphResponseFixture,
  GRAPH_FIXTURE_IDS as ids,
} from "@/contracts/outcome-graph.fixture";
import { prdResponseFixture } from "@/contracts/outcome-prd.fixture";
import {
  canContinueFrom,
  pathOf,
  placeChild,
} from "../logic/outcome-graph-layout";
import { usePrdDoc } from "../logic/use-prd-doc";
import { previewPrdDoc } from "../logic/use-prd-doc.fixture";
import { OutcomeGraphView } from "./outcome-graph-view";
import { OutcomePrdView } from "./outcome-prd-view";

const prd = prdResponseFixture();
const connectPrd = previewPrdDoc(prd);
/** 手元の文書（サーバーの代わり）につないだ PRD。 */
function PreviewPrd() {
  const doc = usePrdDoc("room", { connect: connectPrd });
  return (
    <OutcomePrdView
      data={prd}
      loading={false}
      loadError={null}
      onRetry={fn()}
      onReload={fn()}
      {...doc}
    />
  );
}

const graph = graphResponseFixture();
const numbers = new Map(graph.cards.map((card, index) => [card.id, index + 1]));
const pathOfMerge = new Set([
  GRAPH_ROOT_ID,
  ids.pain,
  ids.mvpOne,
  ids.mvpThree,
  ids.mockup,
  ids.merge,
]);
const pain = graph.cards[0];
if (!pain) throw new Error("fixture");

const meta = {
  title: "Room/OutcomeGraphView",
  component: OutcomeGraphView,
  parameters: { layout: "fullscreen" },
  // 実際のページと同じく、上にアプリのヘッダーがある画面の残りに置く。
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col overflow-hidden">
        {/* AppHeader（app/app-header.tsx）の実際の高さ。 */}
        <div aria-hidden="true" className="h-[69px] shrink-0 border-b" />
        <div
          data-testid="app-main"
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    graph,
    loadFailed: false,
    onRetry: fn(),
    selected: [ids.merge],
    path: pathOfMerge,
    labelOf: (id: string) =>
      id === GRAPH_ROOT_ID ? "決めた内容" : `#${numbers.get(id) ?? 0}`,
    onSelect: fn(),
    onMove: fn(),
    merging: false,
    onToggleMerge: fn(),
    composer: {
      from: "#5",
      mode: { kind: "run", url: "https://claude.ai/new?q=example" },
      onPlace: fn(async () => true),
      placing: false,
      error: null,
    },
    readable: null,
    prd: <PreviewPrd />,
    backHref: "#",
    phone: false,
    wide: true,
  },
} satisfies Meta<typeof OutcomeGraphView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** PC：左にカードのキャンバス、右に PRD。合流のカードを選び、AI に渡る経路の線を青で示す。 */
export const Wide: Story = {};
/** 回答の入ったカードを選び、続きを書く。全文も読める。 */
export const ComposeFromAnswer: Story = {
  args: {
    selected: [ids.pain],
    path: new Set([GRAPH_ROOT_ID, ids.pain]),
    composer: {
      from: "#1 の先に書く",
      mode: { kind: "compose" },
      onPlace: fn(async () => true),
      placing: false,
      error: null,
    },
    readable: { card: pain, number: 1 },
  },
};
/** 全文を読む。 */
export const ReadAll: Story = {
  args: { ...ComposeFromAnswer.args },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "全文を読む" }),
    );
    const dialog = await within(document.body).findByRole("dialog");
    await expect(dialog).toHaveTextContent("相手を探す手間がかかる");
  },
};
/** まだカードの無いとき。決めた内容を選んであり、そのまま先に書ける。 */
export const Empty: Story = {
  args: {
    graph: emptyGraphResponseFixture(),
    selected: [GRAPH_ROOT_ID],
    path: new Set([GRAPH_ROOT_ID]),
    composer: {
      from: "決めた内容 の先に書く",
      mode: { kind: "compose" },
      onPlace: fn(async () => true),
      placing: false,
      error: null,
    },
  },
};
/** タブレット幅：キャンバスと PRD をタブで切り替える。 */
export const Narrow: Story = { args: { wide: false } };
/** タブレット幅で PRD のタブを開いたところ。 */
export const NarrowPrd: Story = {
  args: { wide: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("tab", { name: "PRD" }),
    );
  },
};
/** スマホ縦：キャンバスの代わりに一覧にし、下に操作を置く。 */
export const Phone: Story = {
  args: { wide: false, phone: true },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};
export const Loading: Story = { args: { graph: null } };
export const LoadFailed: Story = { args: { graph: null, loadFailed: true } };

/** 触って試す：カードを押して選び（⌘ / Ctrl を押しながらで合流）、動かし、先に置ける。保存はしない。 */
export const Playground: Story = {
  render: function Render(args) {
    const [state, setState] = useState<GraphResponse>(graph);
    const [selected, setSelected] = useState<string[]>([GRAPH_ROOT_ID]);
    const [merging, setMerging] = useState(false);
    const byId = new Map(state.cards.map((card) => [card.id, card]));
    const number = new Map(
      state.cards.map((card, index) => [card.id, index + 1]),
    );
    const label = (id: string) =>
      id === GRAPH_ROOT_ID ? "決めた内容" : `#${number.get(id) ?? 0}`;
    return (
      <OutcomeGraphView
        {...args}
        graph={state}
        selected={selected}
        path={pathOf(state.cards, selected)}
        labelOf={label}
        merging={merging}
        onToggleMerge={() => setMerging((value) => !value)}
        onSelect={(id, add) =>
          setSelected((current) =>
            add
              ? current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
              : [id],
          )
        }
        onMove={(id, x, y) =>
          setState((current) => ({
            ...current,
            cards: current.cards.map((card) =>
              card.id === id ? { ...card, x, y } : card,
            ),
          }))
        }
        composer={{
          from: `${selected.map(label).join("・")} の先に書く`,
          mode: selected.every((id) => canContinueFrom(id, byId))
            ? { kind: "compose" }
            : { kind: "blocked" },
          onPlace: async (kind, instruction) => {
            const id = crypto.randomUUID();
            setState((current) => ({
              ...current,
              cards: [
                ...current.cards,
                {
                  id,
                  kind,
                  parents: selected,
                  instruction,
                  answer: null,
                  ...placeChild(current.cards, selected),
                  createdAt: Date.now(),
                  mine: true,
                },
              ],
            }));
            setSelected([id]);
            setMerging(false);
            return true;
          },
          placing: false,
          error: null,
        }}
      />
    );
  },
};

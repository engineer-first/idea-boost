import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn, userEvent, within } from "storybook/test";
import {
  emptyPrdResponseFixture,
  prdResponseFixture,
} from "@/contracts/outcome-prd.fixture";
import { PrdConnectorGuide } from "../molecules/prd-connector-guide";
import { OutcomePrdView } from "./outcome-prd-view";

const meta = {
  title: "Room/OutcomePrdView",
  component: OutcomePrdView,
  args: {
    data: prdResponseFixture(),
    loading: false,
    loadError: null,
    saving: null,
    feedback: null,
    onRetry: fn(),
    onSave: fn(),
  },
} satisfies Meta<typeof OutcomePrdView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 課題を人が、解決策を AI が書いた下書き。AI が書いた節には印を添える。 */
export const Default: Story = {};
export const Empty: Story = { args: { data: emptyPrdResponseFixture() } };
export const Loading: Story = { args: { data: null, loading: true } };
export const LoadError: Story = {
  args: { data: null, loadError: "PRD の下書きを読み込めませんでした。" },
};
export const Saved: Story = {
  args: { feedback: { section: "problem", kind: "saved" } },
};
export const SaveFailed: Story = {
  args: { feedback: { section: "problem", kind: "error" } },
};
export const Saving: Story = { args: { saving: "problem" } };
/** 書きかけの節を、ほかの人が先に保存した。書きかけを残して知らせ、最新に戻せる。 */
export const Stale: Story = {
  render: function Render(args) {
    const [data, setData] = useState(args.data);
    return (
      <>
        <button
          type="button"
          onClick={() =>
            setData(
              data && {
                ...data,
                sections: data.sections.map((section) =>
                  section.key === "problem"
                    ? {
                        ...section,
                        body: "ほかの人が先に書いた課題",
                        revision: section.revision + 1,
                      }
                    : section,
                ),
              },
            )
          }
        >
          ほかの人が保存する（story 用）
        </button>
        <OutcomePrdView {...args} data={data} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const problem = canvas.getByRole("group", { name: "課題" });
    await userEvent.type(within(problem).getByRole("textbox"), "（書きかけ）");
    await userEvent.click(
      canvas.getByRole("button", { name: "ほかの人が保存する（story 用）" }),
    );
  },
};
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

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { GraphComposer } from "./graph-composer";

const meta = {
  title: "Room/GraphComposer",
  component: GraphComposer,
  args: {
    from: "決めた内容 の先に書く",
    mode: { kind: "compose" },
    merging: false,
    onToggleMerge: fn(),
    onPlace: fn(async () => true),
    placing: false,
    error: null,
  },
  decorators: [
    (Story) => (
      <div className="max-w-lg bg-canvas p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof GraphComposer>;
export default meta;
type Story = StoryObj<typeof meta>;

/** 選んだカードの先に、AI への指示か文脈を書いて置く。 */
export const Compose: Story = {};
/** 文脈を選び、書いて置く。置けたら入力欄を空に戻す。 */
export const PlaceNote: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("radio", { name: "文脈を足す" }));
    await userEvent.type(
      canvas.getByRole("textbox", { name: "足す文脈" }),
      "学内の掲示板は見られていない",
    );
    await userEvent.click(canvas.getByRole("button", { name: "置く" }));
    await expect(args.onPlace).toHaveBeenCalledWith(
      "note",
      "学内の掲示板は見られていない",
    );
    await expect(canvas.getByRole("textbox", { name: "足す文脈" })).toHaveValue(
      "",
    );
  },
};
/** 合流させるとき。ほかのカードも選べることを添える。 */
export const Merging: Story = {
  args: { merging: true, from: "#2・#4 の先に書く" },
};
/** 自分の回答待ちのカード。自分の Claude で実行する。 */
export const Run: Story = {
  args: {
    from: "#5",
    mode: { kind: "run", url: "https://claude.ai/new?q=example" },
  },
};
/** ゲストの回答待ちのカード。Google でログインしてから実行する。 */
export const SignIn: Story = {
  args: { mode: { kind: "signIn", onSignIn: fn(async () => {}) } },
};
export const WaitingOthers: Story = {
  args: { mode: { kind: "waitingOthers" } },
};
export const Blocked: Story = { args: { mode: { kind: "blocked" } } };
export const PlaceFailed: Story = {
  args: { error: "カードを置けませんでした。もう一度置いてください。" },
};
export const ReadAll: Story = { args: { onReadAll: fn() } };
/** 置いている間。二重に置けないようにする。 */
export const Placing: Story = { args: { placing: true } };

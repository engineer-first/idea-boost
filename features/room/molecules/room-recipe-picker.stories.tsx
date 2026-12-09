import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { RoomRecipePicker } from "./room-recipe-picker";

// ホームのルームを作成の欄と同じ幅で見る。PC は 480px（左の列）、スマホ縦は 358px（390px の画面の内側）。
const meta = {
  title: "Room/RoomRecipePicker",
  component: RoomRecipePicker,
  args: { name: "recipe", customHref: "/home/flow" },
  decorators: [
    (Story, context) => (
      <form style={{ width: context.parameters.pickerWidth ?? 480 }}>
        <Story />
      </form>
    ),
  ],
} satisfies Meta<typeof RoomRecipePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

// 最初は「自分でカスタマイズ」の入口だけ。時間は出さない。
export const Collapsed: Story = {};

const openList = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  await userEvent.click(
    canvas.getByRole("button", { name: "自分でカスタマイズ" }),
  );
  return canvas;
};

// 開くと、プリセットを時間とステップの絵つきで並べる。
export const Open: Story = {
  play: async ({ canvasElement }) => {
    await openList(canvasElement);
  },
};

export const OpenNarrow: Story = {
  parameters: { pickerWidth: 358 },
  play: async ({ canvasElement }) => {
    await openList(canvasElement);
  },
};

// プリセットを選ぶと、一覧の下に「〜で作ります・戻す」が出る。
export const PresetChosen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await openList(canvasElement);
    await userEvent.click(
      canvas.getByRole("radio", { name: /投票だけで決める/ }),
    );
    await expect(
      canvas.getByText("「投票だけで決める」で作ります"),
    ).toBeVisible();
  },
};

export const Disabled: Story = { args: { disabled: true } };

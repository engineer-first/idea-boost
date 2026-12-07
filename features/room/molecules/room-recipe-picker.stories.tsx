import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { RoomRecipePicker } from "./room-recipe-picker";

// ホームのルームを作成の欄と同じ幅で見る。PC は 720px、スマホ縦は 358px（390px の画面の内側）。
const meta = {
  title: "Room/RoomRecipePicker",
  component: RoomRecipePicker,
  args: { name: "recipe" },
  decorators: [
    (Story, context) => (
      <form style={{ width: context.parameters.pickerWidth ?? 720 }}>
        <Story />
      </form>
    ),
  ],
} satisfies Meta<typeof RoomRecipePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

// 最初は選んだ見本の 1 行だけ。
export const Collapsed: Story = {};

const openList = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: /流れを変える/ }));
  return canvas;
};

export const Wide: Story = {
  play: async ({ canvasElement }) => {
    await openList(canvasElement);
  },
};

export const Narrow: Story = {
  parameters: { pickerWidth: 358 },
  play: async ({ canvasElement }) => {
    await openList(canvasElement);
  },
};

// 30 分に絞ると、収まる見本だけが並び、いちばん長いさっとが大きく出る。
export const FilteredByTime: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await openList(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "30分" }));
    await expect(canvas.getByRole("radio", { name: /さっと/ })).toBeChecked();
  },
};

// 新しい企画では 30 分・15 分に合う見本がないので、その札は押せない。
export const FilteredByScene: Story = {
  parameters: { pickerWidth: 358 },
  play: async ({ canvasElement }) => {
    const canvas = await openList(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "新しい企画" }));
    await expect(canvas.getByRole("button", { name: "15分" })).toBeDisabled();
  },
};

export const Disabled: Story = { args: { disabled: true } };

// 流れを決めずにフリーボードで始める。見本の最後の 1 行から選び、閉じた欄にも出る。
export const FreeBoard: Story = {
  play: async ({ canvasElement }) => {
    await openList(canvasElement);
    const body = within(document.body);
    await userEvent.click(body.getByRole("radio", { name: /フリーボード/ }));
    await expect(
      body.getByRole("radio", { name: /フリーボード/ }),
    ).toBeChecked();
  },
};

// フリーボードを選んで閉じた欄。時間は出さない。
export const FreeBoardChosen: Story = {
  parameters: { pickerWidth: 358 },
  play: async ({ canvasElement }) => {
    const canvas = await openList(canvasElement);
    const body = within(document.body);
    await userEvent.click(body.getByRole("radio", { name: /フリーボード/ }));
    await userEvent.click(
      body.getByRole("button", { name: "フリーボードにする" }),
    );
    await expect(
      canvas.getByRole("button", { name: /流れを変える/ }),
    ).toHaveTextContent("フリーボード");
  },
};

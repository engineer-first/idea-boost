import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  SaveRoomFlowField,
  type SaveRoomFlowResult,
} from "./save-room-flow-field";

const meta = {
  title: "Room/SaveRoomFlowField",
  component: SaveRoomFlowField,
  parameters: { layout: "padded" },
  args: {
    setupKey: "default",
    onSave: fn(async (): Promise<SaveRoomFlowResult> => ({ ok: true })),
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 680 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SaveRoomFlowField>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
// 残したあと。ホームのどこから選べるかを添える。
export const Saved: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "この流れに名前をつけて残す" }),
      "定例の30分{Enter}",
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "「定例の30分」を残しました",
    );
  },
};
// 上限まで残しているとき。
export const Full: Story = {
  args: {
    onSave: fn(
      async (): Promise<SaveRoomFlowResult> => ({
        ok: false,
        error:
          "残せる流れは10件までです。使わない流れを消してから残してください。",
      }),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByRole("textbox", { name: "この流れに名前をつけて残す" }),
      "定例の30分{Enter}",
    );
    await canvas.findByRole("alert");
  },
};
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 358 }}>
        <Story />
      </div>
    ),
  ],
};

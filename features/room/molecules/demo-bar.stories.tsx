import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { DemoBar } from "./demo-bar";

const meta = {
  title: "Room/DemoBar",
  component: DemoBar,
  args: {
    action: "fill",
    disabled: false,
    onAction: fn(),
    inviteUrl: "https://example.test/invite/ABC234?from=demo",
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof DemoBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fill: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "見本を入れる" }),
    );
    await expect(args.onAction).toHaveBeenCalledWith("fill");
  },
};

export const Next: Story = {
  args: { action: "next" },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "次へ" }),
    );
    await expect(args.onAction).toHaveBeenCalledWith("next");
  },
};

export const Publish: Story = { args: { action: "publish" } };

export const Waiting: Story = { args: { action: "next", disabled: true } };

// 自分で投票・決定する番の間は、盤面の付箋より目立たせない。
export const OwnTurn: Story = {
  args: { action: "fill", quiet: true },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "見本を入れる" }),
    );
    await expect(args.onAction).toHaveBeenCalledWith("fill");
  },
};

// 来た人の画面には、見本の印だけを出す。
export const Visitor: Story = {
  args: { action: null, inviteUrl: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("見本")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

export const QrOpen: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      body.getByRole("button", { name: "参加用の QR を出す" }),
    );
    await expect(
      await body.findByRole("img", { name: "参加用の QR コード" }),
    ).toBeVisible();
  },
};

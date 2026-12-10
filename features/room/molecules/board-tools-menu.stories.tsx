import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { BoardToolsMenu } from "./board-tools-menu";

const meta = {
  title: "Room/BoardToolsMenu",
  component: BoardToolsMenu,
  args: { features: { pen: true }, disabled: false, onChange: fn() },
  decorators: [
    (Story) => (
      <div style={{ padding: 16, height: 200 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BoardToolsMenu>;
export default meta;
type Story = StoryObj<typeof meta>;

// 開いたところ。使っている道具に印が付く。
export const Open: Story = {
  name: "開いたところ",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    await expect(
      within(document.body).getByRole("checkbox", { name: "ペン" }),
    ).toBeChecked();
  },
};

// ペンを外したところ。
export const PenOff: Story = {
  name: "ペンを外した",
  args: { features: { pen: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    await expect(
      within(document.body).getByRole("checkbox", { name: "ペン" }),
    ).not.toBeChecked();
  },
};

// 付箋を文字でコピーしたところ。自分の AI や議事録へ貼れる。
export const CopyText: Story = {
  name: "文字でコピー",
  args: { onCopyText: fn(async () => {}) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    const body = within(document.body);
    await userEvent.click(
      body.getByRole("button", { name: "付箋を文字でコピー" }),
    );
    await expect(await body.findByText("コピーしました")).toBeVisible();
  },
};

// 盤面を見たままの PDF で保存したところ。終わるまでは押しても何もせず、終わったらメニューの中に小さく出す。
export const ExportPdf: Story = {
  name: "PDF で保存",
  args: { onExport: fn(async () => {}) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    const body = within(document.body);
    await userEvent.click(body.getByRole("button", { name: "PDF で保存" }));
    await expect(args.onExport).toHaveBeenCalledWith("pdf");
    await expect(await body.findByText("保存しました")).toBeVisible();
    await expect(
      body.getByRole("button", { name: "画像で保存" }),
    ).not.toHaveAttribute("aria-disabled");
  },
};

// 書き出している途中。押した行は回る印に変わり、もう一方の行は薄くなる。
export const Exporting: Story = {
  name: "保存している途中",
  args: { onExport: fn(() => new Promise<void>(() => {})) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    const body = within(document.body);
    await userEvent.click(body.getByRole("button", { name: "PDF で保存" }));
    await expect(
      body.getByRole("button", { name: "PDF で保存" }),
    ).toHaveAttribute("aria-busy", "true");
  },
};

// 書き出せなかったところ。
export const ExportFailed: Story = {
  name: "保存できなかった",
  args: { onExport: fn(async () => Promise.reject(new Error("failed"))) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    const body = within(document.body);
    await userEvent.click(body.getByRole("button", { name: "画像で保存" }));
    await expect(args.onExport).toHaveBeenCalledWith("png");
    await expect(await body.findByText("保存できませんでした")).toBeVisible();
  },
};

// 「置き場所を選ぶ」を切ったところ。書いた付箋は手元に置かず、すぐ板に出る。
export const HoldOff: Story = {
  name: "置き場所を選ぶを切った",
  args: { features: { pen: true, hold: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "ほかの道具" }));
    await expect(
      within(document.body).getByRole("checkbox", { name: "置き場所を選ぶ" }),
    ).not.toBeChecked();
  },
};

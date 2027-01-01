import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SelectedActionsRow } from "./selected-actions-row";

const box = { x: 120, y: 120, width: 160, height: 120 };

// 選んだ物の代わりの箱と、その操作の置き場所を見せる。
const meta = {
  title: "Room/SelectedActionsRow",
  component: SelectedActionsRow,
  args: {
    live: undefined,
    camera: { x: 0, y: 40, zoom: 1 },
    boxes: [box],
    children: () => (
      <div className="pointer-events-auto rounded-lg border bg-background px-3 py-2 text-sm shadow-tool">
        操作の列
      </div>
    ),
  },
  decorators: [
    (Story, { args }) => (
      <div className="relative h-96">
        <div
          className="absolute rounded-md border border-state-select"
          style={{
            left: args.camera.x + box.x,
            top: args.camera.y + box.y,
            width: box.width,
            height: box.height,
          }}
        />
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SelectedActionsRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Above: Story = { name: "上" };
export const Below: Story = {
  name: "上の余白が足りないときは下",
  args: { topClearance: 200 },
};

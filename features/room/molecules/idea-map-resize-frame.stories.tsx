import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { IdeaMapResizeFrame } from "./idea-map-resize-frame";
import { IdeaValueFeasibilityMap } from "./idea-value-feasibility-map";

// ボードと同じく原点（マップ面の中心）を枠の中央へ置き、cameraZoom で縮小して見せる。
const meta = {
  title: "Room/IdeaMapResizeFrame",
  component: IdeaMapResizeFrame,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    sizeLevel: 4,
    cameraZoom: 0.4,
    disabledReason: null,
    onResize: fn(),
  },
  render: function Render(args) {
    const [sizeLevel, setSizeLevel] = useState(args.sizeLevel);
    return (
      <div className="relative h-[760px] overflow-hidden bg-muted/20">
        <div
          className="absolute top-1/2 left-1/2"
          style={{
            transform: `scale(${args.cameraZoom})`,
            transformOrigin: "0 0",
          }}
        >
          <IdeaValueFeasibilityMap
            sizeLevel={sizeLevel}
            cameraZoom={args.cameraZoom}
          />
          <IdeaMapResizeFrame
            {...args}
            sizeLevel={sizeLevel}
            onResize={(next) => {
              args.onResize(next);
              setSizeLevel(next);
            }}
          />
        </div>
      </div>
    );
  },
} satisfies Meta<typeof IdeaMapResizeFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "端と角を引いて広さを変える",
};

export const Disabled: Story = {
  name: "付箋のドラッグ中は変えられない",
  args: { disabledReason: "付箋のドラッグ中は変更できません。" },
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PrdSidePanel } from "./prd-side-panel";

const meta = {
  title: "Room/PrdSidePanel",
  component: PrdSidePanel,
  args: {
    onViewChange: fn(),
    onClose: fn(),
    children: (
      <p className="text-sm text-muted-foreground">
        ここに成果の PRD の文書が入ります（中身は ContinuationPrd の stories
        で確かめる）。
      </p>
    ),
  },
} satisfies Meta<typeof PrdSidePanel>;
export default meta;

/** 盤面の横に並べて開いた枠。右上から盤面の札・全画面へ移れる。 */
export const Default: StoryObj<typeof meta> = { name: "横に並べて開く" };

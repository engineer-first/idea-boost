import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { PrdCardDialog } from "./prd-card-dialog";

const meta = {
  title: "Room/PrdCardDialog",
  component: PrdCardDialog,
  args: {
    open: true,
    onViewChange: fn(),
    children: (
      <p className="text-sm text-muted-foreground">
        ここに成果の PRD の欄が入ります（中身は ContinuationPrd の stories
        で確かめる）。
      </p>
    ),
  },
} satisfies Meta<typeof PrdCardDialog>;
export default meta;

/** 札を全画面で開いた枠。中身の PRD の欄は ContinuationPrd の stories にある。 */
export const Default: StoryObj<typeof meta> = { name: "全画面" };

/** スマホ縦。横に並べる開き方は出さない。 */
export const Phone: StoryObj<typeof meta> = {
  name: "横に並べられない",
  args: { sideAvailable: false },
};

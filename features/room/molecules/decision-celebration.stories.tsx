import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StickyNote } from "@/features/notes";
import { DecisionCelebration } from "./decision-celebration";

const meta = {
  title: "Room/DecisionCelebration",
  component: DecisionCelebration,
  parameters: { layout: "fullscreen" },
  args: { noteId: "preview-note", colors: ["yellow", "blue", "pink", "green"] },
} satisfies Meta<typeof DecisionCelebration>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: function Preview(args) {
    const [sequence, setSequence] = useState(0);
    return (
      <div className="grid h-dvh place-items-center bg-muted/20">
        <div
          data-testid="note-card"
          data-note-id={args.noteId}
          className="size-40"
        >
          <StickyNote noteId={args.noteId} isDecided={sequence > 0}>
            朝の準備に時間がかかる
          </StickyNote>
        </div>
        <Button onClick={() => setSequence((current) => current + 1)}>
          決定する
        </Button>
        {sequence > 0 ? <DecisionCelebration key={sequence} {...args} /> : null}
      </div>
    );
  },
};

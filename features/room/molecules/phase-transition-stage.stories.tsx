import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import type { PhaseNumber } from "@/contracts/room-flow";
import { PhaseTransitionStage } from "./phase-transition-stage";

type StageStoryArgs = { from: PhaseNumber; to: PhaseNumber };

// 本物の盤面の代わりに、フェーズの名前だけを書いた盤面を置く。
function SampleBoard({ phase }: { phase: PhaseNumber }) {
  return (
    <div
      style={{
        display: "grid",
        flex: "1 1 0%",
        placeItems: "center",
        background: "var(--color-canvas)",
        fontSize: 32,
        fontWeight: 700,
      }}
    >
      盤面 {phase}
    </div>
  );
}

// 盤面が引いて隣の盤面へ移る動きは 2 秒で終わるので、「もう一度」で何度でも見直せるようにする。
const meta = {
  title: "Room/PhaseTransitionStage",
  parameters: { layout: "fullscreen" },
  args: { from: 1, to: 2 },
  render: function Render({ from, to }) {
    const [run, setRun] = useState(0);
    return (
      <div
        style={{ display: "flex", flexDirection: "column", height: "100vh" }}
      >
        <button
          type="button"
          style={{ position: "absolute", top: 8, left: 8, zIndex: 50 }}
          onClick={() => setRun((value) => value + 1)}
        >
          もう一度
        </button>
        <PhaseTransitionStage
          transition={run > 0 ? { from, to, key: run, reduced: false } : null}
        >
          <SampleBoard phase={run > 0 ? to : from} />
        </PhaseTransitionStage>
      </div>
    );
  },
} satisfies Meta<StageStoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

// 課題の盤面から問いの盤面へ移る。
export const IssueToQuestion: Story = {};

// 問いの盤面からアイデアの盤面へ移る。
export const QuestionToIdea: Story = { args: { from: 2, to: 3 } };

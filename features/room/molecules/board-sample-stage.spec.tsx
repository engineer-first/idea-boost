import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { listFlowSteps } from "@/contracts/room-flow";
import { boardSampleSceneAt } from "../logic/board-sample-scene";
import { BoardSampleStage } from "./board-sample-stage";

const scene = boardSampleSceneAt(listFlowSteps([]), "1-4");
if (!scene) throw new Error("投票の場面が無い");

const counts = () =>
  screen
    .queryAllByTestId(/^dot-vote-badge-count-/)
    .map((count) => count.textContent);

describe("BoardSampleStage", () => {
  it("投票中は自分の票だけを見せ、終わると全員の票を見せる", () => {
    const props = { picture: { shape: "flow", scene }, label: "見本" } as const;
    const { rerender } = render(<BoardSampleStage {...props} voting />);
    expect(counts()).toEqual(["1"]);
    rerender(<BoardSampleStage {...props} />);
    expect(counts()).toEqual(["2", "1", "1", "1"]);
  });
});

// 開始待ちで外したステップは、ボードのステップの並び・予告の行き先・やり直しの操作から消える。
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultFlowSteps } from "@/contracts/flow-steps";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { AdvanceNoticeBand } from "./advance-notice-band";
import { BoardFlowSteps } from "./board-flow-steps";
import { BoardLocation } from "./board-location";
import { DecideNoteSheet } from "./decide-note-sheet";
import { PhaseStepTrail } from "./phase-step-trail";
import { RunoffStartButton } from "./runoff-start-button";
import { SkippedStepsProvider } from "./skipped-steps-context";
import { StepGuideIllustration } from "./step-guide-illustration";

function withSkipped(node: React.ReactNode, skippedSteps = ["1-3", "1-4"]) {
  return (
    <SkippedStepsProvider skippedSteps={skippedSteps as never}>
      {node}
    </SkippedStepsProvider>
  );
}

describe("外したステップのボード上の扱い", () => {
  it("今のフェーズのステップの帯に、外したステップを並べない", () => {
    render(withSkipped(<PhaseStepTrail phase={buildPhaseStep(2)} />));
    const trail = screen.getByTestId("phase-step-trail");
    const items = within(trail).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(trail).not.toHaveTextContent("整理");
    expect(trail).not.toHaveTextContent("投票");
  });

  it("全体の流れに外したステップを並べない", () => {
    render(withSkipped(<BoardFlowSteps phase={buildPhaseStep(2)} />));
    const list = screen.getAllByRole("list")[0];
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(list).not.toHaveTextContent("グループ化");
  });

  it("進み具合の数から外したステップを除く", () => {
    render(withSkipped(<BoardLocation phase={buildPhaseStep(5)} />));
    const rail = screen.getByTestId("board-progress-rail");
    expect(rail).toHaveAttribute("aria-valuemax", "12");
    expect(rail).toHaveAttribute("aria-valuenow", "3");
  });

  it("現在地の「次:」は外したステップを飛ばした行き先を示す", () => {
    render(withSkipped(<BoardLocation phase={buildPhaseStep(2)} />));
    expect(screen.getByText(/^次/).parentElement).toHaveTextContent("決定");
    expect(screen.getByText(/^次/).parentElement).not.toHaveTextContent("整理");
  });

  it("予告は外したステップを飛ばした行き先を、全員に同じく示す", () => {
    render(
      withSkipped(
        <AdvanceNoticeBand
          cause="member"
          initiatorName="あおい"
          phase={{ kind: "step", phase: 1, step: 2 }}
          endsAt={Date.now() + 5000}
          serverOffsetMs={0}
          stop={{ kind: "hold", onStop: vi.fn() }}
        />,
      ),
    );
    const band = screen.getByRole("status");
    expect(band).toHaveTextContent("1-5");
    expect(band).not.toHaveTextContent("1-3");
    // 行き先でやることも、飛ばした先のものを示す。
    expect(band).toHaveTextContent("話し合って、課題を1つ決める");
    expect(band).not.toHaveTextContent("似た付箋を寄せて");
  });

  it("投票を外したフェーズの決定では、決選投票の入口を出さない", () => {
    render(
      withSkipped(
        <RunoffStartButton
          phaseNumber={1}
          appearance="band"
          disabled={false}
          onStart={vi.fn()}
        />,
      ),
    );
    expect(
      screen.queryByRole("button", { name: "決選投票" }),
    ).not.toBeInTheDocument();
  });

  it("投票を残したフェーズの決定では、決選投票の入口を出す", () => {
    render(
      withSkipped(
        <RunoffStartButton
          phaseNumber={1}
          appearance="band"
          disabled={false}
          onStart={vi.fn()}
        />,
        [],
      ),
    );
    expect(screen.getByRole("button", { name: "決選投票" })).toBeEnabled();
  });

  it("スマホの決定のシートでも、投票を外したフェーズでは票の数を出さない", () => {
    const sheet = (
      <DecideNoteSheet
        phaseNumber={1}
        votePhase={1}
        note={{
          color: "yellow",
          content: "課題",
          subjectiveCount: 0,
          objectiveCount: 0,
        }}
        disabled={false}
        onDecide={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const { unmount } = render(sheet);
    expect(screen.getByTestId("decide-note-sheet-votes")).toBeInTheDocument();
    unmount();
    render(withSkipped(sheet));
    expect(
      screen.queryByTestId("decide-note-sheet-votes"),
    ).not.toBeInTheDocument();
  });

  it("投票を外したフェーズの決め方の図は、見本の付箋に票の数を出さない", () => {
    const { unmount } = render(
      <StepGuideIllustration kind="decision" alt="決め方" votePhase={1} />,
    );
    expect(document.body).toHaveTextContent(/票/);
    unmount();
    render(
      withSkipped(
        <StepGuideIllustration kind="decision" alt="決め方" votePhase={1} />,
      ),
    );
    expect(document.body).not.toHaveTextContent(/票/);
  });
});

describe("並べ替えたルームのボード上の扱い（ADR 0045）", () => {
  // 課題のフェーズで、投票を整理の前へ動かした並び。
  const moved = defaultFlowSteps([], 1);
  [moved[2], moved[3]] = [moved[3], moved[2]];
  const withMoved = (node: React.ReactNode) => (
    <SkippedStepsProvider skippedSteps={[]} flowSteps={moved}>
      {node}
    </SkippedStepsProvider>
  );

  it("予告は、並びの次の位置のステップの名前とやることを示す", () => {
    render(
      withMoved(
        <AdvanceNoticeBand
          cause="member"
          initiatorName="あおい"
          phase={{ kind: "step", phase: 1, step: 2 }}
          endsAt={Date.now() + 5000}
          serverOffsetMs={0}
          stop={{ kind: "hold", onStop: vi.fn() }}
        />,
      ),
    );
    const band = screen.getByRole("status");
    expect(band).toHaveTextContent("1-3");
    expect(band).toHaveTextContent("投票");
    expect(band).not.toHaveTextContent("似た付箋を寄せて");
  });

  it("現在地は、今の位置にある種類の名前と、並びの次の名前を示す", () => {
    render(
      withMoved(
        <BoardLocation
          phase={{
            kind: "step",
            phase: 1,
            step: 3,
            stepKind: "vote",
            stepId: "1-4",
          }}
        />,
      ),
    );
    expect(screen.getByTestId("board-location-step")).toHaveTextContent("投票");
    expect(screen.getByTestId("board-location-trigger")).toHaveTextContent(
      "次：整理",
    );
  });

  it("全体の流れは、並びの順に並べる", () => {
    render(withMoved(<BoardFlowSteps phase={buildPhaseStep(2)} />));
    const items = within(screen.getAllByRole("list")[0]).getAllByRole(
      "listitem",
    );
    expect(items[2]).toHaveTextContent("投票");
    expect(items[3]).toHaveTextContent("グループ化");
  });
});

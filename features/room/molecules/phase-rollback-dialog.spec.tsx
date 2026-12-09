import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { PhaseRollbackDialog } from "./phase-rollback-dialog";

describe("PhaseRollbackDialog", () => {
  it("戻り先確認だけでは送信せず、最終確認で一度実行する", () => {
    const onConfirm = vi.fn();
    render(
      <PhaseRollbackDialog
        phase={buildPhaseStep(1, 2)}
        target={buildPhaseStep(5, 1)}
        disabled={false}
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "直前のステップに戻る" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "次のステップへ進む直前の状態に、全員を戻します。それ以降に全員が操作したものを取り消します。",
    );
    expect(screen.getByRole("alertdialog")).not.toHaveTextContent(
      "取り消します取り消します",
    );
    fireEvent.click(screen.getByRole("button", { name: "決定へ戻る" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText(/この操作は取り消せません/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "決定へ戻る" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
  it("最終確認のキャンセルと無効時には実行しない", () => {
    const onConfirm = vi.fn();
    const { rerender } = render(
      <PhaseRollbackDialog
        phase={buildPhaseStep(1, 2)}
        target={buildPhaseStep(5, 1)}
        disabled={false}
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "直前のステップに戻る" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "決定へ戻る" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onConfirm).not.toHaveBeenCalled();
    rerender(
      <PhaseRollbackDialog
        phase={buildPhaseStep(1, 2)}
        target={buildPhaseStep(5, 1)}
        disabled={true}
        onConfirm={onConfirm}
      />,
    );
    expect(
      screen.getByRole("button", { name: "直前のステップに戻る" }),
    ).toBeDisabled();
  });

  it("並べ替えたルームでは、戻り先を位置でなく種類の名前で言う", () => {
    render(
      <PhaseRollbackDialog
        phase={{
          kind: "step",
          phase: 1,
          step: 3,
          stepKind: "share",
          stepId: "1-2",
        }}
        target={{
          kind: "step",
          phase: 1,
          step: 2,
          stepKind: "vote",
          stepId: "1-4",
        }}
        disabled={false}
        onConfirm={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "直前のステップに戻る" }),
    );
    expect(
      screen.getByRole("button", { name: "投票へ戻る" }),
    ).toBeInTheDocument();
  });
});

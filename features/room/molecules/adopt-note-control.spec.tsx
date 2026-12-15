import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdoptNoteControl } from "./adopt-note-control";

describe("AdoptNoteControl", () => {
  it("未決定のホストに画面下からの明示的な入口を示す", () => {
    const onStartSelection = vi.fn();
    render(
      <AdoptNoteControl
        phaseNumber={1}
        isSelecting={false}
        decisionContent={null}
        disabled={false}
        onStartSelection={onStartSelection}
        onCancelSelection={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "決定する付箋を選ぶ" }));
    expect(onStartSelection).toHaveBeenCalledTimes(1);
  });

  it("選択中はモードの名前だけを示し（押し方のヒントは出さない）、キャンセルで終了する", () => {
    const onCancelSelection = vi.fn();
    render(
      <AdoptNoteControl
        phaseNumber={2}
        isSelecting
        decisionContent={null}
        disabled={false}
        onStartSelection={vi.fn()}
        onCancelSelection={onCancelSelection}
      />,
    );

    // ボタンの文字（キャンセル）を除くと、出すのはモードの名前だけ。
    expect(screen.getByText("決定するモード")).toBeInTheDocument();
    expect(screen.getByRole("status")).not.toHaveTextContent("押してください");
    expect(screen.getByRole("status")).not.toHaveTextContent("Escape");
    fireEvent.click(screen.getByRole("button", { name: "選択をキャンセル" }));
    expect(onCancelSelection).toHaveBeenCalledTimes(1);
  });

  it("確定を取り消せ、切断中は無効にする", () => {
    const onClearDecision = vi.fn();
    const { rerender } = render(
      <AdoptNoteControl
        phaseNumber={3}
        isSelecting={false}
        onClearDecision={onClearDecision}
        decisionContent="採用するアイデア"
        disabled={false}
        onStartSelection={vi.fn()}
        onCancelSelection={vi.fn()}
      />,
    );

    expect(screen.getByText("採用するアイデア")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    expect(onClearDecision).toHaveBeenCalledOnce();
    rerender(
      <AdoptNoteControl
        phaseNumber={3}
        isSelecting={false}
        decisionContent="採用するアイデア"
        disabled
        onStartSelection={vi.fn()}
        onCancelSelection={vi.fn()}
        onClearDecision={onClearDecision}
      />,
    );
    expect(
      screen.getByRole("button", { name: "確定を取り消す" }),
    ).toBeDisabled();

    expect(screen.getByText("採用するアイデア")).toBeVisible();
  });
});

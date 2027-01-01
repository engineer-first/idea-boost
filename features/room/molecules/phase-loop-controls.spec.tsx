import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  PhaseLoopControls,
  type PhaseLoopControlsProps,
} from "./phase-loop-controls";

function setup(overrides: Partial<PhaseLoopControlsProps> = {}) {
  const props: PhaseLoopControlsProps = {
    phase: buildPhaseStep(5),
    mode: "decide",
    decisionContent: null,
    candidateCount: 2,
    hasExcludedNotes: false,
    disabled: false,
    runoffPicking: null,
    onModeChange: vi.fn(),
    onClearDecision: vi.fn(),
    ...overrides,
  };
  return { ...render(<PhaseLoopControls {...props} />), props };
}

describe("PhaseLoopControls", () => {
  it("決定のステップでは、通常・決定・除外の台を出し、今のモードを押した形で示す", () => {
    setup();
    const tray = screen.getByRole("group", { name: "モード" });
    expect(tray).toBeVisible();
    expect(screen.getByRole("button", { name: "決定" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "除外" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "通常" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("台のはんこを押すとそのモードへ、持っているはんこをもう一度押すと通常へ戻す", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "除外" }));
    expect(props.onModeChange).toHaveBeenLastCalledWith("exclude");
    fireEvent.click(screen.getByRole("button", { name: "決定" }));
    expect(props.onModeChange).toHaveBeenLastCalledWith("normal");
    fireEvent.click(screen.getByRole("button", { name: "通常" }));
    expect(props.onModeChange).toHaveBeenLastCalledWith("normal");
  });

  it("台には決選投票を置かない", () => {
    setup();
    expect(
      screen.queryByRole("button", { name: /決選投票|もう一度投票/ }),
    ).not.toBeInTheDocument();
  });

  it("候補が0件のときは決定のはんこを押せず、戻し方を案内する", () => {
    setup({ candidateCount: 0, hasExcludedNotes: true, mode: "normal" });
    expect(screen.getByRole("status")).toHaveTextContent("候補がありません");
    expect(screen.getByRole("button", { name: "決定" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "除外" })).toBeEnabled();
  });

  it("決選投票の付箋を選んでいる間は、台の代わりに案内・枚数・やめる・始めるを出す", () => {
    const onStart = vi.fn();
    const onCancel = vi.fn();
    setup({ runoffPicking: { count: 3, onStart, onCancel } });
    expect(
      screen.queryByRole("group", { name: "モード" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("決選投票に使う付箋を選んでください"),
    ).toBeVisible();
    expect(screen.getByText("3枚")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "始める" }));
    expect(onStart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("始めて予告が出ている間は、やめるも始めるも押せない（止めるのは予告の「まって！」）", () => {
    setup({
      disabled: true,
      runoffPicking: { count: 3, onStart: vi.fn(), onCancel: vi.fn() },
    });
    expect(screen.getByRole("button", { name: "やめる" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "始める" })).toBeDisabled();
  });

  it.each([0, 1])("選んだ付箋が%i枚では始められない", (count) => {
    const onStart = vi.fn();
    setup({ runoffPicking: { count, onStart, onCancel: vi.fn() } });
    expect(screen.getByRole("button", { name: "始める" })).toBeDisabled();
  });

  it("採用後は確定の取消だけを出し、台は出さない", () => {
    const { props } = setup({ decisionContent: "確定した課題" });
    fireEvent.click(screen.getByRole("button", { name: "確定を取り消す" }));
    expect(props.onClearDecision).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("group", { name: "モード" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("確定した課題")).toBeVisible();
  });

  it("通信が切れている間は台を押せない", () => {
    setup({ disabled: true });
    for (const name of ["通常", "決定", "除外"])
      expect(screen.getByRole("button", { name })).toBeDisabled();
  });
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { DemoLeadsNextContext } from "./demo-bar-context";
import { NextStepButton } from "./next-step-button";

function setup(overrides: Partial<Parameters<typeof NextStepButton>[0]> = {}) {
  const props = {
    disabled: false,
    onPress: vi.fn(),
    ...overrides,
  };
  render(<NextStepButton {...props} />);
  return props;
}

describe("NextStepButton", () => {
  it("押すと確認を挟まずに onPress を1回呼ぶ", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "次のステップへ" }));
    expect(props.onPress).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("disabled のときは押せず、onPress を呼ばない", () => {
    const props = setup({ disabled: true });
    const button = screen.getByRole("button", { name: "次のステップへ" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(props.onPress).not.toHaveBeenCalled();
  });

  it("通信が戻るのを待つ間は、ボタンに「再接続中…」と出す", () => {
    setup({ disabled: true, waiting: { kind: "connection" } });
    expect(screen.getByRole("button", { name: "再接続中…" })).toBeDisabled();
  });

  it.each(["label", "arrow"] as const)(
    "工程の条件（投票・採用）を待つ間も、%s は待ちの理由を出さず「次のステップへ」のまま押せない形にする",
    (appearance) => {
      setup({ disabled: true, appearance });
      const button = screen.getByRole("button", { name: "次のステップへ" });
      expect(button).toBeDisabled();
      expect(screen.queryByText(/すると次へ|そろうと次へ/)).toBeNull();
    },
  );

  it("目を向けてほしいときだけ、押せるボタンに強調の印を付ける", () => {
    setup({ emphasized: true });
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).toHaveAttribute("data-emphasized", "true");
  });

  it.each(["label", "arrow"] as const)(
    "デモの帯に次へのボタンが出ている間は、%s を無彩色にし、押せるままにする",
    (appearance) => {
      const onPress = vi.fn();
      const button = () =>
        screen.getByRole("button", { name: "次のステップへ" });
      const view = render(
        <DemoLeadsNextContext value>
          <NextStepButton
            disabled={false}
            appearance={appearance}
            onPress={onPress}
          />
        </DemoLeadsNextContext>,
      );
      expect(button()).toHaveAttribute("data-variant", "outline");
      fireEvent.click(button());
      expect(onPress).toHaveBeenCalledOnce();
      view.unmount();
      setup({ appearance });
      expect(button()).toHaveAttribute("data-variant", "default");
    },
  );

  it("押せない間は強調しない", () => {
    setup({ emphasized: true, disabled: true });
    expect(
      screen.getByRole("button", { name: "次のステップへ" }),
    ).not.toHaveAttribute("data-emphasized");
  });

  describe("押せない間にフォーカスを失ったとき", () => {
    // 押すと予告の間は押せなくなり、ブラウザはフォーカスを外す（jsdom は外さないので blur する）。
    function pressAndDisable() {
      const onPress = vi.fn();
      const { rerender } = render(
        <NextStepButton disabled={false} onPress={onPress} />,
      );
      const button = screen.getByRole("button", { name: "次のステップへ" });
      button.focus();
      rerender(<NextStepButton disabled onPress={onPress} />);
      act(() => button.blur());
      const enable = () =>
        rerender(<NextStepButton disabled={false} onPress={onPress} />);
      return { button, enable };
    }

    it("また押せるようになったら、フォーカスを戻す", () => {
      const { button, enable } = pressAndDisable();
      expect(button).not.toHaveFocus();
      enable();
      expect(button).toHaveFocus();
    });

    it("押せない間にほかの操作へフォーカスを移していたら、戻さない", () => {
      const { button, enable } = pressAndDisable();
      const outside = document.createElement("input");
      document.body.append(outside);
      onTestFinished(() => outside.remove());
      outside.focus();
      enable();
      expect(outside).toHaveFocus();
      expect(button).not.toHaveFocus();
    });

    it("押せるままフォーカスを外したときは、戻さない", () => {
      const onPress = vi.fn();
      const { rerender } = render(
        <NextStepButton disabled={false} onPress={onPress} />,
      );
      const button = screen.getByRole("button", { name: "次のステップへ" });
      button.focus();
      act(() => button.blur());
      rerender(<NextStepButton disabled onPress={onPress} />);
      rerender(<NextStepButton disabled={false} onPress={onPress} />);
      expect(button).not.toHaveFocus();
    });
  });
});

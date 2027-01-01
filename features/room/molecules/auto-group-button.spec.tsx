import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  AutoGroupButton,
  type AutoGroupButtonProps,
} from "./auto-group-button";

const base: AutoGroupButtonProps = {
  status: "ready",
  reason: null,
  pending: false,
  connected: true,
  open: false,
  previewing: false,
  proposal: null,
  proposalError: null,
  onPreview: vi.fn(),
  onClose: vi.fn(),
  onApply: vi.fn(),
};

const proposal = {
  groups: [
    {
      name: "通学の移動",
      notes: [
        { id: "a", content: "電車が混む" },
        { id: "b", content: "バスが来ない" },
        { id: "c", content: "自転車置き場が遠い" },
      ],
    },
    {
      name: "お金",
      notes: [
        { id: "d", content: "昼食が高い" },
        { id: "e", content: "教科書が高い" },
      ],
    },
  ],
};

const trigger = () => screen.getByRole("button", { name: "AI でグループ分け" });

describe("AutoGroupButton", () => {
  it("押すと案を頼み、付箋はまだ動かさない", () => {
    const onPreview = vi.fn();
    const onApply = vi.fn();
    render(
      <AutoGroupButton {...base} onPreview={onPreview} onApply={onApply} />,
    );
    fireEvent.click(trigger());
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("案をカードに出し、「これにする」で初めて当てはめを頼む", () => {
    const onApply = vi.fn();
    render(
      <AutoGroupButton {...base} open proposal={proposal} onApply={onApply} />,
    );
    const card = screen.getByRole("dialog", { name: "グループの案" });
    expect(within(card).getByText("通学の移動")).toBeInTheDocument();
    expect(within(card).getByText("3 枚")).toBeInTheDocument();
    expect(within(card).getByText("電車が混む")).toBeInTheDocument();
    expect(within(card).getByText("お金")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "これにする" }));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("閉じるでカードを閉じる", () => {
    const onClose = vi.fn();
    render(
      <AutoGroupButton {...base} open proposal={proposal} onClose={onClose} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("案を待つ間は、待っていることを出して「これにする」を押せない", () => {
    render(<AutoGroupButton {...base} open previewing />);
    const card = screen.getByRole("dialog", { name: "グループの案" });
    expect(within(card).getByRole("status")).toHaveTextContent(
      "AI が似た付箋を探しています",
    );
    expect(
      within(card).getByRole("button", { name: "これにする" }),
    ).toBeDisabled();
  });

  it("当てはめている間は「これにする」を二重に押せない", () => {
    render(<AutoGroupButton {...base} open proposal={proposal} pending />);
    const apply = screen.getByRole("button", { name: "これにする" });
    expect(apply).toBeDisabled();
    expect(apply).toHaveAttribute("aria-busy", "true");
  });

  it("案を出せないときは理由を出し、「これにする」を押せない", () => {
    render(<AutoGroupButton {...base} open proposalError="limit" />);
    const card = screen.getByRole("dialog", { name: "グループの案" });
    expect(within(card).getByRole("status")).toHaveTextContent(
      "このルームで AI を使える回数の上限に達しました",
    );
    expect(
      within(card).getByRole("button", { name: "これにする" }),
    ).toBeDisabled();
    expect(
      within(card).queryByRole("button", { name: "もう一度試す" }),
    ).not.toBeInTheDocument();
  });

  it("AI が失敗したときは、カードの中でもう一度試せる", () => {
    const onPreview = vi.fn();
    render(
      <AutoGroupButton
        {...base}
        open
        proposalError="failed"
        onPreview={onPreview}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "AI でグループに分けられませんでした",
    );
    fireEvent.click(screen.getByRole("button", { name: "もう一度試す" }));
    expect(onPreview).toHaveBeenCalledTimes(1);
  });

  it("まとまる付箋が無い案では、手で動かすよう伝えて「これにする」を押せない", () => {
    render(<AutoGroupButton {...base} open proposal={{ groups: [] }} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "まとまる付箋が見つかりませんでした",
    );
    expect(screen.getByRole("button", { name: "これにする" })).toBeDisabled();
  });

  it("AI を使えないときは押せず、理由を説明する", () => {
    render(
      <AutoGroupButton {...base} status="unavailable" reason="disabled" />,
    );
    expect(trigger()).toBeDisabled();
    expect(trigger()).toHaveAccessibleDescription(
      /この環境では AI を使いません/,
    );
  });

  it("前回失敗していたら、押せばもう一度試すことを伝える", () => {
    render(<AutoGroupButton {...base} status="failed" />);
    expect(trigger()).toHaveAccessibleDescription(/もう一度試します/);
  });

  // 常設せず、ボタンが現れるたびに数秒だけ吹き出しで出す。あとは指したときだけ出す。
  it("AI の学習に使われないことは、ボタンが現れたときに数秒だけ吹き出しで出し、常には置かない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    render(<AutoGroupButton {...base} />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "AI の学習に使われません",
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(
      screen.queryByText("AI の学習に使われません"),
    ).not.toBeInTheDocument();
  });

  it("自動で出た吹き出しは Escape で消え、その Escape を盤面から奪わない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    render(<AutoGroupButton {...base} />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    // fireEvent は、誰かが既定の動きを止める（自分の物として受ける）と false を返す。
    expect(fireEvent.keyDown(document.body, { key: "Escape" })).toBe(true);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("ボタンが現れるたびに、吹き出しを出す", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const first = render(<AutoGroupButton {...base} />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    first.unmount();

    // 次にボタンが出てきたときも出す。
    render(<AutoGroupButton {...base} />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "AI の学習に使われません",
    );
  });

  it("同じステップにいる間は、計算中から完了に変わっても吹き出しを出し直さない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { rerender } = render(
      <AutoGroupButton {...base} status="computing" />,
    );
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    rerender(<AutoGroupButton {...base} status="ready" />);
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("案内に覆われて見えない間は吹き出しを待たせ、見えて動きが終わってから数秒だけ出す", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { rerender } = render(
      <AutoGroupButton {...base} introReady={false} introDelayMs={1000} />,
    );
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    rerender(<AutoGroupButton {...base} introReady introDelayMs={1000} />);
    act(() => vi.advanceTimersByTime(900));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "AI の学習に使われません",
    );
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  // 後から出た吹き出しは窓の上に重なり、1 回目の Escape を窓の代わりに受けてしまう。
  describe.each([
    [
      "ダイアログ",
      (onOpenChange: (open: boolean) => void) => (
        <Dialog open onOpenChange={onOpenChange}>
          <DialogContent>
            <DialogTitle>窓</DialogTitle>
            <DialogDescription>説明</DialogDescription>
          </DialogContent>
        </Dialog>
      ),
    ],
    [
      "確認のダイアログ",
      (onOpenChange: (open: boolean) => void) => (
        <AlertDialog open onOpenChange={onOpenChange}>
          <AlertDialogContent>
            <AlertDialogTitle>窓</AlertDialogTitle>
            <AlertDialogDescription>説明</AlertDialogDescription>
          </AlertDialogContent>
        </AlertDialog>
      ),
    ],
    [
      "ポップオーバー",
      (onOpenChange: (open: boolean) => void) => (
        <Popover open onOpenChange={onOpenChange}>
          <PopoverAnchor />
          <PopoverContent>窓</PopoverContent>
        </Popover>
      ),
    ],
  ])("%sが開いている間", (_name, renderWindow) => {
    it("吹き出しを出さず Escape 1 回で窓が閉じ、閉じた後に 1 回だけ出す", () => {
      vi.useFakeTimers();
      onTestFinished(() => {
        vi.useRealTimers();
      });
      const onOpenChange = vi.fn();
      const view = (open: boolean) => (
        <>
          <AutoGroupButton {...base} introDelayMs={1000} />
          {open ? renderWindow(onOpenChange) : null}
        </>
      );
      const { rerender } = render(view(false));
      act(() => vi.advanceTimersByTime(500));
      rerender(view(true));
      act(() => vi.advanceTimersByTime(10_000));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });
      expect(onOpenChange).toHaveBeenCalledWith(false);

      rerender(view(false));
      act(() => vi.advanceTimersByTime(0));
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "AI の学習に使われません",
      );
      act(() => vi.advanceTimersByTime(5000));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

      // もう一度開いて閉じても、出し直さない。
      rerender(view(true));
      act(() => vi.advanceTimersByTime(100));
      rerender(view(false));
      act(() => vi.advanceTimersByTime(5000));
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  it("吹き出しが出ている間に窓を開くと吹き出しを消し、閉じても出し直さない", () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const view = (open: boolean) => (
      <>
        <AutoGroupButton {...base} />
        <Dialog open={open}>
          <DialogContent>
            <DialogTitle>窓</DialogTitle>
            <DialogDescription>説明</DialogDescription>
          </DialogContent>
        </Dialog>
      </>
    );
    const { rerender } = render(view(false));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    rerender(view(true));
    act(() => vi.advanceTimersByTime(0));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    rerender(view(false));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("読み上げでは、ボタンの説明に AI の学習に使われないことを含める", () => {
    render(<AutoGroupButton {...base} />);
    expect(trigger()).toHaveAccessibleDescription(/AI の学習に使われません/);
  });

  it("AI を使わない環境では、AI の学習に使われないことを添えない", () => {
    render(
      <AutoGroupButton {...base} status="unavailable" reason="disabled" />,
    );
    expect(
      screen.queryByText(/AI の学習に使われません/),
    ).not.toBeInTheDocument();
    expect(trigger()).not.toHaveAccessibleDescription(
      /AI の学習に使われません/,
    );
  });
});

describe("AutoGroupButton の分け方", () => {
  it("カードで分け方を選べる。既定は「似た内容」で、選ぶと onStyleChange に渡す", () => {
    const onStyleChange = vi.fn();
    render(
      <AutoGroupButton
        {...base}
        open
        proposal={proposal}
        style="similar"
        onStyleChange={onStyleChange}
      />,
    );
    const styles = screen.getByRole("radiogroup", { name: "分け方" });
    expect(
      within(styles).getByRole("radio", { name: "似た内容" }),
    ).toBeChecked();
    fireEvent.click(within(styles).getByRole("radio", { name: "大まかに" }));
    expect(onStyleChange).toHaveBeenCalledWith("broad");
    fireEvent.click(within(styles).getByRole("radio", { name: "細かく" }));
    expect(onStyleChange).toHaveBeenCalledWith("fine");
  });

  it("分け方を受け取らないときは選択を出さない", () => {
    render(<AutoGroupButton {...base} open proposal={proposal} />);
    expect(screen.queryByRole("radiogroup", { name: "分け方" })).toBeNull();
  });

  it("道具欄に置く形では、アイコンのボタンを渡されたクラスで出す", () => {
    const onPreview = vi.fn();
    render(
      // 道具欄（CanvasZoomControls）と同じく TooltipProvider の中に置く。
      <TooltipProvider>
        <AutoGroupButton
          {...base}
          variant="tool"
          triggerClassName="tool-size"
          onPreview={onPreview}
        />
      </TooltipProvider>,
    );
    const button = trigger();
    expect(button).toHaveClass("tool-size");
    expect(button).not.toHaveTextContent("AI でグループ分け");
    fireEvent.click(button);
    expect(onPreview).toHaveBeenCalledTimes(1);
  });
});

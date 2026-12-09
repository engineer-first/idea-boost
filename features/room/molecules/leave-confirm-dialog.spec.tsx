// LeaveConfirmDialog の単体テスト。
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { LeaveConfirmDialog } from "./leave-confirm-dialog";

describe("LeaveConfirmDialog（leave）", () => {
  it("open=true のとき「退出しますか？」が表示される", () => {
    render(
      <LeaveConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        isLeaving={false}
      />,
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("退出しますか？")).toBeInTheDocument();
  });

  it("退出できなかった理由は、押したダイアログの中に出し、閉じたら消す", async () => {
    const onDismiss = vi.fn();
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(
      <LeaveConfirmDialog
        open
        onOpenChange={onOpenChange}
        onConfirm={vi.fn()}
        isLeaving={false}
        failure={{ message: "ルームからの退出に失敗しました。", onDismiss }}
      />,
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "ルームからの退出に失敗しました。",
    );
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onDismiss).toHaveBeenCalled();
  });

  it("「退出する」ボタンで onConfirm が呼ばれる", async () => {
    const onConfirm = vi.fn();
    const user = userEvent.setup();
    render(
      <LeaveConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
        isLeaving={false}
      />,
    );
    await user.click(screen.getByTestId("leave-confirm-action"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("後ろに残ったルームメニューが Esc を先に受け取っても、Esc 1回で確認を閉じる", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    const dialog = (
      <LeaveConfirmDialog
        open
        onOpenChange={onOpenChange}
        onConfirm={vi.fn()}
        isLeaving={false}
      />
    );
    const { rerender } = render(dialog);
    // 閉じる途中のルームメニューのように、確認より上の層に残った Popover を置く。
    rerender(
      <>
        {dialog}
        <Popover open onOpenChange={() => {}}>
          <PopoverAnchor />
          <PopoverContent aria-label="ルームメニュー">メニュー</PopoverContent>
        </Popover>
      </>,
    );
    screen.getByRole("button", { name: "キャンセル" }).focus();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("退出中は Esc で確認を閉じない", async () => {
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(
      <LeaveConfirmDialog
        open
        onOpenChange={onOpenChange}
        onConfirm={vi.fn()}
        isLeaving
      />,
    );
    // ボタンは disabled でフォーカスできないので、確認そのものにフォーカスする。
    screen.getByRole("alertdialog").focus();
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("isLeaving=true のとき全ボタンが disabled になる", () => {
    render(
      <LeaveConfirmDialog
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
        isLeaving
      />,
    );
    expect(screen.getByRole("button", { name: "キャンセル" })).toBeDisabled();
    expect(screen.getByTestId("leave-confirm-action")).toBeDisabled();
    expect(screen.getByTestId("leave-confirm-action")).toHaveTextContent(
      "退出中…",
    );
  });
});

it("成果の選択を求めず退出を一度確認する", async () => {
  const onConfirm = vi.fn();
  render(
    <LeaveConfirmDialog
      open
      onOpenChange={vi.fn()}
      onConfirm={onConfirm}
      isLeaving={false}
    />,
  );
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  await userEvent.click(screen.getByRole("button", { name: "退出する" }));
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith();
});

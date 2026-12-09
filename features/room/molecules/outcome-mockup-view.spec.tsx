// 入れた画面の「良かったところ」。書いている間は書いた文を守り、書いていない間だけ届いた値を取り込む。
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vitest";
import { type MockupCardItem, OutcomeMockupView } from "./outcome-mockup-view";

function card(liked: string): MockupCardItem {
  return {
    id: "detail",
    title: "募集の詳細",
    summary: "",
    imageUrl: null,
    liked,
  };
}

function props(
  liked: string,
  onLiked = vi.fn(),
): ComponentProps<typeof OutcomeMockupView> {
  return {
    screens: [card(liked)],
    loading: false,
    loadError: null,
    onRetry: vi.fn(),
    importing: false,
    importError: null,
    imported: null,
    stitchPrompt: null,
    stitchStatus: null,
    onStitch: vi.fn(),
    onFiles: vi.fn(),
    onCode: vi.fn(),
    onLiked,
  };
}

const field = () =>
  screen.getByRole("textbox", { name: "募集の詳細の良かったところ" });

it("書いていない間は、ほかの人が書き換えた値を取り込む", () => {
  const view = render(<OutcomeMockupView {...props("")} />);
  view.rerender(<OutcomeMockupView {...props("参加までが短い")} />);
  expect(field()).toHaveValue("参加までが短い");
});

it("書いている間に届いた値では、書いた文を戻さず、離れたときに送る", () => {
  const onLiked = vi.fn();
  const view = render(<OutcomeMockupView {...props("", onLiked)} />);
  fireEvent.focus(field());
  fireEvent.change(field(), { target: { value: "迷わず押せる" } });
  view.rerender(<OutcomeMockupView {...props("別の人の文", onLiked)} />);
  expect(field()).toHaveValue("迷わず押せる");
  fireEvent.blur(field());
  expect(onLiked).toHaveBeenCalledWith("detail", "迷わず押せる");
});

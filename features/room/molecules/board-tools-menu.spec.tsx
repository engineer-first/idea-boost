import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BoardToolsMenu } from "./board-tools-menu";

function openMenu(onExport: (format: "pdf" | "png") => Promise<void>) {
  render(
    <BoardToolsMenu
      features={{ pen: true }}
      disabled={false}
      onChange={vi.fn()}
      onExport={onExport}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "ほかの道具" }));
}

describe("BoardToolsMenu の保存", () => {
  it("PDF で保存を押すと pdf で書き出し、終わるまでもう一度押しても書き出さず、終わったら保存しましたと出す", async () => {
    let finish: () => void = () => undefined;
    const onExport = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    openMenu(onExport);
    const pdf = screen.getByRole("button", { name: "PDF で保存" });
    pdf.focus();
    fireEvent.click(pdf);
    expect(onExport).toHaveBeenCalledWith("pdf");
    expect(pdf).toHaveFocus();
    expect(pdf).not.toBeDisabled();
    // 押したボタンからフォーカスを落とさないよう、disabled ではなく aria-disabled にする。
    const png = screen.getByRole("button", { name: "画像で保存" });
    expect(png).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(png);
    fireEvent.click(screen.getByRole("button", { name: "PDF で保存" }));
    expect(onExport).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(screen.getByRole("status")).toHaveTextContent("保存しました");
    expect(png).not.toHaveAttribute("aria-disabled");
  });

  it("画像で保存に失敗したら、保存できませんでしたと出す", async () => {
    const onExport = vi.fn(async () => {
      throw new Error("failed");
    });
    openMenu(onExport);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "画像で保存" }));
    });
    expect(onExport).toHaveBeenCalledWith("png");
    expect(screen.getByRole("status")).toHaveTextContent(
      "保存できませんでした",
    );
  });
});

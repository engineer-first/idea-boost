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
  it("PDF で保存を押すと pdf で書き出し、終わるまで保存のボタンを押せず、終わったら保存しましたと出す", async () => {
    let finish: () => void = () => undefined;
    const onExport = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    openMenu(onExport);
    fireEvent.click(screen.getByRole("button", { name: "PDF で保存" }));
    expect(onExport).toHaveBeenCalledWith("pdf");
    expect(screen.getByRole("button", { name: "PDF で保存" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "画像で保存" })).toBeDisabled();
    await act(async () => finish());
    expect(screen.getByRole("status")).toHaveTextContent("保存しました");
    expect(screen.getByRole("button", { name: "画像で保存" })).toBeEnabled();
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

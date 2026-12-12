import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BoardImageTool } from "./board-image-tool";

function setup(props: Partial<Parameters<typeof BoardImageTool>[0]> = {}) {
  const handlers = { onFiles: vi.fn(), onDismissNotice: vi.fn() };
  render(
    <TooltipProvider>
      <BoardImageTool
        buttonClassName=""
        side="right"
        pending={0}
        notice={null}
        {...handlers}
        {...props}
      />
    </TooltipProvider>,
  );
  return handlers;
}

describe("画像の道具", () => {
  it("押すとファイルを選べ、選んだファイルを渡す", () => {
    const handlers = setup();
    const input =
      document.querySelector<HTMLInputElement>("input[type='file']");
    expect(input).not.toBeNull();
    expect(input?.accept).toContain(".zip");
    for (const ext of [".gif", ".svg", ".avif", ".heic", ".heif"])
      expect(input?.accept).toContain(ext);
    const click = vi.spyOn(input as HTMLInputElement, "click");
    fireEvent.click(screen.getByRole("button", { name: "画像ドロップ" }));
    expect(click).toHaveBeenCalled();
    const file = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.change(input as HTMLInputElement, { target: { files: [file] } });
    expect(handlers.onFiles).toHaveBeenCalledWith([file]);
  });

  it("置けなかった理由をその場に出し、閉じられる", () => {
    const handlers = setup({ notice: "limit" });
    expect(screen.getByRole("alert")).toHaveTextContent("40 枚まで");
    fireEvent.click(screen.getByRole("button", { name: "知らせを閉じる" }));
    expect(handlers.onDismissNotice).toHaveBeenCalled();
  });

  it("置けない形式の知らせに、置ける画像の形式を並べる", () => {
    setup({ notice: "format" });
    for (const name of ["PNG", "JPEG", "WebP", "GIF", "SVG", "AVIF"])
      expect(screen.getByRole("alert")).toHaveTextContent(name);
  });

  it("送っている間は、置いている途中だと読み上げる", () => {
    setup({ pending: 2 });
    expect(screen.getByRole("status")).toHaveTextContent("画面を置いています");
  });
});

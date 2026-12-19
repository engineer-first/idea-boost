import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StitchPasteGuide } from "./stitch-paste-guide";

describe("Stitch の画面を貼る場所の案内", () => {
  it("貼った画面を置いている間は、貼る案内の代わりに途中だと見せる", () => {
    const { rerender } = render(<StitchPasteGuide onDismiss={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("ここで ⌘V");

    rerender(<StitchPasteGuide placing onDismiss={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("画面を置いています…");
    expect(screen.getByRole("status")).not.toHaveTextContent("⌘V");

    // 置けなかったら、もう一度貼れるよう案内に戻す。
    rerender(<StitchPasteGuide onDismiss={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("ここで ⌘V");
  });
});

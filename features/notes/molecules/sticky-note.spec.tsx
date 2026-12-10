import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NOTE_COLOR_PALETTE } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { StickyNote } from "./sticky-note";

describe("StickyNote", () => {
  it("AI が書いた付箋は、作者色の代わりに AI の席の地と点線の枠・右上のひし形で示し、名前や文言は足さない", () => {
    render(
      <StickyNote noteId="ai" testId="sticky-note" color="yellow" aiAuthored>
        本文
      </StickyNote>,
    );
    const note = screen.getByTestId("sticky-note");
    expect(note.dataset.aiAuthored).toBe("true");
    const paper = note.querySelector<HTMLElement>(
      '[data-slot="sticky-note-paper"]',
    );
    expect(paper?.style.borderStyle).toBe("dashed");
    expect(paper?.style.backgroundColor).toBe("var(--ib-color-ai-seat-soft)");
    const mark = note.querySelector('[data-slot="sticky-note-ai-mark"]');
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(note.textContent).not.toMatch(/AI/);
  });
  it("ふきだし型は下のしっぽを付けず、作者色の濃い枠で形を示す（紙の影は付けない）", () => {
    render(
      <StickyNote noteId="bubble" testId="sticky-note" shape="bubble">
        本文
      </StickyNote>,
    );
    const note = screen.getByTestId("sticky-note");
    expect(note.querySelector('[data-slot="sticky-note-tail"]')).toBeNull();
    const paper = note.querySelector<HTMLElement>(
      '[data-slot="sticky-note-paper"]',
    );
    expect(paper?.style.borderStyle).toBe("solid");
    expect(paper?.style.borderColor).not.toBe("");
  });
  it("通常は枠線なしの紙面、候補外は影なしの灰色破線に切り替わる", () => {
    const { rerender } = render(
      <StickyNote noteId="normal" testId="sticky-note">
        本文
      </StickyNote>,
    );
    const paper = screen
      .getByTestId("sticky-note")
      .querySelector<HTMLElement>('[data-slot="sticky-note-paper"]');
    expect(paper?.style.border).toBe("");
    expect(paper?.style.boxShadow).not.toBe("");
    rerender(
      <StickyNote noteId="normal" testId="sticky-note" data-excluded>
        本文
      </StickyNote>,
    );
    expect(paper?.style.borderStyle).toBe("dashed");
    expect(paper?.style.boxShadow).toBe("none");
  });
  it.each(["decided", "focused"])(
    "%s と選択の枠を同時に描き、操作の箱は拡大しない",
    (state) => {
      render(
        <StickyNote
          noteId="state"
          testId="sticky-note"
          isSelected
          isDecided={state === "decided"}
          isAdoptionFocused={state === "focused"}
        >
          本文
        </StickyNote>,
      );
      const note = screen.getByTestId("sticky-note");
      const paper = note.querySelector<HTMLElement>(
        '[data-slot="sticky-note-paper"]',
      );
      expect(paper?.style.boxShadow).toMatch(
        /^0 0 0 1px var\(--ib-color-surface\), 0 0 0 3px var\(--ib-color-state-select\), /,
      );
      expect(note.style.transform).toBe("");
      expect(note).not.toHaveClass("overflow-hidden");
    },
  );
  it("決定のはんこと読み上げを表示し、解除後もフェード用の要素を残す", () => {
    const { rerender } = render(
      <StickyNote noteId="state" isDecided>
        本文
      </StickyNote>,
    );
    expect(
      screen.getByRole("status", { name: "取り組む課題に決定済み" }),
    ).toHaveTextContent("決定");
    rerender(<StickyNote noteId="state">本文</StickyNote>);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("決定")).toHaveAttribute("aria-hidden", "true");
  });
  it("取り消せる決定のはんこはボタンになり、押すと取り消しを呼ぶ", () => {
    const onStampClick = vi.fn();
    const { rerender } = render(
      <StickyNote noteId="state" isDecided onStampClick={onStampClick}>
        本文
      </StickyNote>,
    );
    const stamp = screen.getByRole("button", {
      name: "決定のはんこ（確定を取り消す）",
    });
    expect(stamp).toHaveTextContent("決定");
    expect(stamp).toHaveAttribute("title", "確定を取り消す");
    fireEvent.click(stamp);
    expect(onStampClick).toHaveBeenCalledTimes(1);

    // 参照表示（採用済み）や未決定では押せない。
    rerender(
      <StickyNote
        noteId="state"
        isDecided
        decisionPresentation="reference"
        onStampClick={onStampClick}
      >
        本文
      </StickyNote>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(
      <StickyNote noteId="state" onStampClick={onStampClick}>
        本文
      </StickyNote>,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
  it("取り消せる決定のはんこは未決定から決定への切替でも同じDOM要素を保ち、押下アニメーションを発火できる", () => {
    const onStampClick = vi.fn();
    const { rerender, container } = render(
      <StickyNote noteId="state" onStampClick={onStampClick}>
        本文
      </StickyNote>,
    );
    const stampBefore = container.querySelector(".sticky-note-stamp");
    expect(stampBefore).not.toBeNull();
    expect(stampBefore).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(
      <StickyNote noteId="state" isDecided onStampClick={onStampClick}>
        本文
      </StickyNote>,
    );
    const stampAfter = screen.getByRole("button", {
      name: "決定のはんこ（確定を取り消す）",
    });
    expect(stampAfter).toBe(stampBefore);
  });
  it.each(NOTE_COLOR_PALETTE)(
    "%s の注目でも作者色を保ち、背景を重ねない",
    (color) => {
      render(
        <StickyNote
          noteId="color"
          color={color}
          isAdoptionFocused
          testId="sticky-note"
        >
          本文
        </StickyNote>,
      );
      const paper = screen
        .getByTestId("sticky-note")
        .querySelector('[data-slot="sticky-note-paper"]');
      expect(paper).toHaveStyle({
        backgroundColor: NOTE_COLOR_STYLES[color].backgroundColor,
      });
      expect(paper).toHaveStyle({ backgroundImage: "" });
      expect(screen.getByTestId("sticky-note")).toHaveStyle({
        color: NOTE_COLOR_STYLES[color].foregroundColor,
      });
    },
  );
});

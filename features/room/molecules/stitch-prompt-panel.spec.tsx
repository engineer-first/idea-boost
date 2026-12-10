import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildContinuationCards } from "@/contracts/canvas-continuation.fixture";
import type { StitchPromptExamples } from "@/contracts/stitch-prompt";
import {
  buildStitchPrompt,
  openStitchPromptBlanks,
  stitchPromptBlankToken,
} from "../logic/stitch-prompt";
import { StitchPromptPanel } from "./stitch-prompt-panel";

const template = buildStitchPrompt(buildContinuationCards(), "ja");

function setup(examples: StitchPromptExamples | null = { status: "idle" }) {
  const handlers = {
    onTextChange: vi.fn(),
    onRequestExamples: vi.fn(),
    onFillBlank: vi.fn(),
    onCopyAndOpen: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <StitchPromptPanel
      text={template}
      openBlanks={openStitchPromptBlanks(template, "ja")}
      examples={examples}
      requesting={false}
      copyFailed={false}
      openBlocked={false}
      {...handlers}
    />,
  );
  return handlers;
}

describe("依頼文の欄", () => {
  it("雛形をそのまま書き換えられ、自分だけの下書きだと分かる", () => {
    const handlers = setup();
    expect(screen.getByText("自分だけの下書き")).toBeInTheDocument();
    const editor = screen.getByRole("textbox", { name: "Stitch への依頼文" });
    expect(editor).toHaveValue(template);
    fireEvent.change(editor, { target: { value: "書き換えた" } });
    expect(handlers.onTextChange).toHaveBeenCalledWith("書き換えた");
  });

  it("埋める所を押すと、欄の中のその所を選ぶ", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "見た目" }));
    const editor = screen.getByRole("textbox", {
      name: "Stitch への依頼文",
    }) as HTMLTextAreaElement;
    expect(editor).toHaveFocus();
    expect(editor.value.slice(editor.selectionStart, editor.selectionEnd)).toBe(
      stitchPromptBlankToken("look", "ja"),
    );
  });

  it("例は押したときだけ頼む", () => {
    const idle = setup();
    fireEvent.click(
      screen.getByRole("button", { name: "AI に例を出してもらう" }),
    );
    expect(idle.onRequestExamples).toHaveBeenCalledOnce();
  });

  it("届いた例を押すと、その所に入れる", () => {
    const handlers = setup({
      status: "ready",
      users: "部員",
      scene: "前日",
      look: "明るい",
    });
    expect(screen.getByText("例：前日")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "AI に例を出してもらう" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "いちばん大事な場面に例を入れる" }),
    );
    expect(handlers.onFillBlank).toHaveBeenCalledWith("scene");
  });

  it("AI を使える環境では、コピーして Stitch を開く", () => {
    const handlers = setup();
    fireEvent.click(
      screen.getByRole("button", { name: "コピーして Stitch を開く" }),
    );
    expect(handlers.onCopyAndOpen).toHaveBeenCalledOnce();
  });

  it("AI を使えない環境では例の操作も Stitch への道も出さず、コピーだけにする", () => {
    const handlers = setup(null);
    expect(
      screen.queryByRole("button", { name: "AI に例を出してもらう" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "コピーして Stitch を開く" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "依頼文をコピー" }));
    expect(handlers.onCopyAndOpen).toHaveBeenCalledOnce();
  });

  it("欄から離れたら、待たずに下書きを送る", () => {
    const onSaveNow = vi.fn();
    render(
      <StitchPromptPanel
        text={template}
        openBlanks={[]}
        examples={null}
        requesting={false}
        copyFailed={false}
        openBlocked={false}
        onTextChange={vi.fn()}
        onSaveNow={onSaveNow}
        onRequestExamples={vi.fn()}
        onFillBlank={vi.fn()}
        onCopyAndOpen={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.blur(screen.getByRole("textbox", { name: "Stitch への依頼文" }));
    expect(onSaveNow).toHaveBeenCalledOnce();
  });

  it("自分の AI の答えを待つ間は、欄の文を書き換えられない", () => {
    render(
      <StitchPromptPanel
        text={template}
        openBlanks={[]}
        examples={null}
        requesting={false}
        copyFailed={false}
        openBlocked={false}
        editorLocked
        onTextChange={vi.fn()}
        onRequestExamples={vi.fn()}
        onFillBlank={vi.fn()}
        onCopyAndOpen={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("textbox", { name: "Stitch への依頼文" }),
    ).toHaveAttribute("readonly");
  });
});

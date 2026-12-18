import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NoteCommentBadge } from "./note-comment-badge";

it("件数を出し、押すとその付箋のコメントを開く", () => {
  const onOpen = vi.fn();
  render(
    <TooltipProvider>
      <NoteCommentBadge count={3} open={false} onOpen={onOpen} />
    </TooltipProvider>,
  );
  const badge = screen.getByRole("button", { name: "コメント 3 件" });
  expect(badge).toHaveTextContent("3");
  expect(badge).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(badge);
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it("印を押しても、下の付箋や盤面の操作に渡さない", () => {
  const onBoard = vi.fn();
  render(
    <TooltipProvider>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: 盤面の押下を受ける親の代わり */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: 同上 */}
      <div onPointerDown={onBoard} onClick={onBoard}>
        <NoteCommentBadge count={1} open onOpen={vi.fn()} />
      </div>
    </TooltipProvider>,
  );
  const badge = screen.getByRole("button", { name: "コメント 1 件" });
  expect(badge).toHaveAttribute("aria-expanded", "true");
  fireEvent.pointerDown(badge);
  fireEvent.click(badge);
  expect(onBoard).not.toHaveBeenCalled();
});

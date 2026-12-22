import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useRevealDecidedNote } from "./use-reveal-decided-note";

const note = { id: "n1", x: 100, y: 200, content: "案", fontSize: 16 };

function setup(initial: {
  decidedNoteId?: string | null;
  phaseKey?: string;
  enabled?: boolean;
}) {
  const onRevealBounds = vi.fn();
  const view = renderHook(
    (props: {
      decidedNoteId?: string | null;
      phaseKey?: string;
      enabled?: boolean;
    }) =>
      useRevealDecidedNote({
        enabled: true,
        phaseKey: "1-5",
        decidedNoteId: null,
        notes: [note],
        onRevealBounds,
        ...props,
      }),
    { initialProps: initial },
  );
  return { onRevealBounds, ...view };
}

it("決定が届いたら、はんこと枠のはみ出しまで含めた範囲を見せる", () => {
  const { onRevealBounds, rerender } = setup({});
  rerender({ decidedNoteId: "n1" });
  expect(onRevealBounds).toHaveBeenCalledTimes(1);
  const [bounds] = onRevealBounds.mock.calls[0] as [
    { x: number; y: number; width: number; height: number },
  ];
  // はんこは付箋の上端から 32px より外へはみ出す。
  expect(bounds.y).toBeLessThan(note.y - 32);
  expect(bounds.x).toBeLessThan(note.x);
  // 描き直しだけでは寄せ直さない。
  rerender({ decidedNoteId: "n1" });
  expect(onRevealBounds).toHaveBeenCalledTimes(1);
});

it("入った時点で決まっていた・ステップが変わった・使わない幅では寄せない", () => {
  const entered = setup({ decidedNoteId: "n1" });
  expect(entered.onRevealBounds).not.toHaveBeenCalled();
  const moved = setup({});
  moved.rerender({ decidedNoteId: "n1", phaseKey: "2-4" });
  expect(moved.onRevealBounds).not.toHaveBeenCalled();
  const wide = setup({ enabled: false });
  wide.rerender({ enabled: false, decidedNoteId: "n1" });
  expect(wide.onRevealBounds).not.toHaveBeenCalled();
});

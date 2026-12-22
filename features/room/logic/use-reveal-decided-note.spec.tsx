import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  decidedGroupFrame,
  useRevealDecidedNote,
} from "./use-reveal-decided-note";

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

it("グループの付箋が決まったら、グループの名前も一緒に見せる", () => {
  const onRevealBounds = vi.fn();
  const group = { x: 84, y: 184, width: 400, height: 200, name: "朝の準備" };
  const { rerender } = renderHook(
    (props: { decidedNoteId: string | null }) =>
      useRevealDecidedNote({
        enabled: true,
        phaseKey: "1-5",
        notes: [note],
        group,
        onRevealBounds,
        ...props,
      }),
    { initialProps: { decidedNoteId: null as string | null } },
  );
  rerender({ decidedNoteId: "n1" });
  // 名前の欄は枠の上の外側にある。
  const [, , name] = onRevealBounds.mock.calls[0];
  expect(name.x).toBeGreaterThanOrEqual(group.x);
  expect(name.y).toBeLessThan(group.y);
  expect(name.y + name.height).toBe(group.y);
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

describe("決めた付箋のグループの枠", () => {
  const groups = [
    { id: "g1", name: "朝", noteIds: ["n1", "n2"] },
    { id: "g2", name: "夜", noteIds: ["n3"] },
  ];
  const frame = (id: string, groupId: string, x: number, width = 232) => ({
    id,
    persistentGroupId: groupId,
    name: "朝",
    x,
    y: 184,
    width,
    height: 180,
  });

  it("離れて置いた同じグループの枠のうち、付箋を囲む枠を選ぶ", () => {
    const frames = [frame("g1:far", "g1", 900), frame("g1", "g1", 84)];
    expect(decidedGroupFrame("n1", [note], groups, frames)?.id).toBe("g1");
  });

  it("別のグループの枠が重なっていても選ばない。囲む枠が 2 つなら小さいほうを選ぶ", () => {
    const frames = [
      frame("g2", "g2", 84),
      frame("g1:wide", "g1", 0, 900),
      frame("g1", "g1", 84),
    ];
    expect(decidedGroupFrame("n1", [note], groups, frames)?.id).toBe("g1");
  });

  it("グループに入っていない付箋・名前の無い枠では、何も選ばない", () => {
    expect(
      decidedGroupFrame("n1", [note], [], [frame("g1", "g1", 84)]),
    ).toBeUndefined();
    expect(
      decidedGroupFrame("n1", [note], groups, [
        { ...frame("g1", "g1", 84), name: "" },
      ]),
    ).toBeUndefined();
  });
});

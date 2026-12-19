import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useDecidedCard } from "./use-decided-card";

const note = (
  id: string,
  content: string,
  visibility: "shared" | "private" = "shared",
) => ({ id, content, color: "yellow" as const, visibility });

const NOTES = [
  note("a", "置きランチ"),
  note("b", "予約の列"),
  note("c", "まだ出していない案", "private"),
];

function setup(overrides: Partial<Parameters<typeof useDecidedCard>[0]> = {}) {
  return renderHook((props) => useDecidedCard(props), {
    initialProps: {
      completedHere: true,
      decidedNoteId: "a" as string | null,
      notes: NOTES,
      ...overrides,
    },
  });
}

describe("useDecidedCard", () => {
  it("決まったアイデアと、共有した付箋だけを渡す", () => {
    const { result } = setup();
    expect(result.current.card?.idea).toBe("置きランチ");
    expect(
      result.current.card?.notes.map(({ id, decided }) => [id, decided]),
    ).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });

  it("完了の後に入った人には出さない", () => {
    expect(setup({ completedHere: false }).result.current.card).toBeNull();
  });

  it("見終わったら、付箋が更新されても出し直さない", () => {
    const { result, rerender } = setup();
    act(() => result.current.finish());
    rerender({ completedHere: true, decidedNoteId: "a", notes: [...NOTES] });
    expect(result.current.card).toBeNull();
  });

  it("決めた付箋が無いまま完了したら、後から届いても出さない", () => {
    const { result, rerender } = setup({ notes: [] });
    expect(result.current.card).toBeNull();
    rerender({ completedHere: true, decidedNoteId: "a", notes: NOTES });
    expect(result.current.card).toBeNull();
  });
});

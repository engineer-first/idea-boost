import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NoteColor } from "@/contracts/room-protocol";
import { emitParticles } from "../logic/particle-burst";
import { DecisionCelebration } from "./decision-celebration";

vi.mock("../logic/particle-burst", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../logic/particle-burst")>()),
  emitParticles: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(emitParticles).mockClear();
  vi.stubGlobal("CSS", { escape: (value: string) => value });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function scene(colors: NoteColor[]) {
  return (
    <>
      <div data-testid="note-card" data-note-id="note-1" />
      <DecisionCelebration noteId="note-1" colors={colors} />
    </>
  );
}

function renderWithNote(box: DOMRect) {
  const view = render(scene(["yellow", "blue"]));
  view.getByTestId("note-card").getBoundingClientRect = () => box;
  return view;
}

it("決まった付箋の真ん中から、1度だけ広げる", () => {
  const { rerender } = renderWithNote(new DOMRect(100, 200, 160, 160));
  act(() => vi.advanceTimersByTime(280));
  expect(emitParticles).toHaveBeenCalledTimes(1);
  for (const { x, y } of vi.mocked(emitParticles).mock.calls[0][0])
    expect([x, y]).toEqual([180, 280]);
  rerender(scene(["yellow"]));
  act(() => vi.advanceTimersByTime(1_000));
  expect(emitParticles).toHaveBeenCalledTimes(1);
});

it("付箋が画面の外にあっても、画面の端から見えるように広げる", () => {
  renderWithNote(new DOMRect(-900, 9_000, 160, 160));
  act(() => vi.advanceTimersByTime(280));
  const [{ x, y }] = vi.mocked(emitParticles).mock.calls[0][0];
  expect([x, y]).toEqual([0, window.innerHeight]);
});

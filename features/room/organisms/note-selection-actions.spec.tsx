import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { NoteSelectionActions } from "./note-selection-actions";

afterEach(cleanup);

const note = (id: string, x: number, y: number) => buildNote({ id, x, y });
const parent = note("parent", 0, 0);
const child = note("child", 900, 500);
const camera = { x: 0, y: 400, zoom: 1 };

function renderActions(
  selected: ReturnType<typeof note>[],
  branches: { parentId: string; childId: string }[] = [],
  autoLayout = false,
) {
  const calls = {
    onDuplicate: vi.fn(),
    onPlace: vi.fn(),
    onConnect: vi.fn(),
    onDisconnect: vi.fn(),
    onUsed: vi.fn(),
  };
  render(
    <NoteSelectionActions
      live={undefined}
      camera={camera}
      boxes={selected}
      selected={selected}
      disabled={false}
      onDuplicate={calls.onDuplicate}
      onPlace={calls.onPlace}
      branch={{ notes: [parent, child], branches, autoLayout, ...calls }}
    />,
  );
  return calls;
}

describe("選んだ付箋の操作", () => {
  it("並べるときは、今の位置から動く付箋だけを送る", () => {
    const { onPlace } = renderActions([parent, child]);
    fireEvent.click(screen.getByRole("button", { name: "横に並べる" }));
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(onPlace.mock.calls[0][0]).toEqual([
      expect.objectContaining({ id: "child", y: 0 }),
    ]);
  });

  it("2 枚をつなぐと、左の付箋を親にして送る", () => {
    const { onConnect, onUsed } = renderActions([child, parent]);
    fireEvent.click(screen.getByRole("button", { name: /枝でつなぐ/ }));
    expect(onConnect).toHaveBeenCalledWith("parent", "child");
    expect(onUsed).toHaveBeenCalledWith("connect");
  });

  it("子を選ぶと枝を外せ、親を選ぶと枝を並べ直せる", () => {
    const branches = [{ parentId: "parent", childId: "child" }];
    const ofChild = renderActions([child], branches);
    fireEvent.click(screen.getByRole("button", { name: "枝を外す" }));
    expect(ofChild.onDisconnect).toHaveBeenCalledWith("child");
    expect(ofChild.onUsed).toHaveBeenCalledWith("disconnect");
    cleanup();

    const ofParent = renderActions([parent], branches);
    fireEvent.click(screen.getByRole("button", { name: "枝を並べ直す" }));
    expect(
      ofParent.onPlace.mock.calls[0][0].map(({ id }: { id: string }) => id),
    ).toEqual(["child"]);
    expect(ofParent.onUsed).toHaveBeenCalledWith("arrange");
  });

  it("自動で並べる部屋では、枝を並べ直す操作を出さない", () => {
    renderActions([parent], [{ parentId: "parent", childId: "child" }], true);
    expect(screen.queryByRole("button", { name: "枝を並べ直す" })).toBeNull();
  });
});

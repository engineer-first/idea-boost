import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { NoteCard } from "./note-card";

// 付箋の本体を描いた回数を数える（描き直しの回数は 300 枚の盤面でそのまま重さになる）。
const stickyNoteRenders = vi.hoisted(() => ({ count: 0 }));
vi.mock("./sticky-note", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sticky-note")>();
  return {
    ...actual,
    StickyNote: (props: Parameters<typeof actual.StickyNote>[0]) => {
      stickyNoteRenders.count += 1;
      return actual.StickyNote(props);
    },
  };
});

const vote = {
  phase: 1 as const,
  displayMode: "result" as const,
  selectedKind: null,
  voteRemaining: { subjective: 0, objective: 0 },
  canVote: false,
  pendingOperations: [],
  onVote: vi.fn(),
  onVoteRemove: vi.fn(),
};

describe("NoteCard の描き直し", () => {
  it("決定のステップで除外の操作が使えるようになっても、付箋の本体は 1 回だけ描く", () => {
    const props = {
      note: buildNote(),
      isOwnDrag: false,
      isSelected: false,
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: true,
      onSelect: vi.fn(),
      onDragStart: vi.fn(),
      onContentChange: vi.fn(),
      onDelete: vi.fn(),
      vote,
    };
    const view = render(<NoteCard {...props} canExcludeNote={false} />);
    stickyNoteRenders.count = 0;

    view.rerender(<NoteCard {...props} canExcludeNote />);

    expect(stickyNoteRenders.count).toBe(1);
  });
});

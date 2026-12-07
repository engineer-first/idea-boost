import { describe, expect, it } from "vitest";
import { DEFAULT_NOTE_STYLE, NoteStyleSchema } from "./note-style";

describe("盤面の付箋の形", () => {
  it("既定は付箋型で、ふきだし型も選べる。知らない形は受けない", () => {
    expect(DEFAULT_NOTE_STYLE).toBe("sticky");
    expect(NoteStyleSchema.parse("bubble")).toBe("bubble");
    expect(NoteStyleSchema.safeParse("circle").success).toBe(false);
  });
});

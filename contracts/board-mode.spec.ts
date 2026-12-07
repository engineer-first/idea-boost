import { describe, expect, it } from "vitest";
import { BoardModeSchema, DEFAULT_BOARD_MODE } from "./board-mode";

describe("ルームの進め方", () => {
  it("流れに沿う（既定）とフリーボードだけを受ける", () => {
    expect(DEFAULT_BOARD_MODE).toBe("flow");
    expect(BoardModeSchema.safeParse("free").success).toBe(true);
    expect(BoardModeSchema.safeParse("kanban").success).toBe(false);
  });
});

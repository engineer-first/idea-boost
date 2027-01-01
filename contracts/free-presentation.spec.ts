import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import {
  FREE_PRESENTATION_ORDER_MAX,
  FreePresentationStateSchema,
} from "./free-presentation";
import { ServerMessageSchema } from "./server-messages";

const ID = "11111111-1111-4111-8111-111111111111";
const REVISION = "22222222-2222-4222-8222-222222222222";
const ALICE = "33333333-3333-4333-8333-333333333333";
const BOB = "44444444-4444-4444-8444-444444444444";

const presentation = {
  id: ID,
  revision: REVISION,
  status: "active",
  order: [
    { userId: ALICE, name: "あ" },
    { userId: BOB, name: "い" },
  ],
  currentIndex: 1,
  results: ["done"],
};

describe("フリーボードの発表の境界", () => {
  it("発表は id・順番・今の番・終わった番の結果を持つ", () => {
    expect(FreePresentationStateSchema.safeParse(presentation).success).toBe(
      true,
    );
    expect(
      FreePresentationStateSchema.safeParse({
        ...presentation,
        status: "finished",
        currentIndex: null,
        results: ["done", "passed"],
      }).success,
    ).toBe(true);
    // 投資の額のような、発表に関係のない値は持たない。
    expect(
      FreePresentationStateSchema.safeParse({ ...presentation, extra: 1 })
        .success,
    ).toBe(false);
    expect(
      FreePresentationStateSchema.safeParse({
        ...presentation,
        results: ["skipped"],
      }).success,
    ).toBe(false);
  });

  it("始める・やめるは発表の id だけ。順番や発表者はクライアントから渡さない", () => {
    expect(
      ClientMessageSchema.safeParse({ type: "free-presentation:start" })
        .success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:start",
        order: [ALICE],
      }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:stop",
        presentationId: ID,
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({ type: "free-presentation:stop" }).success,
    ).toBe(false);
  });

  it("並べ替えは版と userId の並び。上限を超える並びは受けない", () => {
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:reorder",
        revision: REVISION,
        order: [BOB, ALICE],
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:reorder",
        revision: REVISION,
        order: Array.from({ length: FREE_PRESENTATION_ORDER_MAX + 1 }, () =>
          crypto.randomUUID(),
        ),
      }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:reorder",
        revision: REVISION,
        order: ["not-a-user"],
      }).success,
    ).toBe(false);
  });

  it("番を送るのは版と、終えたか次へ送ったか", () => {
    for (const outcome of ["done", "passed"])
      expect(
        ClientMessageSchema.safeParse({
          type: "free-presentation:advance",
          revision: REVISION,
          outcome,
        }).success,
      ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "free-presentation:advance",
        revision: REVISION,
        outcome: "done",
        userId: ALICE,
      }).success,
    ).toBe(false);
  });

  it("配る状態は発表か、やめた後の null。スナップショットにも載る", () => {
    expect(
      ServerMessageSchema.safeParse({
        type: "free-presentation:updated",
        presentation,
      }).success,
    ).toBe(true);
    expect(
      ServerMessageSchema.safeParse({
        type: "free-presentation:updated",
        presentation: null,
      }).success,
    ).toBe(true);
    const snapshot = ServerMessageSchema.safeParse({
      type: "snapshot",
      notes: [],
      members: [],
      phase: { kind: "free" },
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_700_000_000_000,
      freePresentation: presentation,
    });
    expect(snapshot.success).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  SHARING_REACTION_KINDS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import {
  addSharingReaction,
  type SharingReactionStack,
  sharingReactionMilestone,
  sharingReactionScale,
} from "./sharing-reaction-stacks";

let sequence = 0;
function receive(
  stacks: SharingReactionStack[],
  now: number,
  {
    senderId = "a",
    kind = "like",
    count,
    id = `event-${++sequence}`,
  }: {
    senderId?: string;
    kind?: SharingReactionKind;
    count?: number;
    id?: string;
  } = {},
) {
  return addSharingReaction(
    stacks,
    { type: "reaction:received", id, senderId, kind, count, phaseRevision: 1 },
    now,
  );
}

describe("リアクションのかたまり", () => {
  it("同じ種類が続いたら、連打も別の人の分も1つに合わせる", () => {
    let stacks = receive([], 0, { senderId: "a" });
    const { id, slot } = stacks[0];
    stacks = receive(stacks, 300, { senderId: "a", count: 3 });
    stacks = receive(stacks, 600, { senderId: "b" });
    expect(stacks).toHaveLength(1);
    expect(stacks[0]).toMatchObject({
      id,
      slot,
      count: 5,
      senderIds: ["a", "b"],
      expiresAt: 3_600,
    });
  });

  it("種類が違えば分け、置き場を重ねない", () => {
    const stacks = SHARING_REACTION_KINDS.reduce(
      (current, kind) => receive(current, 0, { kind }),
      [] as SharingReactionStack[],
    );
    expect(stacks.map(({ slot }) => slot)).toEqual([0, 1, 2, 3, 4]);
  });

  it("間が空いたら合わせず、新しく出す", () => {
    let stacks = receive([], 0);
    stacks = receive(stacks, 1_499);
    expect(stacks).toHaveLength(1);
    stacks = receive(stacks, 2_999);
    expect(stacks.map(({ count }) => count)).toEqual([2, 1]);
  });

  it("押し続けても、1つのかたまりを画面に居座らせない", () => {
    let stacks: SharingReactionStack[] = [];
    for (let now = 0; now <= 20_000; now += 300) stacks = receive(stacks, now);
    for (const stack of stacks)
      expect(stack.lastAt - stack.startedAt).toBeLessThan(8_000);
    expect(stacks.length).toBeLessThanOrEqual(2);
  });

  it("6つを超えたら、最後に押されてから長くたったものから譲る", () => {
    let stacks: SharingReactionStack[] = [];
    for (const [index, kind] of SHARING_REACTION_KINDS.entries())
      stacks = receive(stacks, index, { kind });
    stacks = receive(stacks, 1_600, { kind: "like" });
    expect(stacks).toHaveLength(6);
    stacks = receive(stacks, 1_700, { kind: "clap" });
    expect(stacks).toHaveLength(6);
    expect(new Set(stacks.map(({ slot }) => slot)).size).toBe(6);
    expect(stacks.filter(({ kind }) => kind === "like")).toEqual([
      expect.objectContaining({ startedAt: 1_600 }),
    ]);
  });

  it("同じ配信を重ねて数えない", () => {
    const first = receive([], 0, { id: "same" });
    expect(receive(first, 10, { id: "same" })).toBe(first);
  });

  it("数が増えるほど大きくし、隣に重ならない大きさで止める", () => {
    expect(sharingReactionScale(1)).toBe(1);
    expect(sharingReactionScale(8)).toBeGreaterThan(sharingReactionScale(3));
    expect(sharingReactionScale(10_000)).toBeLessThanOrEqual(1.6);
  });

  it("5回・10回をまたいだときだけ、区切りとして弾ける", () => {
    expect(sharingReactionMilestone(3, 4)).toBeNull();
    expect(sharingReactionMilestone(4, 6)).toBe("small");
    expect(sharingReactionMilestone(8, 11)).toBe("big");
    expect(sharingReactionMilestone(11, 14)).toBeNull();
  });
});

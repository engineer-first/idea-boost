import { describe, expect, it } from "vitest";
import { presenterViewStatusOf } from "./presenter-view-status";

type Input = Parameters<typeof presenterViewStatusOf>[0];

const input: Input = {
  isPhoneStepBoard: false,
  isOwner: false,
  isFollowedByOthers: false,
  canFollow: true,
  isFollowing: false,
  presenterName: "あおい",
  presenterColor: "blue",
};

describe("presenterViewStatusOf", () => {
  it.each([
    ["発表中で、まだ追っていない", {}, "follow"],
    ["追っている", { isFollowing: true }, "following"],
    ["追う相手がいない", { canFollow: false }, null],
    [
      "追っているが、発表者の名前がまだ届いていない",
      { isFollowing: true, presenterName: null },
      "follow",
    ],
    [
      "自分が発表し、ほかの人が見ている",
      { isOwner: true, isFollowedByOthers: true },
      "followed",
    ],
    ["自分が発表し、まだ誰も見ていない", { isOwner: true }, null],
  ] satisfies [string, Partial<Input>, string | null][])(
    "%s：%o なら %s",
    (_name, overrides, expected) => {
      expect(presenterViewStatusOf({ ...input, ...overrides })).toBe(expected);
    },
  );

  it.each([
    ["自分で盤面を動かして外れた", {}, "return"],
    ["追っている", { isFollowing: true }, null],
    [
      "自分が発表し、ほかの人が見ている",
      { isOwner: true, isFollowedByOthers: true },
      null,
    ],
  ] satisfies [string, Partial<Input>, string | null][])(
    "スマホ縦のステップでは、外れたときだけ戻る入口を出す（%s：%o なら %s）",
    (_name, overrides, expected) => {
      expect(
        presenterViewStatusOf({
          ...input,
          isPhoneStepBoard: true,
          ...overrides,
        }),
      ).toBe(expected);
    },
  );
});

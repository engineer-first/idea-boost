import { describe, expect, it } from "vitest";
import type { FreePresentationState } from "@/contracts/free-presentation";
import type { SharingState } from "@/contracts/room-protocol";
import {
  applyFreePresentationServerMessage,
  freePresenterIdOf,
  moveWaitingPresenter,
  presenterFollowOf,
} from "./free-presentation";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";

const presentation: FreePresentationState = {
  id: "55555555-5555-4555-8555-555555555555",
  revision: "66666666-6666-4666-8666-666666666666",
  status: "active",
  order: [A, B, C, D].map((userId, i) => ({ userId, name: `人${i + 1}` })),
  currentIndex: 1,
  results: ["done"],
};

describe("フリーボードの発表の状態", () => {
  it("スナップショットと更新で置き換え、スナップショットに無ければ発表していない", () => {
    expect(
      applyFreePresentationServerMessage(null, {
        type: "free-presentation:updated",
        presentation,
      }),
    ).toBe(presentation);
    expect(
      applyFreePresentationServerMessage(presentation, {
        type: "free-presentation:updated",
        presentation: null,
      }),
    ).toBeNull();
    expect(
      applyFreePresentationServerMessage(presentation, {
        type: "snapshot",
        notes: [],
        members: [],
        phase: { kind: "free" },
        decision: null,
        carryovers: [],
        completedVoterIds: [],
        timer: { status: "idle" },
        serverNow: 0,
        phaseRevision: 0,
      }),
    ).toBeNull();
    expect(
      applyFreePresentationServerMessage(presentation, {
        type: "timer:updated",
        timer: { status: "idle" },
        serverNow: 0,
      }),
    ).toBe(presentation);
  });

  it("今の発表者は active の今の番の人。終わった後や発表していなければいない", () => {
    expect(freePresenterIdOf(presentation)).toBe(B);
    expect(
      freePresenterIdOf({
        ...presentation,
        status: "finished",
        currentIndex: null,
      }),
    ).toBeNull();
    expect(freePresenterIdOf(null)).toBeNull();
  });

  it("まだの人を、まだの人の中の行き先へ動かした並びを返す", () => {
    expect(moveWaitingPresenter(presentation, D, 2)).toEqual([D, C]);
    expect(moveWaitingPresenter(presentation, C, 3)).toEqual([D, C]);
    // 今の発表者・終わった人の所へは動かさず、まだの人の先頭に止める。
    expect(moveWaitingPresenter(presentation, D, 0)).toEqual([D, C]);
    // 今の発表者や終わった人は動かせない。動かない並びは null。
    expect(moveWaitingPresenter(presentation, B, 3)).toBeNull();
    expect(moveWaitingPresenter(presentation, A, 3)).toBeNull();
    expect(moveWaitingPresenter(presentation, C, 2)).toBeNull();
  });
});

describe("発表者の視点をフォローする相手", () => {
  const sharing: SharingState = {
    revision: "77777777-7777-4777-8777-777777777777",
    order: [
      { userId: A, name: "人1", color: "yellow" },
      { userId: B, name: "人2", color: "blue" },
    ],
    status: "active",
    currentIndex: 0,
    results: [],
    durationMs: 180_000,
    startsAt: null,
  };
  const shareStep = {
    kind: "step",
    phase: 1,
    step: 2,
    stepKind: "share",
  } as const;

  it("本流の課題・問いの共有は、今までどおり共有の発表者に合わせる", () => {
    expect(
      presenterFollowOf({ phase: shareStep, sharing, freePresentation: null }),
    ).toEqual({
      follows: true,
      activePresenterId: A,
      displayPresenterId: A,
      waitingForNext: false,
    });
    expect(
      presenterFollowOf({
        phase: shareStep,
        sharing: { ...sharing, startsAt: 1 },
        freePresentation: presentation,
      }),
    ).toEqual({
      follows: true,
      activePresenterId: null,
      displayPresenterId: A,
      waitingForNext: true,
    });
  });

  it("フリーボードは、発表中だけ今の発表者に合わせる", () => {
    expect(
      presenterFollowOf({
        phase: { kind: "free" },
        sharing: null,
        freePresentation: presentation,
      }),
    ).toEqual({
      follows: true,
      activePresenterId: B,
      displayPresenterId: B,
      waitingForNext: false,
    });
    for (const freePresentation of [
      null,
      { ...presentation, status: "finished" as const, currentIndex: null },
    ])
      expect(
        presenterFollowOf({
          phase: { kind: "free" },
          sharing: null,
          freePresentation,
        }),
      ).toEqual({
        follows: false,
        activePresenterId: null,
        displayPresenterId: null,
        waitingForNext: false,
      });
  });

  it("ほかのステップでは合わせない", () => {
    expect(
      presenterFollowOf({
        phase: { kind: "step", phase: 1, step: 1, stepKind: "write" },
        sharing,
        freePresentation: presentation,
      }).follows,
    ).toBe(false);
  });
});

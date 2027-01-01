import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import {
  buildMembers,
  buildSharingState,
} from "@/contracts/room-protocol.fixture";
import { usePresenterFollow } from "./use-presenter-follow";

type Input = Parameters<typeof usePresenterFollow>[0];

const ME = "11111111-1111-4111-8111-111111111111";
const members = buildMembers(3, ME);
const [, PRESENTER, NEXT] = members.map((member) => member.userId);

/** 課題の共有で、userId の番。startsAt を入れると、始まるのを待っている間。 */
function turnOf(userId: string, startsAt: number | null = null) {
  const sharing = buildSharingState({
    status: "active",
    order: members.map(({ userId, name, color }) => ({ userId, name, color })),
    startsAt,
  });
  return {
    ...sharing,
    currentIndex: members.findIndex((member) => member.userId === userId),
  } as NonNullable<Input["sharing"]>;
}

function setup(overrides: Partial<Input> = {}) {
  const send = vi.fn();
  const props: Input = {
    phase: buildPhaseStep(2),
    phaseKey: "1-2",
    sharing: turnOf(PRESENTER),
    members,
    presentation: null,
    currentUserId: ME,
    connectionStatus: "open",
    isPhoneBoard: false,
    send,
    ...overrides,
  };
  const view = renderHook((input: Input) => usePresenterFollow(input), {
    initialProps: props,
  });
  /** 「合わせている」をサーバーへ伝えた順。 */
  const told = () =>
    send.mock.calls
      .map(([message]) => message)
      .filter((message) => message.type === "presenter-follow:update")
      .map((message) => message.isFollowing);
  return { ...view, props, told };
}

describe("usePresenterFollow がサーバーへ伝えること", () => {
  it("発表が始まると合わせていると 1 回だけ伝え、同じ人の番の間は送り直さない", () => {
    const { rerender, props, told } = setup();
    expect(told()).toEqual([true]);
    rerender({ ...props, sharing: turnOf(PRESENTER) });
    expect(told()).toEqual([true]);
  });

  it("次の人が始まるのを待つ間は何も送らず、始まったら次の人に合わせたと伝える", () => {
    const { rerender, props, told } = setup();
    rerender({ ...props, sharing: turnOf(NEXT, 1_000) });
    expect(told()).toEqual([true]);
    rerender({ ...props, sharing: turnOf(NEXT) });
    expect(told()).toEqual([true, true]);
  });

  it("自分の番になると外したと 1 回伝え、合わせるつもりは残して次の人からまた合わせる", () => {
    const { rerender, props, told, result } = setup();
    rerender({ ...props, sharing: turnOf(ME) });
    rerender({ ...props, sharing: turnOf(ME) });
    expect(told()).toEqual([true, false]);
    expect(result.current.status.isPresenterViewOwner).toBe(true);
    // 自分の画面を動かしても、合わせるつもりは外れない。
    act(() => result.current.lookAway());
    rerender({ ...props, sharing: turnOf(NEXT) });
    expect(told()).toEqual([true, false, true]);
  });

  it("自分で盤面を動かすと外したと 1 回伝え、「発表者をフォロー」でまた伝える", () => {
    const { told, result } = setup();
    act(() => result.current.lookAway());
    act(() => result.current.lookAway());
    expect(told()).toEqual([true, false]);
    expect(result.current.status.isFollowingPresenterView).toBe(false);
    act(() => result.current.status.onFollowPresenterView());
    expect(told()).toEqual([true, false, true]);
  });

  it("共有のステップを出る・発表者がいなくなると、外したと伝える", () => {
    const left = setup();
    left.rerender({
      ...left.props,
      phase: buildPhaseStep(3),
      phaseKey: "1-3",
      sharing: null,
    });
    expect(left.told()).toEqual([true, false]);

    const ended = setup();
    ended.rerender({ ...ended.props, sharing: null });
    expect(ended.told()).toEqual([true, false]);
  });

  it("切れている間は送らず、つながり直したらまた伝える", () => {
    const { rerender, props, told } = setup();
    rerender({ ...props, connectionStatus: "reconnecting" });
    expect(told()).toEqual([true]);
    rerender(props);
    expect(told()).toEqual([true, true]);
  });
});

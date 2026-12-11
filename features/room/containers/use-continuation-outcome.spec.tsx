// 続きのキャンバスに出す、元の成果のまとめマップと次に試すことの札。
// 中身は元の成果の REST で読み、盤面での位置だけを続きのルームへ送る。
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type {
  OutcomeItemPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import { completedRoomFixture } from "@/contracts/completed-rooms.fixture";
import {
  emptyFollowThroughResponseFixture,
  followThroughResponseFixture,
} from "@/contracts/outcome-follow-through.fixture";
import {
  type ContinuationOutcomeOptions,
  useContinuationOutcome,
} from "./use-continuation-outcome";

function ContinuationOutcome(props: ContinuationOutcomeOptions) {
  const outcome = useContinuationOutcome(props);
  return (
    <>
      {outcome.layer}
      <output data-testid="rects">{outcome.rects.length}</output>
    </>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const origin = "11111111-1111-4111-8111-111111111111";
const continuation: RoomContinuation = {
  originRoomId: origin,
  cards: [
    { phase: 1, content: "課題", x: -260, y: 0 },
    { phase: 2, content: "問い", x: -260, y: 190 },
    { phase: 3, content: "アイデア", x: -260, y: 380 },
  ],
};

function setup({
  followThrough = followThroughResponseFixture(),
  positions = [],
  roomStatus = 200,
}: {
  followThrough?: ReturnType<typeof followThroughResponseFixture>;
  positions?: OutcomeItemPosition[];
  roomStatus?: number;
} = {}) {
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/follow-through")) return Response.json(followThrough);
    if (roomStatus !== 200) return new Response(null, { status: roomStatus });
    return Response.json(completedRoomFixture({ roomId: origin }));
  });
  vi.stubGlobal("fetch", fetch);
  const onMove = vi.fn();
  render(
    <ContinuationOutcome
      originRoomId={origin}
      continuation={continuation}
      positions={positions}
      getZoom={() => 1}
      onMove={onMove}
    />,
  );
  return { fetch, onMove };
}

it("元の成果の REST から読んだまとめマップと次に試すことを、決めた札の左に置く", async () => {
  const { fetch } = setup();
  const map = await screen.findByRole("region", { name: "まとめマップ" });
  expect(
    within(map).getByText("空きコマに一緒に勉強する仲間が見つからない"),
  ).toBeVisible();
  expect(
    await screen.findByRole("region", { name: "次に試すこと" }),
  ).toBeVisible();
  expect(fetch).toHaveBeenCalledWith(
    `/api/completed-rooms/${origin}`,
    expect.anything(),
  );
  expect(fetch).toHaveBeenCalledWith(
    `/api/completed-rooms/${origin}/follow-through`,
    expect.anything(),
  );
  // 盤面のほかの物が避け、地図に描く範囲（2 枚）。
  expect(screen.getByTestId("rects")).toHaveTextContent("2");
});

it("動かした札は覚えた位置に置き、引きずって離した位置を続きのルームへ送る", async () => {
  const { onMove } = setup({ positions: [{ item: "map", x: 40, y: -600 }] });
  const map = await screen.findByRole("region", { name: "まとめマップ" });
  expect(map).toHaveStyle({ left: "40px", top: "-600px" });
  const handle = within(map).getByRole("button", {
    name: "まとめマップを動かす",
  });
  fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 30, clientY: 10 });
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 30, clientY: 10 });
  expect(onMove).toHaveBeenCalledWith("map", 70, -590);
});

it("次に試すことが無ければその札は出さない", async () => {
  setup({ followThrough: emptyFollowThroughResponseFixture() });
  await screen.findByRole("region", { name: "まとめマップ" });
  expect(screen.queryByRole("region", { name: "次に試すこと" })).toBeNull();
  expect(screen.getByTestId("rects")).toHaveTextContent("1");
});

it("元の成果を読めないときは、まとめマップを出さない", async () => {
  setup({ roomStatus: 404 });
  await screen.findByRole("region", { name: "次に試すこと" });
  expect(screen.queryByRole("region", { name: "まとめマップ" })).toBeNull();
});

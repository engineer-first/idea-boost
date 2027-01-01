// 続きのキャンバスに出す、元の成果の次に試すことの札と、つまみからコピーするまとめの文。
// 中身は元の成果の REST で読み、盤面での位置だけを続きのルームへ送る。
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  OutcomeItemPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import type { CompletedSceneKind } from "@/contracts/completed-rooms";
import {
  completedRoomFixture,
  completedSceneBoardFixture,
} from "@/contracts/completed-rooms.fixture";
import type { NextStep } from "@/contracts/outcome-follow-through";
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
      <output data-testid="settled">{String(outcome.settled)}</output>
    </>
  );
}

function Texts(props: ContinuationOutcomeOptions) {
  const outcome = useContinuationOutcome(props);
  return <pre data-testid="texts">{JSON.stringify(outcome.texts)}</pre>;
}

function Replaceable({
  steps,
  revision,
}: {
  steps: readonly NextStep[];
  revision: number;
}) {
  const outcome = useContinuationOutcome({
    originRoomId: origin,
    continuation,
    positions: [],
    getZoom: () => 1,
    onMove: () => {},
  });
  return (
    <>
      {outcome.layer}
      <button
        type="button"
        onClick={() => outcome.replaceSteps(steps, revision)}
      >
        保存した
      </button>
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

it("元の成果の REST から読んだ次に試すことを、重ねた決定の札の左に置き、まとめマップの札は盤面に出さない", async () => {
  const { fetch } = setup();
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
  await vi.waitFor(() =>
    expect(screen.getByTestId("settled")).toHaveTextContent("true"),
  );
  expect(screen.queryByRole("region", { name: "まとめマップ" })).toBeNull();
  // 盤面のほかの物が避け、地図に描く範囲（次に試すことの 1 枚）。
  expect(screen.getByTestId("rects")).toHaveTextContent("1");
});

it("動かした札は覚えた位置に置き、引きずって離した位置を続きのルームへ送る", async () => {
  const { onMove } = setup({
    positions: [{ item: "nextSteps", x: 40, y: -600 }],
  });
  const card = await screen.findByRole("region", { name: "次に試すこと" });
  expect(card).toHaveStyle({ left: "40px", top: "-600px" });
  const handle = within(card).getByRole("button", {
    name: "次に試すことを動かす",
  });
  fireEvent.pointerDown(handle, { pointerId: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 30, clientY: 10 });
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 30, clientY: 10 });
  expect(onMove).toHaveBeenCalledWith("nextSteps", 70, -590);
});

it.each([200, 500])(
  "元の成果を読み終えたら（読めなくても、%s）、入った直後に合わせてよいと知らせる",
  async (roomStatus) => {
    setup({ roomStatus });
    expect(screen.getByTestId("settled")).toHaveTextContent("false");
    await vi.waitFor(() =>
      expect(screen.getByTestId("settled")).toHaveTextContent("true"),
    );
  },
);

it("次に試すことが無ければ、盤面に札を出さない", async () => {
  setup({ followThrough: emptyFollowThroughResponseFixture() });
  await vi.waitFor(() =>
    expect(screen.getByTestId("settled")).toHaveTextContent("true"),
  );
  expect(screen.queryByRole("region", { name: "次に試すこと" })).toBeNull();
  expect(screen.getByTestId("rects")).toHaveTextContent("0");
});

it("元の成果を読めないときも、次に試すことの札は出す", async () => {
  setup({ roomStatus: 404 });
  expect(
    await screen.findByRole("region", { name: "次に試すこと" }),
  ).toBeVisible();
});

it("ほかの物が動いただけでは、まだ動かしていない札の位置を変えない（物の数が変わったときだけ置き直す）", async () => {
  const fetch = vi.fn(async (url: string) =>
    url.endsWith("/follow-through")
      ? Response.json(followThroughResponseFixture())
      : Response.json(completedRoomFixture({ roomId: origin })),
  );
  vi.stubGlobal("fetch", fetch);
  const props = {
    originRoomId: origin,
    continuation,
    positions: [],
    getZoom: () => 1,
    onMove: vi.fn(),
  };
  const { rerender } = render(<ContinuationOutcome {...props} />);
  const free = (
    await screen.findByRole("region", { name: "次に試すこと" })
  ).getAttribute("style");
  const left = Number.parseFloat(
    screen.getByRole("region", { name: "次に試すこと" }).style.left,
  );
  // 札の決まった位置をふさぐ物が増えると、左へずらして置き直す。
  rerender(
    <ContinuationOutcome
      {...props}
      obstacles={[{ x: left + 40, y: 0, width: 200, height: 200 }]}
    />,
  );
  const shifted = screen
    .getByRole("region", { name: "次に試すこと" })
    .getAttribute("style");
  expect(shifted).not.toBe(free);
  // その物が遠くへ動いただけでは、置き直さない。
  rerender(
    <ContinuationOutcome
      {...props}
      obstacles={[{ x: 2000, y: 2000, width: 200, height: 200 }]}
    />,
  );
  expect(screen.getByRole("region", { name: "次に試すこと" })).toHaveAttribute(
    "style",
    shifted,
  );
  // 物が増えたときは置き直す（どれもふさいでいないので、決まった位置へ戻る）。
  rerender(
    <ContinuationOutcome
      {...props}
      obstacles={[
        { x: 2000, y: 2000, width: 200, height: 200 },
        { x: 3000, y: 2000, width: 200, height: 200 },
      ]}
    />,
  );
  expect(screen.getByRole("region", { name: "次に試すこと" })).toHaveAttribute(
    "style",
    free,
  );
});

it("まとめマップの札を描かなくても、ほかに出た案を読んで、コピーと AI に渡すまとめの文に入れる", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/follow-through"))
        return Response.json(followThroughResponseFixture());
      const scene = url.match(/\/scenes\/(.+)$/)?.[1];
      if (scene) {
        const kind = scene as CompletedSceneKind;
        return Response.json({
          scene: { kind, recordedAt: 1790683000000, status: "saved" },
          board: completedSceneBoardFixture(kind),
        });
      }
      return Response.json(completedRoomFixture({ roomId: origin }));
    }),
  );
  render(
    <Texts
      originRoomId={origin}
      continuation={continuation}
      positions={[]}
      getZoom={() => 1}
      onMove={vi.fn()}
    />,
  );
  // 決める場面の記録にある、決めなかった付箋。
  await vi.waitFor(() =>
    expect(screen.getByTestId("texts")).toHaveTextContent(
      "声をかけるきっかけがない",
    ),
  );
  const texts = JSON.parse(screen.getByTestId("texts").textContent ?? "{}");
  expect(texts.map).toContain("空きコマに学び合う仲間と出会える勉強マッチ");
});

it("AI に渡す中身として、まとめマップと次に試すことを文にし、担当の名前は入れない", async () => {
  const followThrough = followThroughResponseFixture();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/follow-through")
        ? Response.json(followThrough)
        : Response.json(completedRoomFixture({ roomId: origin })),
    ),
  );
  render(
    <Texts
      originRoomId={origin}
      continuation={continuation}
      positions={[]}
      getZoom={() => 1}
      onMove={vi.fn()}
    />,
  );
  await vi.waitFor(() =>
    expect(screen.getByTestId("texts")).toHaveTextContent(
      "空きコマに一緒に勉強する仲間が見つからない",
    ),
  );
  const texts = JSON.parse(screen.getByTestId("texts").textContent ?? "{}");
  const step = followThrough.plan.steps[0];
  if (!step) throw new Error("次に試すことがありません");
  expect(texts.nextSteps).toContain(step.action);
  for (const item of followThrough.plan.steps)
    if (item.owner) expect(texts.nextSteps).not.toContain(item.owner);
});

describe("ほかの人が保存した次に試すこと", () => {
  const plan = (revision: number, action: string) => {
    const response = followThroughResponseFixture();
    const [step] = response.plan.steps;
    if (!step) throw new Error("次の一歩がありません");
    return {
      ...response,
      revision,
      plan: { ...response.plan, steps: [{ ...step, action }] },
    };
  };
  function open(
    first: ReturnType<typeof followThroughResponseFixture>,
    savedRevision = 2,
  ) {
    vi.useFakeTimers();
    const answer = { followThrough: first };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(
          url.endsWith("/follow-through")
            ? answer.followThrough
            : completedRoomFixture({ roomId: origin }),
        ),
      ),
    );
    render(
      <Replaceable
        steps={plan(savedRevision, "自分が直した一歩").plan.steps}
        revision={savedRevision}
      />,
    );
    return { answer };
  }
  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const card = () => screen.queryByRole("region", { name: "次に試すこと" });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("開いたままの盤面にも、間隔を置いて札が出て、直した中身に変わる", async () => {
    const { answer } = open(emptyFollowThroughResponseFixture());
    await wait(0);
    expect(card()).toBeNull();
    answer.followThrough = plan(1, "5 人に聞く");
    await wait(5_000);
    expect(card()).toHaveTextContent("5 人に聞く");
    answer.followThrough = plan(2, "10 人に聞く");
    await wait(5_000);
    expect(card()).toHaveTextContent("10 人に聞く");
  });

  it("画面を見ていない間は読み直さない", async () => {
    const { answer } = open(plan(1, "5 人に聞く"));
    await wait(0);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    answer.followThrough = plan(2, "10 人に聞く");
    await wait(20_000);
    expect(card()).toHaveTextContent("5 人に聞く");
  });

  it("自分が保存する前に始めた読み直しが後から届いても、保存した中身を古い中身へ戻さない", async () => {
    open(plan(1, "5 人に聞く"));
    await wait(0);
    let finish: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    await wait(5_000);
    fireEvent.click(screen.getByRole("button", { name: "保存した" }));
    await act(async () => finish(Response.json(plan(1, "5 人に聞く"))));
    expect(card()).toHaveTextContent("自分が直した一歩");
  });

  it("盤面にもう出ている新しい中身を、後から届いた古い版の返事で戻さない", async () => {
    open(plan(3, "ほかの人が直した一歩"), 2);
    await wait(0);
    fireEvent.click(screen.getByRole("button", { name: "保存した" }));
    expect(card()).toHaveTextContent("ほかの人が直した一歩");
  });

  it("保存した後に届いた読み直しが新しい版なら、待たずに出す", async () => {
    open(plan(1, "5 人に聞く"), 2);
    await wait(0);
    let finish: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    await wait(5_000);
    fireEvent.click(screen.getByRole("button", { name: "保存した" }));
    await act(async () =>
      finish(Response.json(plan(3, "ほかの人が直した一歩"))),
    );
    expect(card()).toHaveTextContent("ほかの人が直した一歩");
  });
});

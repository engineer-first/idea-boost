import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { consumeCheckInReturn } from "@/lib/room-client/check-in-return-storage";
import { OpenOutcomeBoard } from "./open-outcome-board";

// 成果を開いたら、最初から続きのキャンバス（1 つの盤面）に入る。
const mocks = vi.hoisted(() => ({
  continueOnCanvas: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("../logic/participation-actions", () => ({
  continueOnCanvas: mocks.continueOnCanvas,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mocks.replace,
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));
const actor = "11111111-1111-4111-8111-111111111111";
const origin = "44444444-4444-4444-8444-444444444444";
const roomId = "66666666-6666-4666-8666-666666666666";
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

function setup(options: { checkInReturn?: boolean } = {}) {
  render(
    <OpenOutcomeBoard
      originRoomId={origin}
      currentUserId={actor}
      fallback={<p>成果のページ</p>}
      {...options}
    />,
  );
}

it("開いたら、別のルームにいなければ続きのキャンバスへ入る。入るまでは形だけで待つ", async () => {
  mocks.continueOnCanvas.mockResolvedValueOnce({ kind: "ready", roomId });
  setup();
  expect(screen.getByRole("status")).toBeInTheDocument();
  await waitFor(() =>
    expect(mocks.replace).toHaveBeenCalledWith(`/rooms/${roomId}/start`),
  );
  expect(mocks.continueOnCanvas).toHaveBeenCalledExactlyOnceWith(
    origin,
    actor,
    { whenFree: true },
  );
  expect(screen.queryByText("成果のページ")).not.toBeInTheDocument();
});

it("別のルームにいる人は移さず、成果を読むだけの形で見せる", async () => {
  mocks.continueOnCanvas.mockResolvedValueOnce({
    kind: "rejected",
    reason: "continuation_elsewhere",
    error: "別のルームに参加しています。",
  });
  setup();
  expect(await screen.findByText("成果のページ")).toBeInTheDocument();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("入れなかったときも、成果を読むだけの形で見せる", async () => {
  mocks.continueOnCanvas.mockRejectedValueOnce(new Error("offline"));
  setup();
  expect(await screen.findByText("成果のページ")).toBeInTheDocument();
});

it("ほかの人が用意している間は待ってからもう一度頼む", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocks.continueOnCanvas
      .mockResolvedValueOnce({
        kind: "rejected",
        reason: "continuation_preparing",
        error: "用意しています",
      })
      .mockResolvedValueOnce({ kind: "ready", roomId });
    setup();
    await vi.advanceTimersByTimeAsync(2_000);
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith(`/rooms/${roomId}/start`),
    );
  } finally {
    vi.useRealTimers();
  }
});

it("入る前にこの画面を離れたら、後から返事が来ても盤面へ移さない", async () => {
  let resolve: (value: unknown) => void = () => {};
  mocks.continueOnCanvas.mockReturnValueOnce(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const view = render(
    <OpenOutcomeBoard
      originRoomId={origin}
      currentUserId={actor}
      fallback={<p>成果のページ</p>}
    />,
  );
  view.unmount();
  resolve({ kind: "ready", roomId });
  await new Promise((done) => setTimeout(done, 0));
  expect(mocks.replace).not.toHaveBeenCalled();
});

it("カレンダーの予定から戻ったときは、盤面で次の一歩の欄を開けるよう、その成果の印をこのタブに預けてから入る", async () => {
  mocks.continueOnCanvas.mockResolvedValueOnce({ kind: "ready", roomId });
  setup({ checkInReturn: true });
  await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
  expect(consumeCheckInReturn(origin)).toBe(true);
});

it("ふつうに開いたときは印を預けない", async () => {
  mocks.continueOnCanvas.mockResolvedValueOnce({ kind: "ready", roomId });
  setup();
  await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
  expect(consumeCheckInReturn(origin)).toBe(false);
});

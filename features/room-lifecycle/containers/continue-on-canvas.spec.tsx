import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { switchConfirmation } from "../logic/participation.fixture";
import { ContinueOnCanvas } from "./continue-on-canvas";

const mocks = vi.hoisted(() => ({
  continueOnCanvas: vi.fn(),
  query: vi.fn(),
  push: vi.fn(),
}));
vi.mock("../logic/participation-actions", () => ({
  continueOnCanvas: mocks.continueOnCanvas,
  queryParticipation: mocks.query,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));
const actor = "11111111-1111-4111-8111-111111111111";
const origin = "44444444-4444-4444-8444-444444444444";
const roomId = "66666666-6666-4666-8666-666666666666";
beforeEach(() => vi.clearAllMocks());

it("押すと続きのルームへ移る", async () => {
  mocks.continueOnCanvas.mockResolvedValueOnce({ kind: "ready", roomId });
  render(<ContinueOnCanvas originRoomId={origin} currentUserId={actor} />);
  expect(
    screen.getByRole("heading", { name: "キャンバスで続ける" }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "続きのキャンバスを開く" }),
  );
  await waitFor(() =>
    expect(mocks.push).toHaveBeenCalledWith(`/rooms/${roomId}/start`),
  );
  expect(mocks.continueOnCanvas).toHaveBeenCalledExactlyOnceWith(origin, actor);
});

it("ほかの人が用意している間は待ってからもう一度頼み、同じルームへ入る", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    mocks.continueOnCanvas
      .mockResolvedValueOnce({
        kind: "rejected",
        reason: "continuation_preparing",
        error: "用意しています",
      })
      .mockResolvedValueOnce({ kind: "ready", roomId });
    render(<ContinueOnCanvas originRoomId={origin} currentUserId={actor} />);
    await userEvent.click(
      screen.getByRole("button", { name: "続きのキャンバスを開く" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "キャンバスを用意しています",
      ),
    );
    await vi.advanceTimersByTimeAsync(2_000);
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith(`/rooms/${roomId}/start`),
    );
    expect(mocks.continueOnCanvas).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("入れないときは、その場に理由を出す（トーストを出さない）", async () => {
  mocks.continueOnCanvas.mockResolvedValueOnce({
    kind: "rejected",
    reason: "unavailable",
    error: "キャンバスを開けませんでした。もう一度お試しください。",
  });
  render(<ContinueOnCanvas originRoomId={origin} currentUserId={actor} />);
  await userEvent.click(
    screen.getByRole("button", { name: "続きのキャンバスを開く" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "キャンバスを開けませんでした",
  );
  expect(mocks.push).not.toHaveBeenCalled();
});

it("別のルームにいる人は、いつもの移動の確認を通り、移った後に続きのルームの用意を仕上げる", async () => {
  mocks.continueOnCanvas
    .mockResolvedValueOnce({
      kind: "confirmation",
      confirmation: switchConfirmation(),
    })
    .mockResolvedValueOnce({ kind: "ready", roomId });
  mocks.query.mockResolvedValueOnce({ kind: "ready", roomId });
  render(<ContinueOnCanvas originRoomId={origin} currentUserId={actor} />);
  await userEvent.click(
    screen.getByRole("button", { name: "続きのキャンバスを開く" }),
  );
  await waitFor(() =>
    expect(mocks.push).toHaveBeenCalledWith(`/rooms/${roomId}/start`),
  );
  expect(mocks.continueOnCanvas).toHaveBeenCalledTimes(2);
});

it("別のルームから移った後に用意を仕上げられなければ、移らずにやり直せる画面に残る", async () => {
  mocks.continueOnCanvas
    .mockResolvedValueOnce({
      kind: "confirmation",
      confirmation: switchConfirmation(),
    })
    .mockResolvedValueOnce({
      kind: "rejected",
      reason: "unavailable",
      error: "キャンバスを開けませんでした。もう一度お試しください。",
    });
  mocks.query.mockResolvedValueOnce({ kind: "ready", roomId });
  render(<ContinueOnCanvas originRoomId={origin} currentUserId={actor} />);
  await userEvent.click(
    screen.getByRole("button", { name: "続きのキャンバスを開く" }),
  );
  await waitFor(() => expect(mocks.continueOnCanvas).toHaveBeenCalledTimes(2));
  expect(mocks.push).not.toHaveBeenCalled();
});

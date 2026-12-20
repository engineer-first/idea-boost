// 1 人で見るデモの入口。押して来た人は、名前もテーマも聞かずにルームを作る。
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prepare: vi.fn(),
  refresh: vi.fn(),
  submit: vi.fn(),
  controls: { pending: false, message: undefined as string | undefined },
}));
vi.mock("@/features/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth")>()),
  prepareGuestIdentity: mocks.prepare,
}));
const router = { refresh: mocks.refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../logic/use-room-creation", () => ({
  useRoomCreation: () => ({ ...mocks.controls, onSubmit: mocks.submit }),
}));
vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: vi.fn(),
}));

import {
  requestSoloDemo,
  takeSoloDemoRequest,
} from "@/lib/room-client/solo-demo";
import { CreateSoloDemoSection } from "./create-solo-demo-section";

const USER = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  takeSoloDemoRequest();
  mocks.controls = { pending: false, message: undefined };
  mocks.prepare.mockResolvedValue({ ok: true });
});

it("ログインしていない人はゲストにし、本人が決まってから 1 回だけ作る", async () => {
  requestSoloDemo("lunch");
  const { rerender } = render(<CreateSoloDemoSection />);
  await act(async () => {});
  expect(screen.getByRole("status")).toHaveTextContent("準備しています");
  expect(mocks.prepare).toHaveBeenCalledExactlyOnceWith({ name: "ゲスト" });
  expect(mocks.refresh).toHaveBeenCalledOnce();
  expect(mocks.submit).not.toHaveBeenCalled();

  rerender(<CreateSoloDemoSection currentUserId={USER} />);
  expect(mocks.submit).toHaveBeenCalledExactlyOnceWith(
    "デモ：学食の昼休みを楽にするには",
    { kind: "demo", theme: "lunch", solo: true },
  );
  rerender(<CreateSoloDemoSection currentUserId={USER} />);
  expect(mocks.submit).toHaveBeenCalledOnce();
});

it("ログイン中の人は、そのまま作る", () => {
  requestSoloDemo("lunch");
  render(<CreateSoloDemoSection currentUserId={USER} />);
  expect(mocks.prepare).not.toHaveBeenCalled();
  expect(mocks.submit).toHaveBeenCalledOnce();
});

it("押さずに開いた・戻ってきたときは勝手に作らず、テーマを選べる", async () => {
  render(<CreateSoloDemoSection currentUserId={USER} />);
  expect(mocks.submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /展示会/ }));
  expect(mocks.submit).toHaveBeenCalledExactlyOnceWith(
    "デモ：展示会をもっと楽しむには",
    { kind: "demo", theme: "expo", solo: true },
  );
});

it("ゲストになれなかったら理由を出し、テーマを押してやり直せる", async () => {
  mocks.prepare.mockResolvedValueOnce({ ok: false, error: "始められません" });
  requestSoloDemo("lunch");
  render(<CreateSoloDemoSection />);
  expect(await screen.findByRole("alert")).toHaveTextContent("始められません");
  fireEvent.click(screen.getByRole("button", { name: /学食/ }));
  await act(async () => {});
  expect(mocks.prepare).toHaveBeenCalledTimes(2);
});

it("ルームを作れなかったら、理由とテーマを出す", () => {
  mocks.controls.message = "ルームを開けませんでした。";
  requestSoloDemo("lunch");
  render(<CreateSoloDemoSection currentUserId={USER} />);
  expect(screen.getByRole("alert")).toHaveTextContent("ルームを開けません");
  expect(screen.getByRole("button", { name: /学食/ })).toBeEnabled();
});

it("ゲストになっても本人が届かなければ、待たせ続けずテーマを選べる画面に戻す", async () => {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  requestSoloDemo("lunch");
  render(<CreateSoloDemoSection />);
  await act(async () => {});
  expect(screen.queryByRole("alert")).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.getByRole("button", { name: /学食/ })).toBeEnabled();
});

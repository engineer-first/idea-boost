import { loadDisplayName } from "@/features/auth";
import { GUEST_IDENTITY_UNAVAILABLE_ACTION_MESSAGE } from "../logic/guest-identity-message";

vi.mock("@/features/auth/logic/display-name-actions", () => ({
  loadDisplayName: vi.fn(async () => ({ ok: true, name: "保存済み" })),
  saveDisplayName: vi.fn(),
}));

// InviteCodeDialog（コンテナ）の配線テスト。表示は
// templates/invite-code-dialog-view に分離済みで、ここでは joinRoom・
// 遷移・toast・キャンセル時の /home 復帰の配線を検証する。
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const PUSH = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: PUSH }),
}));

const JOIN_ROOM = vi.fn();
vi.mock("../logic/actions", () => ({
  joinRoom: (...args: unknown[]) => JOIN_ROOM(...args),
}));

const notifyMocks = vi.hoisted(() => ({
  rememberDeparture: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/notify", () => ({
  notify: { error: notifyMocks.error },
}));
const toast = vi.hoisted(() =>
  Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
);
vi.mock("sonner", () => ({ toast }));
vi.mock("../logic/lifecycle-notify", () => ({
  lifecycleNotify: {
    rememberDeparture: notifyMocks.rememberDeparture,
  },
}));

import { readLastRoom } from "@/lib/room-client/last-room-storage";
import { InviteCodeDialog } from "./invite-code-dialog";

function renderDialog() {
  return render(
    <InviteCodeDialog
      currentUserId="11111111-1111-4111-8111-111111111111"
      inviteCode="ABC234"
      hostName="田中太郎"
      roomName={null}
    />,
  );
}

describe("InviteCodeDialog", () => {
  beforeEach(() => {
    localStorage.clear();
    PUSH.mockReset();
    JOIN_ROOM.mockReset();
    toast.mockReset();
    toast.success.mockReset();
    notifyMocks.error.mockReset();
  });

  it("招待コードとホスト名付きタイトルで Dialog が開く", () => {
    renderDialog();
    expect(JOIN_ROOM).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("ABC234")).toBeInTheDocument();
    expect(
      screen.getByText("田中太郎 さんが作成したルームに参加しますか？"),
    ).toBeInTheDocument();
  });

  it("「参加する」確定で start へ遷移し、参加できたことは画面が移ることで伝える（通知は出さない）", async () => {
    const user = userEvent.setup();
    JOIN_ROOM.mockResolvedValueOnce({
      ok: true,
      roomId: "123e4567-e89b-42d3-a456-426614174000",
    });
    renderDialog();
    await user.click(screen.getByTestId("invite-join-action"));
    await waitFor(() => {
      expect(readLastRoom("11111111-1111-4111-8111-111111111111")).toBe(
        "123e4567-e89b-42d3-a456-426614174000",
      );
      expect(PUSH).toHaveBeenCalledWith(
        "/rooms/123e4567-e89b-42d3-a456-426614174000/start",
      );
    });
    expect(toast).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    const formData = JOIN_ROOM.mock.calls[0]?.[0] as FormData | undefined;
    expect(formData?.get("code")).toBe("ABC234");
  });

  it("参加失敗時は error toast を出し遷移しない", async () => {
    const user = userEvent.setup();
    JOIN_ROOM.mockResolvedValueOnce({
      ok: false,
      error:
        "参加できるルームが見つかりません。ルームが終了したか、招待コードが無効な可能性があります。招待元に確認してください。",
    });
    renderDialog();
    await user.click(screen.getByTestId("invite-join-action"));
    await waitFor(() => {
      expect(notifyMocks.error).toHaveBeenCalledWith(
        "参加できるルームが見つかりません。ルームが終了したか、招待コードが無効な可能性があります。招待元に確認してください。",
      );
    });
    expect(PUSH).not.toHaveBeenCalled();
  });

  it("招待の参加決定後は退出確認なしで移動し、元ルームの通知を引き継ぐ", async () => {
    JOIN_ROOM.mockResolvedValueOnce({
      ok: true,
      roomId: "123e4567-e89b-42d3-a456-426614174000",
      operationId: "move",
      exitedRoomNames: ["元の相談"],
    });
    renderDialog();
    await userEvent.click(screen.getByTestId("invite-join-action"));
    await waitFor(() =>
      expect(PUSH).toHaveBeenCalledWith(
        "/rooms/123e4567-e89b-42d3-a456-426614174000/start",
      ),
    );
    expect(notifyMocks.rememberDeparture).toHaveBeenCalledWith(
      "123e4567-e89b-42d3-a456-426614174000",
      "move",
      ["元の相談"],
    );
    expect(toast).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "退出して参加する" }),
    ).not.toBeInTheDocument();
  });

  it("認証の残り時間不足なら招待コードを保持して再ログイン案内を表示する", async () => {
    JOIN_ROOM.mockResolvedValueOnce({
      ok: false,
      reason: "reauth_required",
      error: "ログインし直してください",
    });
    renderDialog();
    await userEvent.click(screen.getByTestId("invite-join-action"));
    expect(
      await screen.findByRole("button", { name: "Googleでログインして続ける" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/招待コード ABC234/)).toBeInTheDocument();
    expect(JOIN_ROOM).toHaveBeenCalledOnce();
    expect(PUSH).not.toHaveBeenCalled();
  });

  it("「キャンセル」クリックで参加せず /home へ戻る", async () => {
    const user = userEvent.setup();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { href: "" },
      writable: true,
      configurable: true,
    });
    renderDialog();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(window.location.href).toBe("/home");
    expect(JOIN_ROOM).not.toHaveBeenCalled();
    Object.defineProperty(window, "location", {
      value: originalLocation,
      configurable: true,
    });
  });
});

it("共通表示名が未設定でも表示名の設定を要求せず招待に参加する", async () => {
  vi.mocked(loadDisplayName).mockResolvedValueOnce({ ok: true, name: null });
  JOIN_ROOM.mockResolvedValueOnce({
    ok: true,
    roomId: "123e4567-e89b-42d3-a456-426614174000",
  });
  renderDialog();
  await userEvent.click(screen.getByTestId("invite-join-action"));
  await waitFor(() => expect(JOIN_ROOM).toHaveBeenCalledOnce());
  expect(loadDisplayName).not.toHaveBeenCalled();
});

it("本人確認不可ではActionの説明を通知しGoogle再認証へ進まない", async () => {
  PUSH.mockClear();
  notifyMocks.error.mockClear();
  const user = userEvent.setup();
  renderDialog();
  const error = GUEST_IDENTITY_UNAVAILABLE_ACTION_MESSAGE;
  JOIN_ROOM.mockResolvedValueOnce({
    ok: false,
    reason: "identity_unavailable",
    error,
  });
  await user.click(screen.getByTestId("invite-join-action"));
  await waitFor(() => expect(notifyMocks.error).toHaveBeenCalledWith(error));
  expect(
    screen.queryByRole("button", { name: "Googleでログインして続ける" }),
  ).not.toBeInTheDocument();
  expect(PUSH).not.toHaveBeenCalled();
});

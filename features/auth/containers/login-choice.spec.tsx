import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import appJa from "@/messages/ja/app.json";
import { guestIdentityFailure } from "../logic/guest-identity-copy";
import { LoginChoice } from "./login-choice";

const { label: guestNameLabel, submit: guestIdentitySubmitLabel } =
  appJa.guestName;

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  prepare: vi.fn(),
  capture: vi.fn(),
}));
vi.mock("@/lib/analytics/capture-event", () => ({
  captureAnalyticsEvent: mocks.capture,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock("../logic/guest-identity-actions", () => ({
  prepareGuestIdentity: mocks.prepare,
}));

async function renderChoice() {
  render(
    <LoginChoice
      next="/home"
      isConfigured
      showDevAuth={false}
      googleAction={async () => {}}
      passwordAction={async () => ({})}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "ゲストではじめる" }));
  fireEvent.change(screen.getByRole("textbox", { name: guestNameLabel }), {
    target: { value: "はな" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: guestIdentitySubmitLabel }),
  );
}

beforeEach(() => vi.resetAllMocks());

describe("ログイン方法の選択", () => {
  it("ゲスト開始で名前はなを送信すると本人情報を準備し、成功後nextの/homeへ置き換え遷移する", async () => {
    const pending = Promise.withResolvers<{
      ok: true;
      principal: { kind: "guest"; userId: string };
      reused: boolean;
    }>();
    mocks.prepare.mockReturnValue(pending.promise);
    await renderChoice();
    expect(mocks.prepare).toHaveBeenCalledExactlyOnceWith({ name: "はな" });
    expect(mocks.replace).not.toHaveBeenCalled();
    pending.resolve({
      ok: true,
      principal: {
        kind: "guest",
        userId: "11111111-1111-4111-8111-111111111111",
      },
      reused: false,
    });
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/home"),
    );
  });

  it("ゲスト名はなの登録が失敗するとalertにエラーを表示し、遷移せず入力を保持する", async () => {
    mocks.prepare.mockResolvedValue({ ok: false, error: guestIdentityFailure });
    await renderChoice();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      guestIdentityFailure,
    );
    expect(mocks.prepare).toHaveBeenCalledExactlyOnceWith({ name: "はな" });
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: guestNameLabel })).toHaveValue(
      "はな",
    );
  });
});

it.each(["失敗応答", "例外"])(
  "ゲスト名送信中は戻るを無効にし、%s後は再び有効にする",
  async (failure) => {
    const pending = Promise.withResolvers<{ ok: false; error: string }>();
    mocks.prepare.mockReturnValue(pending.promise);
    await renderChoice();
    const back = screen.getByRole("button", { name: "戻る" });
    expect(back).toBeDisabled();
    fireEvent.click(back);
    expect(
      screen.getByRole("textbox", { name: guestNameLabel }),
    ).toBeInTheDocument();
    await act(async () => {
      if (failure === "例外") pending.reject(new Error("network"));
      else pending.resolve({ ok: false, error: guestIdentityFailure });
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      guestIdentityFailure,
    );
    expect(back).toBeEnabled();
    expect(mocks.replace).not.toHaveBeenCalled();
  },
);

describe("ログインの計測", () => {
  it("どの入り方を押したかと、ゲストで入れたかを種類名だけで数える（名前は送らない）", async () => {
    mocks.prepare.mockResolvedValue({
      ok: true,
      principal: {
        kind: "guest",
        userId: "11111111-1111-4111-8111-111111111111",
      },
      reused: false,
    });
    await renderChoice();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
    expect(mocks.capture.mock.calls).toEqual([
      ["login_method_chosen", { method: "guest" }],
      ["login_completed", { method: "guest" }],
    ]);
    expect(JSON.stringify(mocks.capture.mock.calls)).not.toContain("はな");
  });

  it("Google を押したことを数える", () => {
    render(
      <LoginChoice
        next="/home"
        isConfigured
        showDevAuth={false}
        googleAction={async () => {}}
        passwordAction={async () => ({})}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Google/ }));
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith(
      "login_method_chosen",
      { method: "google" },
    );
  });

  it("ログインに失敗して戻ってきたら、失敗を 1 度だけ数える", () => {
    render(
      <LoginChoice
        next="/home"
        isConfigured
        showDevAuth={false}
        error="うまくいきませんでした"
        googleAction={async () => {}}
        passwordAction={async () => ({})}
      />,
    );
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("login_failed", {});
  });
});

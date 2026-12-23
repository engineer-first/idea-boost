import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import appEn from "@/messages/en/app.json";
import appJa from "@/messages/ja/app.json";
import { InviteUrlActions } from "./invite-url-actions";

const language = vi.hoisted(() => ({ value: "ja" as "ja" | "en" }));
vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => language.value,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: language.value,
        messages: { app: language.value === "en" ? appEn : appJa },
        namespace: namespace as never,
      }),
  };
});

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const url = "https://idea-flow.example/invite/ABC234";
const originalShare = Object.getOwnPropertyDescriptor(navigator, "share");
function stubShare(share: unknown) {
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: share,
  });
}
afterEach(() => {
  language.value = "ja";
  if (originalShare) Object.defineProperty(navigator, "share", originalShare);
  else Reflect.deleteProperty(navigator, "share");
  vi.restoreAllMocks();
});

describe("InviteUrlActions", () => {
  it.each([
    { locale: "ja", visible: "リンクをコピー", name: "招待リンクをコピー" },
    { locale: "en", visible: "Copy link", name: "Copy link to invitation" },
  ] as const)(
    "$locale の表示で、コピーのボタンの名前に見えている「$visible」を含める",
    ({ locale, visible, name }) => {
      language.value = locale;
      render(<InviteUrlActions value={url} />);
      const button = screen.getByText(visible).closest("button");
      // 見えている文字で音声操作できるようにする（WCAG 2.5.3）。
      expect(name).toContain(visible);
      expect(button).toHaveAccessibleName(name);
      // ヒントが名前と違う文だと、同じ意味の説明が続けて読まれる。
      expect(button).not.toHaveAttribute("aria-description");
    },
  );

  it("クリックしたときだけURL単独のpayloadを共有し、送信完了とは表示しない", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubShare(share);
    render(<InviteUrlActions value={url} />);
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "招待リンクを共有" }));
    expect(share).toHaveBeenCalledExactlyOnceWith({ url });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "招待リンクを共有" }),
      ).toBeEnabled(),
    );
    expect(
      screen.queryByText(
        "共有できませんでした。リンクをコピーして送ってください。",
      ),
    ).not.toBeInTheDocument();
    // 共有シートを使ったことだけを数え、URL は送らない。
    expect(captureAnalyticsEvent).toHaveBeenCalledExactlyOnceWith(
      "invite_shared",
      { via: "share" },
    );
  });

  it("非対応でもURL全体をコピーでき、手動コピー欄は表示しない", async () => {
    stubShare(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<InviteUrlActions value={url} />);
    expect(
      screen.queryByRole("button", { name: "招待リンクを共有" }),
    ).not.toBeInTheDocument();
    await act(async () =>
      fireEvent.click(
        screen.getByRole("button", { name: "招待リンクをコピー" }),
      ),
    );
    expect(writeText).toHaveBeenCalledWith(url);
    expect(screen.queryByText("URLを手動でコピー")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("キャンセルは中立で、再共有できる", async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("cancel", "AbortError"))
      .mockResolvedValue(undefined);
    stubShare(share);
    render(<InviteUrlActions value={url} />);
    fireEvent.click(screen.getByRole("button", { name: "招待リンクを共有" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "招待リンクを共有" }),
      ).toBeEnabled(),
    );
    expect(
      screen.queryByText(
        "共有できませんでした。リンクをコピーして送ってください。",
      ),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "招待リンクを共有" }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
  });

  it.each(["NotAllowedError", "DataError", "TypeError"])(
    "%s失敗後もコピーでき、成功表示を出さない",
    async (name) => {
      stubShare(vi.fn().mockRejectedValue(new DOMException("failure", name)));
      render(<InviteUrlActions value={url} />);
      fireEvent.click(screen.getByRole("button", { name: "招待リンクを共有" }));
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "招待リンクを共有" }),
        ).toHaveAttribute("data-share-state", "error"),
      );
      expect(
        screen.getByText(
          "共有できませんでした。リンクをコピーして送ってください。",
        ),
      ).toHaveClass("sr-only");
      expect(
        screen.getByRole("button", { name: "招待リンクをコピー" }),
      ).toBeEnabled();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.queryByText("共有しました")).not.toBeInTheDocument();
    },
  );

  it("共有待ちの連打を抑制する", async () => {
    let resolve!: () => void;
    const share = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    stubShare(share);
    render(<InviteUrlActions value={url} />);
    const button = screen.getByRole("button", { name: "招待リンクを共有" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(share).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => resolve());
    expect(button).toBeEnabled();
  });

  it("ルーム変更後に前ルームの共有失敗を表示しない", async () => {
    let reject!: (error: Error) => void;
    stubShare(
      vi.fn(
        () =>
          new Promise<void>((_, fail) => {
            reject = fail;
          }),
      ),
    );
    const { rerender } = render(<InviteUrlActions value={url} />);
    fireEvent.click(screen.getByRole("button", { name: "招待リンクを共有" }));
    rerender(
      <InviteUrlActions value="https://idea-flow.example/invite/NEW234" />,
    );
    await act(async () => reject(new Error("failure")));
    expect(
      screen.queryByText(
        "共有できませんでした。リンクをコピーして送ってください。",
      ),
    ).not.toBeInTheDocument();
    const copy = screen.getByRole("button", { name: "招待リンクをコピー" });
    expect(copy).toHaveTextContent("リンクをコピー");
    expect(copy).not.toHaveAttribute("data-copy-state", "error");
  });
  it("共有の文言を固定し、失敗アイコンは2秒で戻す", async () => {
    vi.useFakeTimers();
    try {
      stubShare(vi.fn().mockRejectedValue(new Error("failure")));
      const { unmount } = render(<InviteUrlActions value={url} />);
      const share = screen.getByRole("button", { name: "招待リンクを共有" });
      await act(async () => fireEvent.click(share));
      expect(share).toHaveTextContent("共有");
      expect(share).toHaveAttribute("data-share-state", "error");
      act(() => vi.advanceTimersByTime(1999));
      expect(share).toHaveAttribute("data-share-state", "error");
      act(() => vi.advanceTimersByTime(1));
      expect(share).toHaveAttribute("data-share-state", "idle");
      await act(async () => fireEvent.click(share));
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("招待文を渡すと「リンクをコピー」が招待文をコピーし、別の「招待文をコピー」は出さない", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubShare(share);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const message = `Idea Boost のルームに招待します。\n参加リンク: ${url}\n招待コード: ABC234`;
    render(<InviteUrlActions value={url} message={message} />);
    expect(
      screen.queryByRole("button", { name: "招待文をコピー" }),
    ).not.toBeInTheDocument();
    const button = screen.getByRole("button", { name: "招待リンクをコピー" });
    expect(button).toHaveTextContent("リンクをコピー");
    await act(async () => fireEvent.click(button));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(message);
    // 招待文ごとのコピーも、招待リンクのコピーとして数える。
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("invite_shared", {
      via: "link",
    });
    // 端末の共有メニューへはURLだけを渡す。
    fireEvent.click(screen.getByRole("button", { name: "招待リンクを共有" }));
    expect(share).toHaveBeenCalledExactlyOnceWith({ url });
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShareCardPng } from "../logic/share-card-png";
import { RoomOutcomeView } from "./room-outcome-view";

vi.mock("../logic/outcome-png", () => ({ createOutcomePng: vi.fn() }));
vi.mock("../logic/share-card-png", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../logic/share-card-png")>()),
  createShareCardPng: vi.fn(),
}));

const createShareCardPngMock = vi.mocked(createShareCardPng);

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

const outcome = {
  issue: "空きコマに仲間が見つからない",
  hmw: "どうすれば空きコマに仲間と出会えるだろう？",
  idea: "空きコマ勉強マッチ",
};

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  captureAnalyticsEvent.mockClear();
  createShareCardPngMock.mockReset();
  createShareCardPngMock.mockImplementation(
    async () => new Blob(["png"], { type: "image/png" }),
  );
  URL.createObjectURL = vi.fn(() => "blob:share-card.png");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

function openDialog() {
  render(<RoomOutcomeView outcome={outcome} connected />);
  fireEvent.click(screen.getByRole("button", { name: "SNS・チャットで共有" }));
  return screen.getByRole("dialog", { name: "共有カードを作る" });
}

describe("共有カード", () => {
  it("開いた直後はどの項目も選ばれず、ルームの中身を載せないカードを作る", async () => {
    const dialog = openDialog();

    for (const name of ["採用したアイデア", "決定した問い", "決定した課題"]) {
      expect(
        screen.getByRole("checkbox", { name }),
        `${name} は既定で外れている`,
      ).not.toBeChecked();
    }
    await waitFor(() => expect(createShareCardPngMock).toHaveBeenCalled());
    expect(createShareCardPngMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ entries: [] }),
    );
    expect(dialog).not.toHaveTextContent(outcome.idea);
    expect(
      await screen.findByRole("img", { name: "共有カードのプレビュー" }),
    ).toHaveAttribute("src", "blob:share-card.png");
  });

  it("項目を選んで閉じ、開き直すと、どの項目も外れた状態に戻る", async () => {
    openDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "採用したアイデア" }));
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "SNS・チャットで共有" }),
    );

    expect(
      screen.getByRole("checkbox", { name: "採用したアイデア" }),
    ).not.toBeChecked();
  });

  it.each([
    [
      "Esc",
      () =>
        fireEvent.keyDown(document.activeElement ?? document.body, {
          key: "Escape",
        }),
    ],
    [
      "×",
      () => fireEvent.click(screen.getByRole("button", { name: "閉じる" })),
    ],
  ] as const)(
    "%s で閉じると、フォーカスが「SNS・チャットで共有」に戻る",
    async (_label, close) => {
      render(<RoomOutcomeView outcome={outcome} connected />);
      const trigger = screen.getByRole("button", {
        name: "SNS・チャットで共有",
      });
      trigger.focus();
      fireEvent.click(trigger);
      await screen.findByRole("dialog", { name: "共有カードを作る" });
      await waitFor(() => expect(trigger).not.toHaveFocus());

      close();

      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      await waitFor(() => expect(trigger).toHaveFocus());
    },
  );

  it("選んだ項目だけを、アイデア・問い・課題の順にカードへ載せる", async () => {
    openDialog();

    fireEvent.click(screen.getByRole("checkbox", { name: "決定した課題" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "採用したアイデア" }));

    await waitFor(() =>
      expect(createShareCardPngMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          entries: [
            { label: "採用したアイデア", text: outcome.idea },
            { label: "決定した課題", text: outcome.issue },
          ],
        }),
      ),
    );
  });

  it("投稿文はルームの中身を含まず、LP への ?ref=card 付きリンクを含む", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    openDialog();
    fireEvent.click(screen.getByRole("checkbox", { name: "採用したアイデア" }));

    fireEvent.click(screen.getByRole("button", { name: "投稿文をコピー" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
    const text = writeText.mock.calls[0][0] as string;
    expect(text).toContain(`${window.location.origin}/?ref=card`);
    expect(text).not.toContain(outcome.idea);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "コピーしました",
    );
  });

  it("画像を保存すると、選んだ項目で作ったカードをダウンロードする", async () => {
    createShareCardPngMock.mockImplementation(
      async (content) =>
        new Blob([JSON.stringify(content.entries)], { type: "image/png" }),
    );
    const blobs = new Map<string, Blob>();
    URL.createObjectURL = vi.fn((blob: Blob) => {
      const url = `blob:${blobs.size}`;
      blobs.set(url, blob);
      return url;
    });
    let downloaded: { filename: string; href: string } | null = null;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloaded = { filename: this.download, href: this.href };
      });
    try {
      openDialog();
      fireEvent.click(screen.getByRole("checkbox", { name: "決定した問い" }));
      const save = screen.getByRole("button", { name: "画像を保存" });
      await waitFor(() =>
        expect(save).toHaveAttribute("aria-disabled", "false"),
      );

      fireEvent.click(save);

      const result = downloaded as { filename: string; href: string } | null;
      expect(result?.filename).toMatch(
        /^idea-boost-share-\d{4}-\d{2}-\d{2}\.png$/,
      );
      const blob = blobs.get(result?.href ?? "");
      expect(await blob?.text()).toBe(
        JSON.stringify([{ label: "決定した問い", text: outcome.hmw }]),
      );
      expect(captureAnalyticsEvent).toHaveBeenCalledWith("outcome_shared", {
        via: "image",
      });
    } finally {
      click.mockRestore();
    }
  });

  it("画像を共有できる端末では、カード画像と投稿文を共有シートへ渡す", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: share,
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: vi.fn(() => true),
    });
    openDialog();

    const shareButton = await screen.findByRole("button", { name: "共有する" });
    await waitFor(() =>
      expect(shareButton).toHaveAttribute("aria-disabled", "false"),
    );
    fireEvent.click(shareButton);

    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    const data = share.mock.calls[0][0] as ShareData;
    expect(data.files?.[0]).toBeInstanceOf(File);
    expect(data.files?.[0].type).toBe("image/png");
    expect(data.text).toContain("?ref=card");
    await waitFor(() =>
      expect(captureAnalyticsEvent).toHaveBeenCalledWith("outcome_shared", {
        via: "share",
      }),
    );
  });

  it("カードを作れなかったら失敗を伝えて保存を押せなくし、項目を選び直すと作り直す", async () => {
    createShareCardPngMock.mockRejectedValueOnce(new Error("canvas"));
    openDialog();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "画像を作れませんでした",
    );
    expect(screen.getByRole("button", { name: "画像を保存" })).toBeDisabled();

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    fireEvent.click(screen.getByRole("button", { name: "投稿文をコピー" }));
    await screen.findByText("投稿文をコピーしました。");
    expect(
      screen.getByRole("button", { name: "画像を保存" }),
      "ほかの操作の後も作れなかった画像は保存できない",
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox", { name: "採用したアイデア" }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "画像を保存" }),
      ).toHaveAttribute("aria-disabled", "false"),
    );
    expect(screen.getByRole("button", { name: "画像を保存" })).toBeEnabled();
  });

  it("画像を共有できない端末では共有ボタンを出さない", () => {
    openDialog();

    expect(
      screen.queryByRole("button", { name: "共有する" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "画像を保存" }),
    ).toBeInTheDocument();
  });
});

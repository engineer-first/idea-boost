import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecidedCardShow } from "./decided-card-show";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

// jsdom は Canvas を描けないので、画像を作る所だけ差し替える。
const image = vi.hoisted(() => ({
  createDecidedCardPng: vi.fn(),
  paintDecidedCard: vi.fn(),
}));
vi.mock("../logic/decided-card-image", async (original) => ({
  ...(await original<typeof import("../logic/decided-card-image")>()),
  ...image,
}));

const NOTES = [
  { id: "a", color: "#FFE86D", decided: false },
  { id: "b", color: "#86B4F9", decided: true },
  { id: "c", color: "#FDC8CE", decided: false },
];

function stubMedia(matching: string) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes(matching),
  }));
}

async function setup() {
  const onDone = vi.fn();
  await act(async () => {
    render(
      <DecidedCardShow
        idea="先輩の失敗メモを集めた入学ガイド"
        theme="新入生が迷わない仕組み"
        memberCount={4}
        notes={NOTES}
        onDone={onDone}
      />,
    );
  });
  // 画像は次の拍で作り始める。
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return { onDone };
}

beforeEach(() => {
  captureAnalyticsEvent.mockReset();
  image.paintDecidedCard.mockReset().mockResolvedValue(undefined);
  image.createDecidedCardPng
    .mockReset()
    .mockResolvedValue(new Blob(["png"], { type: "image/png" }));
});
afterEach(() => vi.unstubAllGlobals());

describe("DecidedCardShow", () => {
  it("付箋が集まるとパックになり、押すと開いてカードが出る", async () => {
    stubMedia("none");
    const { onDone } = await setup();
    const pack = await screen.findByRole("button", { name: /カードを開ける$/ });
    // 音声操作で、見えている文字を言って押せるようにする（WCAG 2.5.3）。
    expect(pack).not.toHaveAttribute("aria-label");
    expect(pack).toHaveAccessibleName(/^Idea Boost\s*カードを開ける$/);
    fireEvent.click(pack);
    expect(await screen.findByRole("button", { name: "次へ" })).toHaveFocus();
    expect(
      screen.getByRole("img", {
        name: "決まったアイデアのカード：先輩の失敗メモを集めた入学ガイド",
      }),
    ).toBeInTheDocument();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("decided_card_opened", {
      via: "tear",
    });
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("スキップと Escape で飛ばせ、開いたことは 1 度だけ数える", async () => {
    stubMedia("none");
    const { onDone } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "スキップ" }));
    expect(
      screen.queryByRole("button", { name: /カードを開ける$/ }),
    ).toBeNull();
    expect(captureAnalyticsEvent.mock.calls).toEqual([
      ["decided_card_opened", { via: "skip" }],
    ]);
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("動きを減らす設定では、最初からカードとシェアだけを出す", async () => {
    stubMedia("prefers-reduced-motion");
    await setup();
    expect(screen.queryByRole("button", { name: "スキップ" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "画像を保存" }),
    ).toBeInTheDocument();
    // 続けて Enter を押しても、投稿の画面を開かずに先へ進む。
    expect(screen.getByRole("button", { name: "次へ" })).toHaveFocus();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("decided_card_opened", {
      via: "reduced",
    });
  });

  it("カードへ渡す中身は、アイデア・テーマ・人数・枚数・日付と付箋の色だけにする", async () => {
    stubMedia("prefers-reduced-motion");
    await setup();
    expect(image.createDecidedCardPng).toHaveBeenCalledWith(
      {
        idea: "先輩の失敗メモを集めた入学ガイド",
        theme: "新入生が迷わない仕組み",
        meta: [
          "4人",
          "付箋3枚",
          expect.stringMatching(/^\d{4}\.\d{2}\.\d{2}$/),
        ],
        color: "#86B4F9",
        stamp: "決定",
      },
      "landscape",
    );
  });

  it("X で投稿は、画像をコピーしてから文とリンク入りの投稿画面を開く", async () => {
    stubMedia("prefers-reduced-motion");
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("ClipboardItem", class {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write },
    });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    await setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Xで投稿" }));
    });
    expect(write).toHaveBeenCalledOnce();
    const url = new URL(String(open.mock.calls[0]?.[0]));
    expect(url.hostname).toBe("x.com");
    expect(url.searchParams.get("url")).toContain("https://ideaboost.dev/");
    expect(
      screen.getByText("コピーした画像を、投稿に貼り付けてください"),
    ).toBeInTheDocument();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("decided_card_shared", {
      to: "x",
    });
    open.mockRestore();
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("画像を渡せるスマホでは、共有シートへ画像と文とリンクをまとめて渡す", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { share, canShare: () => true });
    await setup();
    expect(screen.queryByRole("button", { name: "Xで投稿" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "シェア" }));
    });
    const data = share.mock.calls[0]?.[0] as ShareData;
    expect(data.files?.[0]?.type).toBe("image/png");
    expect(data.text).toContain("utm_source=share-sheet");
    Reflect.deleteProperty(navigator, "share");
    Reflect.deleteProperty(navigator, "canShare");
  });
});

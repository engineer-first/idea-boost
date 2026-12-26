import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DecidedCardShow } from "./decided-card-show";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

// jsdom は Canvas を描けないので、画像を作る所だけ差し替える。
const image = vi.hoisted(() => ({
  createCardSetPng: vi.fn(),
  paintDecidedCard: vi.fn(),
  paintCertificate: vi.fn(),
}));
vi.mock("../logic/decided-card-image", async (original) => ({
  ...(await original<typeof import("../logic/decided-card-image")>()),
  paintDecidedCard: image.paintDecidedCard,
}));
vi.mock("../logic/certificate-image", async (original) => ({
  ...(await original<typeof import("../logic/certificate-image")>()),
  paintCertificate: image.paintCertificate,
}));
vi.mock("../logic/card-set-image", async (original) => ({
  ...(await original<typeof import("../logic/card-set-image")>()),
  createCardSetPng: image.createCardSetPng,
}));

const CERTIFICATE_PNG = new Blob(["certificate"], { type: "image/png" });
const WITH_IDEA_PNG = new Blob(["with-idea"], { type: "image/png" });
const IDEA = "先輩の失敗メモを集めた入学ガイド";
const THEME = "新入生が迷わない仕組み";

/** 次の拍で始まる画像づくりを待つ。 */
const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 0)));

async function chooseWithIdea() {
  fireEvent.click(screen.getByRole("radio", { name: "アイデアも一緒に" }));
  await settle();
}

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
        idea={IDEA}
        theme={THEME}
        memberCount={4}
        notes={NOTES}
        onDone={onDone}
      />,
    );
  });
  await settle();
  return { onDone };
}

beforeEach(() => {
  captureAnalyticsEvent.mockReset();
  image.paintDecidedCard.mockReset().mockResolvedValue(undefined);
  image.paintCertificate.mockReset().mockResolvedValue(undefined);
  image.createCardSetPng
    .mockReset()
    .mockImplementation(async ({ idea }: { idea: unknown }) =>
      idea === null ? CERTIFICATE_PNG : WITH_IDEA_PNG,
    );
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
    const next = await screen.findByRole("button", { name: "次へ" });
    // ボタンが出た後の effect でフォーカスが移るので、移るまで待つ。
    await waitFor(() => expect(next).toHaveFocus());
    expect(
      screen.getByRole("img", { name: "アイデア出しをやりきった証明書" }),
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

  it("最初は証明書だけを見せ、画像にもアイデア・テーマを渡さない", async () => {
    stubMedia("prefers-reduced-motion");
    await setup();
    expect(screen.getByRole("radio", { name: "証明書だけ" })).toBeChecked();
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(image.createCardSetPng.mock.calls).toEqual([
      [
        {
          certificate: {
            label: "アイデア出し",
            title: "やりきった！",
            kind: "証明書",
            meta: [
              "4人",
              "付箋3枚",
              expect.stringMatching(/^\d{4}\.\d{2}\.\d{2}$/),
            ],
            noteColors: ["#FFE86D", "#86B4F9", "#FDC8CE"],
          },
          idea: null,
        },
        "landscape",
      ],
    ]);
    const shown = screen.getByTestId("decided-card-show").outerHTML;
    for (const secret of [IDEA, THEME]) expect(shown).not.toContain(secret);
  });

  it("アイデアも一緒にを選ぶとアイデアのカードも見せ、証明書だけに戻すとしまう", async () => {
    stubMedia("prefers-reduced-motion");
    await setup();
    await chooseWithIdea();
    expect(
      screen.getByRole("img", { name: `決まったアイデアのカード：${IDEA}` }),
    ).toBeInTheDocument();
    expect(image.createCardSetPng).toHaveBeenLastCalledWith(
      {
        certificate: expect.objectContaining({ kind: "証明書" }),
        idea: {
          idea: IDEA,
          theme: THEME,
          meta: [
            "4人",
            "付箋3枚",
            expect.stringMatching(/^\d{4}\.\d{2}\.\d{2}$/),
          ],
          color: "#86B4F9",
          stamp: "決定",
        },
      },
      "landscape",
    );
    fireEvent.click(screen.getByRole("radio", { name: "証明書だけ" }));
    expect(screen.getAllByRole("img")).toHaveLength(1);
    // 作った画像は使い回す。
    await settle();
    expect(image.createCardSetPng).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["証明書だけ", false, CERTIFICATE_PNG, "certificate"],
    ["アイデアも一緒に", true, WITH_IDEA_PNG, "with-idea"],
  ])(
    "%s を選ぶと、コピー・保存・X のどれでもその画像だけが出る",
    async (_, withIdea, expected, cards) => {
      stubMedia("prefers-reduced-motion");
      const written: Blob[] = [];
      vi.stubGlobal(
        "ClipboardItem",
        class {
          constructor(items: Record<string, Blob>) {
            written.push(items["image/png"]);
          }
        },
      );
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { write: vi.fn().mockResolvedValue(undefined) },
      });
      const saved = vi.fn((_: Blob) => "blob:card");
      URL.createObjectURL = saved as typeof URL.createObjectURL;
      URL.revokeObjectURL = vi.fn();
      const anchor = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      await setup();
      if (withIdea) await chooseWithIdea();
      for (const name of ["画像をコピー", "画像を保存", "Xで投稿"])
        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name }));
        });
      expect(written).toEqual([expected, expected]);
      expect(written.every((blob) => blob === expected)).toBe(true);
      expect(saved.mock.calls[0]?.[0]).toBe(expected);
      // 投稿文とリンクには、どちらを選んでもアイデアの中身を入れない。
      const url = new URL(String(open.mock.calls[0]?.[0]));
      expect(Object.fromEntries(url.searchParams)).toEqual({
        text: "アイデアが決まりました！",
        url: "https://ideaboost.dev/?utm_source=x&utm_medium=social&utm_campaign=decided-card",
      });
      for (const to of ["copy", "save", "x"])
        expect(captureAnalyticsEvent).toHaveBeenCalledWith(
          "decided_card_shared",
          { to, cards },
        );
      anchor.mockRestore();
      open.mockRestore();
      Reflect.deleteProperty(navigator, "clipboard");
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    },
  );

  it("選び直した直後に押しても、前に選んでいた画像を出さない", async () => {
    stubMedia("prefers-reduced-motion");
    await setup();
    const saved = vi.fn((_: Blob) => "blob:card");
    URL.createObjectURL = saved as typeof URL.createObjectURL;
    fireEvent.click(screen.getByRole("radio", { name: "アイデアも一緒に" }));
    fireEvent.click(screen.getByRole("button", { name: "画像を保存" }));
    expect(saved).not.toHaveBeenCalled();
    Reflect.deleteProperty(URL, "createObjectURL");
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
      cards: "certificate",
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
    expect(data.files).toHaveLength(1);
    expect(data.files?.[0]?.type).toBe("image/png");
    expect(data.files?.[0]?.size).toBe(CERTIFICATE_PNG.size);
    expect(data.text).toBe(
      "アイデアが決まりました！\nhttps://ideaboost.dev/?utm_source=share-sheet&utm_medium=social&utm_campaign=decided-card",
    );
    expect(Object.keys(data).sort()).toEqual(["files", "text"]);
    await chooseWithIdea();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "シェア" }));
    });
    expect(
      (share.mock.calls[1]?.[0] as ShareData | undefined)?.files?.[0]?.size,
    ).toBe(WITH_IDEA_PNG.size);
    Reflect.deleteProperty(navigator, "share");
    Reflect.deleteProperty(navigator, "canShare");
  });
});

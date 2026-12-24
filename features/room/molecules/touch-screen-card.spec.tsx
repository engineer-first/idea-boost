// 触れる画面案を使ってみる・直す。見ている画面と選択は手元だけに残り、直した文と並びだけを送る。
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import { applyTouchOps } from "@/contracts/touch-screen-ops";
import app from "@/messages/ja/app.json";
import {
  TOUCH_WRITE_DELAY_MS,
  useTouchScreens,
} from "../logic/use-touch-screens";
import {
  TouchScreenCard,
  type TouchScreenCardProps,
} from "./touch-screen-card";

const cardId = "61111111-1111-4111-8111-111111111111";
let sent: ClientMessage[] = [];
let receive: (message: unknown) => void;
let extras: Partial<TouchScreenCardProps> = {};
function Board({ connected = true }: { connected?: boolean }) {
  const screens = useTouchScreens({
    connected,
    send: (message) => {
      sent.push(message);
      return true;
    },
  });
  receive = (message) =>
    act(() => void screens.applyMessage(message as ServerMessage));
  const controls = screens.controlsOf(cardId);
  return controls ? (
    <TouchScreenCard controls={controls} disabled={!connected} {...extras} />
  ) : null;
}
const board = (connected = true) => (
  <NextIntlClientProvider locale="ja" messages={{ app }}>
    <Board connected={connected} />
  </NextIntlClientProvider>
);
function open(touchWritings: unknown[] = []) {
  const view = render(board());
  receive({
    type: "snapshot",
    touchScreens: [{ cardId, revision: 0, pages: touchPagesFixture() }],
    touchWritings,
  });
  return view;
}
const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const box = (name: string | RegExp) => screen.getByRole("textbox", { name });
const edits = () =>
  sent.flatMap((message) =>
    message.type === "touch-screen:edit" ? message.ops : [],
  );
/** サーバーが、送った操作を全部受けて配る。 */
const confirm = () => {
  let pages = touchPagesFixture();
  let revision = 0;
  for (const message of [...sent]) {
    if (message.type !== "touch-screen:edit") continue;
    pages = applyTouchOps(pages, message.ops)?.pages ?? pages;
    revision += 1;
    receive({
      type: "touch-screen:updated",
      operationId: message.operationId,
      screen: { cardId, revision, pages },
    });
  }
};
const writings = () =>
  sent.flatMap((message) =>
    message.type === "touch-screen:writing" ? [message.writing] : [],
  );

beforeEach(() => {
  extras = {};
  sent = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe("使ってみる", () => {
  it("選んで進むと、選んだ物が次の画面と最後の画面に出て、何も送らない", () => {
    open();
    click("軽め");
    click("近くの 3 軒を見る");
    expect(screen.getByText("軽め")).toBeInTheDocument();
    click(/定食 こみち/);
    expect(screen.getByText("ここに決まり")).toBeInTheDocument();
    expect(screen.getByText("定食 こみち")).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it("選ばずに最後の画面を見ると、特定の店でなく「選んだ店」と出る", () => {
    open();
    click("決まり");
    expect(screen.getByText("選んだ店")).toBeInTheDocument();
    expect(screen.queryByText(/みなと|こみち|三日月/)).toBeNull();
  });

  it("前の画面へ戻るボタンで、選んだ物が空に戻る", () => {
    open();
    click("軽め");
    click("決まり");
    click("もう一度えらぶ");
    expect(screen.getByRole("button", { name: "軽め" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("選んだ行を消されたら、最後の画面にその名前を残さない", () => {
    open();
    click("お店");
    click(/定食 こみち/);
    const pages = touchPagesFixture();
    const list = pages[1]?.parts[1];
    if (list?.kind === "list") list.rows.splice(1, 1);
    receive({
      type: "touch-screen:updated",
      screen: { cardId, revision: 1, pages },
    });
    expect(screen.queryByText("定食 こみち")).toBeNull();
    expect(screen.getByText("選んだ店")).toBeInTheDocument();
  });
});

describe("直す", () => {
  it("書いている間は知らせ、手を止めると送り、離れると知らせを外して 1 回で元に戻せる", () => {
    open();
    click("直す");
    fireEvent.focus(box("見出し"));
    expect(writings()).toEqual([{ cardId, key: "h1" }]);
    fireEvent.change(box("見出し"), { target: { value: "今の気" } });
    fireEvent.change(box("見出し"), { target: { value: "今の気分" } });
    expect(edits()).toEqual([]);
    act(() => void vi.advanceTimersByTime(TOUCH_WRITE_DELAY_MS));
    expect(edits()).toMatchObject([{ key: "h1", text: "今の気分" }]);
    fireEvent.blur(box("見出し"));
    expect(writings().at(-1)).toBeNull();
    confirm();
    click("元に戻す");
    expect(box("見出し")).toHaveValue("今日の気分は？");
  });

  it("日本語の変換中は送らず、変換を決めてから送る", () => {
    open();
    click("直す");
    fireEvent.focus(box("見出し"));
    fireEvent.compositionStart(box("見出し"));
    fireEvent.change(box("見出し"), { target: { value: "きぶん" } });
    act(() => void vi.advanceTimersByTime(TOUCH_WRITE_DELAY_MS * 2));
    expect(edits()).toEqual([]);
    fireEvent.compositionEnd(box("見出し"));
    act(() => void vi.advanceTimersByTime(TOUCH_WRITE_DELAY_MS));
    expect(edits()).toMatchObject([{ key: "h1", text: "きぶん" }]);
  });

  it("タブの名前も直せる", () => {
    open();
    click("直す");
    fireEvent.focus(box("画面の名前"));
    fireEvent.change(box("画面の名前"), { target: { value: "選ぶ" } });
    fireEvent.blur(box("画面の名前"));
    expect(edits()).toMatchObject([{ key: "s1.title", text: "選ぶ" }]);
  });

  it("ほかの人が書いている文は読めるが書けず、その部品と選択肢は消せない", () => {
    open([{ cardId, key: "c1.o1" }]);
    click("直す");
    const taken = box(/ほかの人が書いています/);
    expect(taken).toHaveValue("がっつり");
    expect(taken).toHaveAttribute("readonly");
    fireEvent.focus(taken);
    expect(writings()).toEqual([]);
    expect(
      screen.getByRole("button", { name: "ほかの人が書いています" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "「がっつり」を消す" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "「軽め」を消す" }),
    ).toBeEnabled();
  });

  it("進むボタンを消すと行き先が無いことが分かり、その場で足せる", () => {
    open();
    click("直す");
    fireEvent.focus(box("ボタンの文字"));
    click("消す");
    expect(screen.getByText("次の画面へ進めません")).toBeInTheDocument();
    click("ボタンを足す");
    expect(screen.queryByText("次の画面へ進めません")).toBeNull();
    expect(edits().map((op) => op.op)).toEqual(["remove", "insert"]);
  });

  it("書いている間に通信が切れ、使ってみるへ移っても書いた文は残り、つながったら送る", () => {
    const view = open();
    click("直す");
    fireEvent.focus(box("見出し"));
    fireEvent.change(box("見出し"), { target: { value: "切れる前の文" } });
    view.rerender(board(false));
    click("使ってみる");
    expect(edits()).toEqual([]);
    expect(screen.getByText("切れる前の文")).toBeInTheDocument();
    receive({
      type: "snapshot",
      touchScreens: [{ cardId, revision: 0, pages: touchPagesFixture() }],
    });
    view.rerender(board(true));
    expect(edits()).toMatchObject([{ key: "h1", text: "切れる前の文" }]);
  });

  it("保存されなかった文は、入れるか戻すかをその場で選べる", () => {
    open();
    click("直す");
    fireEvent.focus(box("見出し"));
    fireEvent.change(box("見出し"), { target: { value: "私の文" } });
    fireEvent.blur(box("見出し"));
    const [message] = sent.filter((item) => item.type === "touch-screen:edit");
    receive({
      type: "error",
      code: "content-conflict",
      message: "",
      operationId: message?.operationId,
    });
    expect(screen.getByRole("status")).toHaveTextContent("保存されていません");
    click("今の文に戻す");
    expect(box("見出し")).toHaveValue("今日の気分は？");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("自分の AI に頼む", () => {
  type Ai = NonNullable<TouchScreenCardProps["ai"]>;
  const ai = (over: Partial<Ai> = {}): Ai => ({
    pending: [],
    last: null,
    url: null,
    ask: vi.fn(() => true),
    ...over,
  });
  /** 頼む前から答えまでの、依頼の移り変わりを見せる。 */
  function select(first: Ai) {
    extras = { ai: first, onUsed: vi.fn() };
    const { rerender } = open();
    click("直す");
    fireEvent.focus(box("見出し"));
    click("AI に頼む");
    return (next: Partial<Ai>) => {
      extras = { ...extras, ai: ai(next) };
      rerender(board());
    };
  }
  const write = (value: string) =>
    fireEvent.change(box("自分の AI に頼むこと"), { target: { value } });

  it("選んだ部品だけを頼み、変換を決める Enter では送らない。受け付けられるまで書いた文を残す", () => {
    const given = ai();
    const next = select(given);
    write("もっと短く");
    const field = box("自分の AI に頼むこと");
    fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
    expect(given.ask).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(given.ask).toHaveBeenCalledWith("h1", "もっと短く");
    expect(extras.onUsed).toHaveBeenCalledWith("ask");
    expect(field).toHaveValue("もっと短く");
    next({ pending: [{ partId: "h1", cancel: vi.fn() }] });
    expect(
      screen.queryByRole("textbox", { name: "自分の AI に頼むこと" }),
    ).toBeNull();
    expect(screen.getByRole("toolbar")).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it("待っている間も文は読めて直せ、答えが届いても書いている所を奪わない。受け取られる前ならやめられる", () => {
    const next = select(ai());
    const cancel = vi.fn();
    next({ pending: [{ partId: "h1", cancel }] });
    expect(screen.getByRole("status")).toHaveTextContent(
      "AI の受け取りを待っています",
    );
    expect(
      screen.getByRole("img", { name: "AI の受け取りを待っています" }),
    ).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "やめる" }).focus());
    click("やめる");
    expect(cancel).toHaveBeenCalledOnce();
    next({ pending: [{ partId: "h1" }] });
    expect(screen.getByRole("toolbar")).toContainElement(
      document.activeElement as HTMLElement,
    );
    expect(screen.queryByRole("button", { name: "やめる" })).toBeNull();
    act(() => box("見出し").focus());
    fireEvent.change(box("見出し"), { target: { value: "書いている途中" } });
    next({ last: { partId: "h1", changed: true } });
    expect(box("見出し")).toHaveFocus();
    expect(box("見出し")).toHaveValue("書いている途中");
    expect(screen.getByRole("status")).toHaveTextContent("AI が直しました");
  });

  it("何も変わらなかったら、その部品の所で伝え、ほかの部品を選ぶと消す", () => {
    const next = select(ai({ last: { partId: "h1", changed: false } }));
    expect(screen.queryByText("AI の直しは入りませんでした")).toBeNull();
    next({ pending: [{ partId: "h1" }] });
    next({ last: { partId: "h1", changed: false } });
    expect(
      screen.getAllByText("AI の直しは入りませんでした").length,
    ).toBeGreaterThan(0);
    fireEvent.focus(box("ボタンの文字"));
    expect(screen.queryByText("AI の直しは入りませんでした")).toBeNull();
  });

  it("待ち受けていない人は、頼んでから自分の Claude を開く", () => {
    const given = ai({ url: "https://claude.ai/new?q=x" });
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    select(given);
    write("もっと短く");
    click("自分の Claude で頼む");
    expect(given.ask).toHaveBeenCalledOnce();
    expect(opened).toHaveBeenCalledWith(given.url, "_blank", "noopener");
    opened.mockRestore();
  });
});

it("企画書に入れた結果は、画面案がその形の間だけ出す", async () => {
  extras = { onAddToPrd: async () => "added" };
  open();
  await act(async () => click("企画書に入れる"));
  expect(screen.getByText("企画書に入れました")).toBeVisible();
  click("直す");
  fireEvent.change(box("見出し"), { target: { value: "直した" } });
  expect(screen.queryByText("企画書に入れました")).toBeNull();
});

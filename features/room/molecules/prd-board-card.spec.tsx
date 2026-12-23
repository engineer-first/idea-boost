import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PrdBoardCard, type PrdBoardCardProps } from "./prd-board-card";

function setup(overrides: Partial<PrdBoardCardProps> = {}) {
  const props = {
    x: 100,
    y: 200,
    sections: [],
    getZoom: () => 2,
    onMove: vi.fn(),
    onViewChange: vi.fn(),
    ...overrides,
  } satisfies PrdBoardCardProps;
  render(<PrdBoardCard {...props} />);
  const card = screen.getByRole("region", { name: "企画書" });
  const bar = card.querySelector<HTMLElement>("[data-prd-card-bar]");
  if (!bar) throw new Error("上の帯が無い");
  return { props, card, handle: bar };
}

describe("PrdBoardCard", () => {
  // 置いた直後の 100% で文字が読めるよう、幅を変えていない札は 1.4 倍で出す（メンバーの指摘、12/15）。
  it("幅を変えていない札は、文書を 1.4 倍にして出す", () => {
    const { card } = setup();
    expect(card).toHaveInlineStyle({ transform: "scale(1.4)" });
  });

  it("上の帯のどこを引きずっても、拡大率で割った量だけ動かして送る。左上のつまみは出さない", () => {
    const { props, handle } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).toHaveBeenCalledWith(150, 220);
    expect(
      screen.queryByRole("button", { name: "企画書の札を動かす" }),
    ).toBeNull();
  });

  it("見出しの「PRD」の上から引きずっても動かし、離したときに札を選ばない", () => {
    const onSelect = vi.fn();
    const { props } = setup({ onSelect });
    const title = screen.getByRole("button", { name: "企画書を選ぶ" });
    fireEvent.pointerDown(title, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(title, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.click(title, { detail: 1 });
    expect(props.onMove).toHaveBeenCalledWith(150, 220);
    expect(onSelect).not.toHaveBeenCalled();
    // 次に押したときは選ぶ。
    fireEvent.click(title, { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith(false, false);
  });

  it("開き方のボタンの上からは引きずらず、ボタンは押せる", () => {
    const { props } = setup();
    const full = screen.getByRole("button", { name: "全画面で開く" });
    fireEvent.pointerDown(full, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(full, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(full, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).not.toHaveBeenCalled();
    fireEvent.click(full);
    expect(props.onViewChange).toHaveBeenCalledWith("full");
  });

  it("角を引きずって離すと、向かいの角を止めた左上の位置と幅を送る", () => {
    const onResize = vi.fn();
    // 決まった幅（いちばん小さい 360）の札から引く。
    const { card } = setup({ onResize, getZoom: () => 1, width: 360 });
    Object.defineProperty(card, "offsetHeight", { value: 900 });
    const corner = (name: string) => {
      const found = card.querySelector<HTMLElement>(
        `[data-prd-card-corner="${name}"]`,
      );
      if (!found) throw new Error(`角 ${name} が無い`);
      return found;
    };
    fireEvent.pointerDown(corner("se"), {
      pointerId: 1,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(corner("se"), {
      pointerId: 1,
      clientX: 360,
      clientY: 900,
    });
    // 引いている間は手元で大きくして見せる。
    expect(card).toHaveInlineStyle({ transform: "scale(2)" });
    fireEvent.pointerUp(corner("se"), {
      pointerId: 1,
      clientX: 360,
      clientY: 900,
    });
    expect(onResize).toHaveBeenLastCalledWith(100, 200, 720);
    fireEvent.pointerDown(corner("nw"), {
      pointerId: 2,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerUp(corner("nw"), {
      pointerId: 2,
      clientX: -360,
      clientY: -900,
    });
    expect(onResize).toHaveBeenLastCalledWith(-260, -700, 720);
  });

  it("角を引いている間に Escape を押すと、幅を変えずにやめる", () => {
    const onResize = vi.fn();
    const { card } = setup({ onResize, getZoom: () => 1, width: 360 });
    const corner = card.querySelector<HTMLElement>(
      '[data-prd-card-corner="se"]',
    );
    if (!corner) throw new Error("角が無い");
    fireEvent.pointerDown(corner, { pointerId: 1, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(corner, { pointerId: 1, clientX: 360, clientY: 0 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(corner, { pointerId: 1, clientX: 360, clientY: 0 });
    expect(onResize).not.toHaveBeenCalled();
    expect(card).toHaveInlineStyle({ transform: "scale(1)" });
  });

  it("マウスのボタンを離したことを取りこぼしても、押していない動きが来たらつかんだままにしない", () => {
    const { props, handle } = setup();
    const mouse = { pointerId: 1, pointerType: "mouse" };
    fireEvent.pointerDown(handle, { ...mouse, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, {
      ...mouse,
      buttons: 1,
      clientX: 110,
      clientY: 50,
    });
    // ほかのアプリへ移っている間に離した後の動き。
    fireEvent.pointerMove(handle, {
      ...mouse,
      buttons: 0,
      clientX: 210,
      clientY: 90,
    });
    fireEvent.pointerUp(handle, { ...mouse, clientX: 210, clientY: 90 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("引いている間に窓がほかへ移ったら、動かす・大きさを変えるのをやめる", () => {
    const onResize = vi.fn();
    const { props, card, handle } = setup({ onResize, getZoom: () => 1 });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.blur(window);
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).not.toHaveBeenCalled();
    const corner = card.querySelector<HTMLElement>(
      '[data-prd-card-corner="se"]',
    );
    if (!corner) throw new Error("角が無い");
    fireEvent.pointerDown(corner, { pointerId: 2, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(corner, { pointerId: 2, clientX: 360, clientY: 0 });
    fireEvent.blur(window);
    fireEvent.pointerUp(corner, { pointerId: 2, clientX: 360, clientY: 0 });
    expect(onResize).not.toHaveBeenCalled();
  });

  it("指で引いている間に、押していないマウスが動いてもやめない", () => {
    const { props, handle } = setup();
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 10,
      clientY: 10,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 110,
      clientY: 50,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 2,
      pointerType: "mouse",
      buttons: 0,
      clientX: 300,
      clientY: 300,
    });
    fireEvent.pointerUp(handle, {
      pointerId: 1,
      pointerType: "touch",
      clientX: 110,
      clientY: 50,
    });
    expect(props.onMove).toHaveBeenCalledWith(150, 220);
  });

  it("引きずりを離さないままやめた後でも、キーボードでは見出しのボタンをすぐ押せる", () => {
    const onSelect = vi.fn();
    const { props } = setup({ onSelect });
    const title = screen.getByRole("button", { name: "企画書を選ぶ" });
    fireEvent.pointerDown(title, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 110, clientY: 50 });
    // ほかのアプリへ移って離したので、離したことはこの画面に届かない。
    fireEvent.blur(window);
    fireEvent.click(title, { detail: 0 });
    expect(props.onMove).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(false, true);
  });

  it("見出しの「PRD」から引きずって Escape でやめた後に離しても、札を選ばない", () => {
    const onSelect = vi.fn();
    const { props } = setup({ onSelect });
    const title = screen.getByRole("button", { name: "企画書を選ぶ" });
    fireEvent.pointerDown(title, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 30, clientY: 10 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(title, { pointerId: 1, clientX: 30, clientY: 10 });
    fireEvent.click(title, { detail: 1 });
    expect(props.onMove).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    // 次に押したときは選ぶ。
    fireEvent.pointerDown(title, { pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(title, { pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.click(title, { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith(false, false);
  });

  it("角の当たりは画面の上で同じ大きさに保ち、盤面を小さく見ていても帯の余白より内側へ入れない", () => {
    const small = setup({ onResize: vi.fn(), zoom: 0.25, width: 360 });
    // 画面の 24px は札の中の 96px。内側へは帯の余白（8px）まで。
    expect(
      small.card.querySelector('[data-prd-card-corner="ne"]'),
    ).toHaveInlineStyle({
      width: "96px",
      height: "96px",
      right: "-88px",
      top: "-88px",
    });
    cleanup();
    const large = setup({ onResize: vi.fn(), zoom: 2, width: 360 });
    // 大きく見ているときは、画面の 8px（札の中の 4px）だけ内側へ入れる。
    expect(
      large.card.querySelector('[data-prd-card-corner="ne"]'),
    ).toHaveInlineStyle({
      width: "12px",
      height: "12px",
      right: "-8px",
      top: "-8px",
    });
  });

  it("右下の角は矢印キーでも幅を変えられる", () => {
    const onResize = vi.fn();
    setup({ onResize, width: 720 });
    const slider = screen.getByRole("slider", { name: "企画書の札の大きさ" });
    expect(slider).toHaveAttribute("aria-valuenow", "720");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onResize).toHaveBeenLastCalledWith(100, 200, 760);
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(onResize).toHaveBeenLastCalledWith(100, 200, 680);
  });

  it("幅を変えられない・触れないときは角のつまみを出さない", () => {
    const first = setup();
    expect(
      first.card.querySelector("[data-prd-card-corner]"),
    ).not.toBeInTheDocument();
    cleanup();
    const second = setup({ onResize: vi.fn(), disabled: true });
    expect(
      second.card.querySelector("[data-prd-card-corner]"),
    ).not.toBeInTheDocument();
  });

  it("幅を渡すと、決まった幅で組んだ札を幅の比で拡大して出す", () => {
    const { card } = setup({ width: 540 });
    expect(card).toHaveInlineStyle({
      width: "360px",
      transform: "scale(1.5)",
    });
  });

  it("中身の高さを測って知らせる（幅を変える前の大きさで）", () => {
    const observed: Element[] = [];
    let notify: () => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe(element: Element) {
          observed.push(element);
        }
        disconnect() {}
      },
    );
    const onHeightChange = vi.fn();
    const { card } = setup({ onHeightChange, width: 720 });
    expect(observed).toContain(card);
    Object.defineProperty(card, "offsetHeight", { value: 640 });
    notify();
    expect(onHeightChange).toHaveBeenLastCalledWith(640);
    vi.unstubAllGlobals();
  });

  it("読むだけの札でも、書いた文を途中で切らずに全部出す", () => {
    const body = "1 行目\n2 行目\n3 行目\n4 行目";
    setup({
      sections: [{ key: "problem", label: "課題", body, byAi: false }],
    });
    const text = screen.getByText(/1 行目/);
    expect(text).toHaveTextContent("4 行目");
    expect(text.className).not.toMatch(/line-clamp/);
  });

  it("少し押しただけでは動かさない", () => {
    const { props, handle } = setup();
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 12, clientY: 11 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("触れないときは引きずっても動かさない", () => {
    const { props, handle } = setup({ disabled: true });
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 110, clientY: 50 });
    expect(props.onMove).not.toHaveBeenCalled();
  });

  it("見出しの「PRD」を押すと札を選び（Shift で足す）、選んだ札に印と範囲選択で拾う鍵を付ける", () => {
    const onSelect = vi.fn();
    setup({ onSelect, selected: true });
    const card = screen.getByRole("region", { name: "企画書" });
    expect(card).toHaveAttribute("data-board-pick", "prd");
    expect(card).toHaveAttribute("data-selected", "true");
    const select = screen.getByRole("button", { name: "企画書を選ぶ" });
    expect(select).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(select, { detail: 1, shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith(true, false);
    fireEvent.click(select, { detail: 0 });
    expect(onSelect).toHaveBeenLastCalledWith(false, true);
  });

  it("選べないときは見出しをただの文字にする", () => {
    setup();
    expect(screen.queryByRole("button", { name: "企画書を選ぶ" })).toBeNull();
    expect(screen.getByRole("region", { name: "企画書" })).not.toHaveAttribute(
      "data-board-pick",
    );
  });

  it("「全画面で開く」で全画面に切り替える", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "全画面で開く" }));
    expect(props.onViewChange).toHaveBeenCalledWith("full");
  });

  it("横に並べられないときは「横に並べて開く」を出さない", () => {
    setup({ sideAvailable: false });
    expect(
      screen.queryByRole("button", { name: "横に並べて開く" }),
    ).not.toBeInTheDocument();
  });

  it("読むだけの札の中を押すと、横に並べて開く", () => {
    const sections = [
      { key: "problem" as const, label: "課題", body: "探す", byAi: false },
    ];
    const { props } = setup({ sections });
    fireEvent.click(screen.getByText("探す"));
    expect(props.onViewChange).toHaveBeenCalledWith("side");
  });

  it("横に並べられないときは、札の中を押すと全画面で開く", () => {
    const sections = [
      { key: "problem" as const, label: "課題", body: "探す", byAi: false },
    ];
    const { props } = setup({ sections, sideAvailable: false });
    fireEvent.click(screen.getByText("探す"));
    expect(props.onViewChange).toHaveBeenCalledWith("full");
  });

  it("Shift・⌘ を押しながら札の中を押すと、開かずに選びに足す", () => {
    const sections = [
      { key: "problem" as const, label: "課題", body: "探す", byAi: false },
    ];
    const onSelect = vi.fn();
    const { props } = setup({ sections, onSelect });
    fireEvent.click(screen.getByText("探す"), { shiftKey: true });
    expect(onSelect).toHaveBeenLastCalledWith(true, false);
    fireEvent.click(screen.getByText("探す"), { metaKey: true });
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(props.onViewChange).not.toHaveBeenCalled();
  });

  it("読むだけのときは、その場で書く文書を同じ形のまま触れなくし、札の中を押すと横に並べて開く", () => {
    const { props } = setup({
      readOnly: true,
      children: <p>文書の中身</p>,
    });
    const sheet = screen.getByText("文書の中身");
    expect(sheet.closest("[inert]")).not.toBeNull();
    fireEvent.click(sheet);
    expect(props.onViewChange).toHaveBeenCalledWith("side");
  });

  it("その場で書けるときは、文書を触れるままにし、札の中を押しても開き方を変えない", () => {
    const { props } = setup({ children: <p>文書の中身</p> });
    const sheet = screen.getByText("文書の中身");
    expect(sheet.closest("[inert]")).toBeNull();
    fireEvent.click(sheet);
    expect(props.onViewChange).not.toHaveBeenCalled();
  });

  it("読むだけと書けるを行き来しても、文書を作り直さない（書いている所と高さを保つ）", () => {
    const props = {
      x: 0,
      y: 0,
      sections: [],
      getZoom: () => 1,
      onMove: vi.fn(),
      onViewChange: vi.fn(),
    } satisfies PrdBoardCardProps;
    const sheet = <textarea aria-label="本文" />;
    const { rerender } = render(
      <PrdBoardCard {...props}>{sheet}</PrdBoardCard>,
    );
    const before = screen.getByLabelText("本文");
    rerender(
      <PrdBoardCard {...props} readOnly>
        {sheet}
      </PrdBoardCard>,
    );
    expect(screen.getByLabelText("本文")).toBe(before);
    expect(before.closest("[inert]")).not.toBeNull();
    rerender(<PrdBoardCard {...props}>{sheet}</PrdBoardCard>);
    expect(screen.getByLabelText("本文")).toBe(before);
    expect(before.closest("[inert]")).toBeNull();
  });

  it("書いている間に読むだけになったら、文書から手を離す（打つ位置を残さない）", () => {
    const props = {
      x: 0,
      y: 0,
      sections: [],
      getZoom: () => 1,
      onMove: vi.fn(),
      onViewChange: vi.fn(),
    } satisfies PrdBoardCardProps;
    const sheet = <textarea aria-label="本文" />;
    const { rerender } = render(
      <PrdBoardCard {...props}>{sheet}</PrdBoardCard>,
    );
    const editor = screen.getByLabelText("本文");
    act(() => editor.focus());
    expect(document.activeElement).toBe(editor);
    rerender(
      <PrdBoardCard {...props} readOnly>
        {sheet}
      </PrdBoardCard>,
    );
    expect(document.activeElement).not.toBe(editor);
  });

  it("横・全画面で開いて節の一覧に変わっても、その場で書いていたときの高さより縮めない", () => {
    let notify: () => void = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const props = {
      x: 0,
      y: 0,
      sections: [],
      getZoom: () => 1,
      onMove: vi.fn(),
      onViewChange: vi.fn(),
    } satisfies PrdBoardCardProps;
    const view = render(
      <PrdBoardCard {...props}>
        <p>文書の中身</p>
      </PrdBoardCard>,
    );
    const card = screen.getByRole("region", { name: "企画書" });
    Object.defineProperty(card, "offsetHeight", { value: 900 });
    act(() => notify());
    expect(card).toHaveInlineStyle({ minHeight: "" });
    view.rerender(<PrdBoardCard {...props} />);
    expect(card).toHaveInlineStyle({ minHeight: "900px" });
    vi.unstubAllGlobals();
  });

  it("要約の形でも、いま一緒に書いている人の名札を出す", () => {
    setup({
      sections: [{ key: "users", label: "使う人", body: "", byAi: false }],
      peers: [{ clientId: 2, name: "検証B", colorId: "yellow" }],
    });
    expect(
      screen.getByRole("list", { name: "いま一緒に書いている人" }),
    ).toHaveTextContent("検証B");
  });

  it("文書を渡さない札では、空の節は名前だけを出す", () => {
    const { card } = setup({
      sections: [{ key: "users", label: "使う人", body: "", byAi: false }],
    });
    expect(card).toHaveTextContent(/使う人$/);
  });
});

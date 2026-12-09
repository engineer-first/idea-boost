import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";

const captureAnalyticsEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/capture-event", () => ({ captureAnalyticsEvent }));

import { PrdSectionEditor, type PrdSlashSource } from "./prd-section-editor";

beforeEach(() => captureAnalyticsEvent.mockClear());

// jsdom は文字の位置を測れない。一覧を「/」の下に置くための測りを、空の矩形で代える。
beforeAll(() => {
  Range.prototype.getClientRects ??= () =>
    Object.assign([] as DOMRect[], {
      item: () => null,
    }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
});

function setup(body = "", slash?: PrdSlashSource) {
  const doc = new Y.Doc();
  const text = doc.getText("prd:problem");
  text.insert(0, body);
  const result = render(
    <>
      <p id="label">課題</p>
      <PrdSectionEditor
        text={text}
        awareness={null}
        labelledBy="label"
        slash={slash}
      />
    </>,
  );
  const element = result.container.querySelector(".cm-editor");
  if (!(element instanceof HTMLElement)) throw new Error("入力欄がありません");
  const view = EditorView.findFromDOM(element);
  if (!view) throw new Error("入力欄がありません");
  return { text, view };
}

/** 1 文字ずつ、人がキーで打ったのと同じ種類の変更として入れる。 */
function type(view: EditorView, value: string) {
  for (const char of value) {
    const head = view.state.selection.main.head;
    act(() =>
      view.dispatch({
        changes: { from: head, insert: char },
        selection: { anchor: head + char.length },
        userEvent: "input.type",
      }),
    );
  }
}

function moveTo(view: EditorView, at: number) {
  act(() => view.dispatch({ selection: { anchor: at }, userEvent: "select" }));
}

function press(view: EditorView, key: string, init: KeyboardEventInit = {}) {
  act(() => {
    fireEvent.keyDown(view.contentDOM, { key, ...init });
  });
}

describe("打ちながら変わる Markdown", () => {
  it("「- 」と打つと点の付いた箇条書きになり、すぐ Ctrl+Z で打った記号に戻る（\\- として残す）", () => {
    const { text, view } = setup();
    type(view, "- ");
    expect(text.toString()).toBe("- ");
    expect(view.contentDOM.textContent).not.toContain("-");
    expect(view.contentDOM.querySelector("[data-prd-bullet]")).not.toBeNull();
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("\\- ");
    expect(view.contentDOM.querySelector("[data-prd-bullet]")).toBeNull();
    expect(view.contentDOM.textContent).toBe("- ");
  });

  it("「[] 」は ToDo（- [ ] ）になり、すぐ Ctrl+Z で「[] 」に戻る", () => {
    const { text, view } = setup();
    type(view, "[] ");
    expect(text.toString()).toBe("- [ ] ");
    expect(screen.getByRole("checkbox", { name: "済み" })).not.toBeChecked();
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("[] ");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("ToDo の四角を押すと済みの印 [x] が付く", () => {
    const { text } = setup("- [ ] 聞く");
    fireEvent.click(screen.getByRole("checkbox", { name: "済み" }));
    expect(text.toString()).toBe("- [x] 聞く");
  });

  it("箇条書きで Enter を押すと次の項目が続き、空の項目で Enter を押すと抜ける", () => {
    const { text, view } = setup("- 学生");
    moveTo(view, 4);
    press(view, "Enter");
    expect(text.toString()).toBe("- 学生\n- ");
    press(view, "Enter");
    expect(text.toString()).toBe("- 学生\n");
  });

  it("**太字** の閉じを打つと記号が隠れて太字になり、すぐ Ctrl+Z で記号のまま残す", () => {
    const { text, view } = setup();
    type(view, "**大事**");
    expect(text.toString()).toBe("**大事**");
    expect(view.contentDOM.textContent).toBe("大事");
    expect(view.contentDOM.querySelector(".cm-prd-strong")).toHaveTextContent(
      "大事",
    );
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("**大事\\**");
    expect(view.contentDOM.querySelector(".cm-prd-strong")).toBeNull();
  });

  it("記号を打った直後にほかの人が前の行へ書き足しても、Ctrl+Z は自分の記号の前に \\ を入れる", () => {
    const { text, view } = setup();
    type(view, "- ");
    // ほかの人の打鍵（Yjs から届く変更）。
    act(() => {
      const remote = new Y.Doc();
      Y.applyUpdate(remote, Y.encodeStateAsUpdate(text.doc as Y.Doc));
      remote.getText("prd:problem").insert(0, "# 見出し\n");
      Y.applyUpdate(text.doc as Y.Doc, Y.encodeStateAsUpdate(remote));
    });
    expect(text.toString()).toBe("# 見出し\n- ");
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("# 見出し\n\\- ");
  });

  it("AI が書いた見出し・引用の記号は隠し、文だけを見せる", () => {
    const { view } = setup("# 目的\n> 声");
    expect(view.contentDOM.querySelector(".cm-prd-h1")).toHaveTextContent(
      "目的",
    );
    expect(view.contentDOM.textContent).toBe("目的声");
  });
});

describe("「/」の呼び出し", () => {
  const source: PrdSlashSource = {
    issue: "空きコマに一人で過ごす",
    question: "どうすれば学び合えるか",
    idea: "空きコマの相席",
    onAskAi: vi.fn(),
  };

  it("「/」で一覧が開き、打った読みで絞って Enter で決めた課題をその場に入れる。種類だけを計測に送る", () => {
    const { text, view } = setup("", source);
    type(view, "/");
    const list = screen.getByRole("listbox", { name: "入れるもの" });
    expect(
      within(list).getByRole("option", { name: "見出し1" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("prd_slash_opened", {});
    type(view, "かだい");
    const options = within(list).getAllByRole("option");
    expect(options).toHaveLength(1);
    // 何が入るかを、選ぶ前に見せる。
    expect(options[0]).toHaveAccessibleName("決めた課題を入れる");
    expect(options[0]).toHaveTextContent("空きコマに一人で過ごす");
    press(view, "Enter");
    expect(text.toString()).toBe("空きコマに一人で過ごす");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("prd_slash_selected", {
      item: "issue",
    });
  });

  it("上下キーで選び、行の記号を入れ替える", () => {
    const { text, view } = setup("- 学生", source);
    moveTo(view, 4);
    type(view, "/");
    press(view, "ArrowDown");
    press(view, "Enter");
    expect(text.toString()).toBe("## 学生");
    expect(view.state.selection.main.head).toBe(5);
  });

  it("Esc で閉じ、打った「/」は文として残す", () => {
    const { text, view } = setup("", source);
    type(view, "/");
    press(view, "Escape");
    expect(screen.queryByRole("listbox")).toBeNull();
    type(view, "み");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(text.toString()).toBe("/み");
  });

  it("「自分の AI に頼む」は打った「/」を消して、つなぐ案内を開く", () => {
    const onAskAi = vi.fn();
    const { text, view } = setup("", { ...source, onAskAi });
    type(view, "/");
    fireEvent.mouseDown(
      screen.getByRole("option", { name: "自分の AI に頼む" }),
    );
    expect(onAskAi).toHaveBeenCalledOnce();
    expect(text.toString()).toBe("");
  });

  it("決めていない問いと、つなぐ案内の無いときの AI は一覧に出さない", () => {
    const { view } = setup("", { issue: "課題", question: "", idea: "案" });
    type(view, "/");
    const list = screen.getByRole("listbox", { name: "入れるもの" });
    expect(
      within(list).queryByRole("option", { name: "決めた問いを入れる" }),
    ).toBeNull();
    expect(
      within(list).queryByRole("option", { name: "自分の AI に頼む" }),
    ).toBeNull();
    expect(
      within(list).getByRole("option", { name: "選んだアイデアを入れる" }),
    ).toBeVisible();
  });

  it("URL の途中の「/」では開かない", () => {
    const { view } = setup("https:", source);
    moveTo(view, 6);
    type(view, "/");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

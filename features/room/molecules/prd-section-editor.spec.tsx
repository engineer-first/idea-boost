import { EditorView } from "@codemirror/view";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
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

function remoteEdit(text: Y.Text, edit: (remote: Y.Text) => void) {
  act(() => {
    const remote = new Y.Doc();
    Y.applyUpdate(remote, Y.encodeStateAsUpdate(text.doc as Y.Doc));
    edit(remote.getText("prd:problem"));
    Y.applyUpdate(text.doc as Y.Doc, Y.encodeStateAsUpdate(remote));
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

describe("取り消しとほかの人の打鍵が重なるとき", () => {
  it("記号のまま残した直後に続けて打った文字は、次の Ctrl+Z で文字だけ消える", () => {
    const { text, view } = setup();
    type(view, "- ");
    press(view, "z", { ctrlKey: true });
    type(view, "ab");
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("\\- ");
  });

  it("「[] 」の直後に続けて打った文字は、Ctrl+Z で文字だけ消え ToDo は残る", () => {
    const { text, view } = setup();
    type(view, "[] a");
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("- [ ] ");
  });

  it("記号のまま残した後にもう一度 Ctrl+Z を押すと、打った記号ごと消える", () => {
    const { text, view } = setup();
    type(view, "- ");
    press(view, "z", { ctrlKey: true });
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("");
  });

  it("自分の記号をほかの人が消した後の Ctrl+Z は、相手の文に \\ を入れない", () => {
    const { text, view } = setup("abc\n");
    moveTo(view, 4);
    type(view, "- ");
    remoteEdit(text, (remote) => {
      remote.delete(0, 6);
      remote.insert(0, "AIの文");
    });
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).not.toContain("\\");
  });

  it("ほかの人が自分のカーソルの前に記号を入れても、打った文字は記号の後ろに入る", () => {
    const { text, view } = setup("foo");
    moveTo(view, 0);
    remoteEdit(text, (remote) => remote.insert(0, "- "));
    type(view, "x");
    expect(text.toString()).toBe("- xfoo");
  });
});

describe("隠した記号とカーソル", () => {
  it("本文の始まりから行頭へ動かしても（Home）、前の行へ飛ばず本文の始まりに留まる", () => {
    const { view } = setup("a\n- b");
    moveTo(view, 4);
    moveTo(view, 2);
    expect(view.state.selection.main.head).toBe(4);
  });

  it("本文の始まりで ← を押すと、前の行の終わりへ抜ける", () => {
    const { view } = setup("a\n- b");
    moveTo(view, 4);
    press(view, "ArrowLeft");
    expect(view.state.selection.main.head).toBe(1);
  });

  it("「>」1 文字だけでは引用にせず、打った記号を見せる", () => {
    const { view } = setup();
    type(view, ">");
    expect(view.contentDOM.textContent).toBe(">");
  });
});

/** 日本語入力の変換中の打鍵。変換中の文字は、確定するまで同じ範囲を置き換え続ける。 */
function compose(view: EditorView, from: number, steps: string[]) {
  act(() => {
    fireEvent.compositionStart(view.contentDOM);
  });
  let length = 0;
  for (const step of steps) {
    act(() =>
      view.dispatch({
        changes: { from, to: from + length, insert: step },
        selection: { anchor: from + step.length },
        userEvent: "input.type.compose",
      }),
    );
    length = step.length;
  }
}

async function commit(view: EditorView) {
  act(() => {
    fireEvent.compositionEnd(view.contentDOM);
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
}

describe("日本語入力のままの「/」", () => {
  const source: PrdSlashSource = { issue: "空きコマに一人で過ごす" };

  it.each(["／", "；"])("全角の「%s」でも一覧が開く", (key) => {
    setup("", source);
    const view = EditorView.findFromDOM(
      document.querySelector(".cm-editor") as HTMLElement,
    );
    if (!view) throw new Error("入力欄がありません");
    type(view, key);
    expect(screen.getByRole("listbox", { name: "入れるもの" })).toBeVisible();
  });

  it("「；かだい」をひと続きに変換している間も、かなで絞り込める", () => {
    const { view } = setup("", source);
    compose(view, 0, ["；", "；か", "；かだ", "；かだい"]);
    const list = screen.getByRole("listbox", { name: "入れるもの" });
    expect(within(list).getAllByRole("option")).toHaveLength(1);
    expect(
      within(list).getByRole("option", { name: "決めた課題を入れる" }),
    ).toBeVisible();
  });

  it("「・」だけを確定すると一覧が開き、続けて「みだし」と打って確定し Enter で見出しになる", async () => {
    const { text, view } = setup("", source);
    compose(view, 0, ["・"]);
    expect(screen.queryByRole("listbox")).toBeNull();
    await commit(view);
    expect(screen.getByRole("listbox", { name: "入れるもの" })).toBeVisible();
    compose(view, 1, ["み", "みだ", "みだし"]);
    await commit(view);
    const list = screen.getByRole("listbox", { name: "入れるもの" });
    expect(within(list).getAllByRole("option")).toHaveLength(3);
    press(view, "Enter");
    expect(text.toString()).toBe("# ");
  });

  it("「・学生」のように文字を続けて確定した「・」は、一覧を出さず文として残す", async () => {
    const { text, view } = setup("", source);
    compose(view, 0, ["・", "・が", "・学生"]);
    await commit(view);
    expect(screen.queryByRole("listbox")).toBeNull();
    press(view, "Enter");
    expect(text.toString()).toBe("・学生");
  });

  it("変換中に、ほかの人が「・」の前へ文を入れたら、確定しても一覧は開かない", async () => {
    const { text, view } = setup("", source);
    compose(view, 0, ["・"]);
    remoteEdit(text, (remote) => remote.insert(0, "学生"));
    await commit(view);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(text.toString()).toBe("学生・");
  });

  it.each([
    ["打って消した", ["あ", ""]],
    ["何も打たなかった", []],
  ])(
    "変換で文が変わらなければ（%s）、確定しても区切り線の行を組み替えない",
    async (_label, steps) => {
      const { text, view } = setup("文\n---");
      moveTo(view, 5);
      compose(view, 5, steps);
      await commit(view);
      expect(text.toString()).toBe("文\n---");
    },
  );

  it("文の途中の「・」では開かない", () => {
    const { view } = setup("学生", source);
    moveTo(view, 2);
    type(view, "・");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("「＃」と全角の空白で見出しになり、すぐ Ctrl+Z で打った「＃　」に戻る", () => {
    const { text, view } = setup();
    type(view, "＃　");
    expect(text.toString()).toBe("# ");
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).toBe("＃　");
  });

  it("確定した後に「ー　」と打つと箇条書きになる（変換中は直さず、確定してから直す）", async () => {
    const { text, view } = setup();
    compose(view, 0, ["ー", "ー　"]);
    expect(text.toString()).toBe("ー　");
    await commit(view);
    expect(text.toString()).toBe("- ");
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

  it("コードブロックの中の「/」では開かない", () => {
    const { view } = setup("```\nls \n```", source);
    moveTo(view, 7);
    type(view, "/");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("開いている間、入力欄から一覧と選んでいる項目をたどれる（textbox に aria-expanded は付けない）", () => {
    const { view } = setup("", source);
    type(view, "/");
    const list = screen.getByRole("listbox", { name: "入れるもの" });
    expect(view.contentDOM).toHaveAttribute("aria-controls", list.id);
    expect(view.contentDOM.getAttribute("aria-activedescendant")).toBe(
      within(list).getByRole("option", { name: "見出し1" }).id,
    );
    expect(view.contentDOM).not.toHaveAttribute("aria-expanded");
    const issue = within(list).getByRole("option", {
      name: "決めた課題を入れる",
    });
    expect(issue).toHaveAccessibleDescription("空きコマに一人で過ごす");
  });

  it("URL の途中の「/」では開かない", () => {
    const { view } = setup("https:", source);
    moveTo(view, 6);
    type(view, "/");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("テーブル", () => {
  const TABLE = "| a | b |\n| --- | --- |\n| c | d |";

  it("「/てーぶる」で 3 列の表が入り、見出しの 1 つ目のセルから書ける", () => {
    const { text, view } = setup("", {});
    type(view, "/てーぶる");
    press(view, "Enter");
    type(view, "機能");
    expect(text.toString()).toBe(
      "| 機能 |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n",
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("prd_slash_selected", {
      item: "table",
    });
    expect(view.contentDOM.querySelector(".cm-prd-table-head")).not.toBeNull();
  });

  it("Tab で次のセルへ、行の終わりでは次の行の初めのセルへ移り、Shift+Tab で戻る", () => {
    const { text, view } = setup(TABLE);
    moveTo(view, 3);
    press(view, "Tab");
    type(view, "1");
    expect(text.toString()).toBe("| a | b1 |\n| --- | --- |\n| c | d |");
    press(view, "Tab");
    type(view, "2");
    expect(text.toString()).toBe("| a | b1 |\n| --- | --- |\n| c2 | d |");
    press(view, "Tab", { shiftKey: true });
    type(view, "3");
    expect(text.toString()).toBe("| a | b13 |\n| --- | --- |\n| c2 | d |");
  });

  it("Enter で下の行の同じ列へ移り、最後の行では空の行を足す", () => {
    const { text, view } = setup(TABLE);
    moveTo(view, 7);
    press(view, "Enter");
    type(view, "1");
    expect(text.toString()).toBe("| a | b |\n| --- | --- |\n| c | d1 |");
    press(view, "Enter");
    type(view, "2");
    expect(text.toString()).toBe(
      "| a | b |\n| --- | --- |\n| c | d1 |\n|  | 2 |",
    );
  });

  it("セルに打った・貼った | と改行は、列と行を崩さない文になる", () => {
    const { text, view } = setup(TABLE);
    moveTo(view, 3);
    type(view, "|");
    expect(text.toString()).toBe("| a\\| | b |\n| --- | --- |\n| c | d |");
    // \ は文書にだけ残し、画面では | だけを見せる。
    expect(view.contentDOM.textContent).not.toContain("\\");
    const head = view.state.selection.main.head;
    act(() =>
      view.dispatch({
        changes: { from: head, insert: "x|y\nz" },
        userEvent: "input.paste",
      }),
    );
    expect(text.toString()).toBe(
      "| a\\|x\\|y z | b |\n| --- | --- |\n| c | d |",
    );
  });

  it("セルの初めの Backspace と終わりの Delete では、区切りの | を消さない", () => {
    const { text, view } = setup(TABLE);
    // 消す操作はブラウザが行うので、キーを入力欄が止めたかで見る。
    moveTo(view, 5);
    expect(fireEvent.keyDown(view.contentDOM, { key: "Backspace" })).toBe(
      false,
    );
    moveTo(view, 4);
    expect(fireEvent.keyDown(view.contentDOM, { key: "Delete" })).toBe(false);
    moveTo(view, 3);
    expect(fireEvent.keyDown(view.contentDOM, { key: "Backspace" })).toBe(true);
    expect(text.toString()).toBe(TABLE);
  });

  it("行の頭や --- の行には、カーソルを置かずにセルへ寄せる", () => {
    const { view } = setup(TABLE);
    moveTo(view, 0);
    expect(view.state.selection.main.head).toBe(2);
    moveTo(view, 14);
    expect(view.state.selection.main.head).toBe(26);
  });

  it("辺の「+」で列と行を足す", () => {
    const { text, view } = setup(TABLE);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "列を足す" }));
    });
    expect(text.toString()).toBe(
      "| a | b |  |\n| --- | --- | --- |\n| c | d |  |",
    );
    // 足した列の見出しから書ける。
    type(view, "x");
    expect(text.toString()).toBe(
      "| a | b | x |\n| --- | --- | --- |\n| c | d |  |",
    );
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "行を足す" }));
    });
    type(view, "y");
    expect(text.toString()).toBe(
      "| a | b | x |\n| --- | --- | --- |\n| c | d |  |\n| y |  |  |",
    );
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("prd_table_extended", {
      direction: "column",
    });
    expect(captureAnalyticsEvent).toHaveBeenCalledWith("prd_table_extended", {
      direction: "row",
    });
    expect(view.state.doc.toString()).toBe(text.toString());
  });

  // 同じ位置へ同時に入れた文の順は clientID で決まるので、相手が前に来る場合と後ろに来る場合の両方を見る。
  it.each([1, 0xfffffffe])(
    "ほかの人がセルを書き、表の下へ行を足している間に列を足しても、列がずれない（相手の clientID %i）",
    (clientID) => {
      const { text, view } = setup(TABLE);
      const remote = new Y.Doc();
      remote.clientID = clientID;
      Y.applyUpdate(remote, Y.encodeStateAsUpdate(text.doc as Y.Doc));
      act(() => {
        fireEvent.click(screen.getByRole("button", { name: "列を足す" }));
      });
      const remoteText = remote.getText("prd:problem");
      remoteText.insert(remoteText.length, "\n| e | f |");
      remoteText.insert(TABLE.indexOf("d") + 1, "ん");
      act(() => {
        Y.applyUpdate(text.doc as Y.Doc, Y.encodeStateAsUpdate(remote));
        Y.applyUpdate(remote, Y.encodeStateAsUpdate(text.doc as Y.Doc));
      });
      expect(text.toString()).toBe(
        "| a | b |  |\n| --- | --- | --- |\n| c | dん |  |\n| e | f |",
      );
      expect(remoteText.toString()).toBe(text.toString());
      expect(view.state.doc.toString()).toBe(text.toString());
    },
  );

  it("セルをまたいで選んで打っても、区切りの | は残してセルの中だけを置き換える", () => {
    const { text, view } = setup(TABLE);
    act(() =>
      view.dispatch({
        changes: { from: 2, to: 6, insert: "x" },
        selection: { anchor: 3 },
        userEvent: "input.type",
      }),
    );
    expect(text.toString()).toBe("| x | b |\n| --- | --- |\n| c | d |");
    type(view, "y");
    expect(text.toString()).toBe("| xy | b |\n| --- | --- |\n| c | d |");
  });

  it("行をまるごと選んで消すのは、そのまま消す", () => {
    const { text, view } = setup(TABLE);
    act(() =>
      view.dispatch({
        changes: { from: 23, to: 33 },
        userEvent: "delete.backward",
      }),
    );
    expect(text.toString()).toBe("| a | b |\n| --- | --- |");
  });

  it("区切りの | の直前に打った \\ は入れない（区切りを打ち消して表を崩すため）", () => {
    const { text, view } = setup(TABLE);
    moveTo(view, 4);
    type(view, "\\");
    expect(text.toString()).toBe(TABLE);
  });

  it("ドラッグで落とした文の | と改行も、列と行を崩さない文になる", () => {
    const { text, view } = setup(TABLE);
    act(() =>
      view.dispatch({
        changes: { from: 3, insert: "p|q\nr" },
        userEvent: "input.drop",
      }),
    );
    expect(text.toString()).toBe("| ap\\|q r | b |\n| --- | --- |\n| c | d |");
  });

  it("表のすぐ下の行に、手で | x | y | と打てる", () => {
    const { text, view } = setup(`${TABLE}\n`);
    moveTo(view, view.state.doc.length);
    type(view, "| x | y |");
    expect(text.toString()).toBe(`${TABLE}\n| x | y |`);
  });

  it("本文の行が無い表で --- の行へ下りたら、表の次の行へ移す", () => {
    const { view } = setup("| a | b |\n| --- | --- |\nnext");
    moveTo(view, 2);
    moveTo(view, 12);
    expect(view.state.selection.main.head).toBe(24);
  });

  it("最後のセルの終わりから → で、表の次の行へ出られる", () => {
    const { view } = setup(`${TABLE}\nafter`);
    moveTo(view, 31);
    moveTo(view, 33);
    expect(view.state.selection.main.head).toBe(34);
  });

  it("空の最後の行で Enter を押すと、その行を消して表の下へ出る", () => {
    const { text, view } = setup(`${TABLE}\n|  |  |`);
    moveTo(view, 36);
    press(view, "Enter");
    type(view, "z");
    expect(text.toString()).toBe(`${TABLE}\n\nz`);
  });

  it("|a||c| の空のセルも、列の場所を取る", () => {
    const { view } = setup("|a|b|c|\n|-|-|-|\n|a||c|");
    const rows = view.contentDOM.querySelectorAll(".cm-line");
    expect(rows[2].querySelectorAll(".cm-prd-cell")).toHaveLength(3);
  });

  it("セルで **x** と打った直後の Ctrl+Z で、見える \\ を入れない（表では太字にしない）", () => {
    const { text, view } = setup(TABLE);
    moveTo(view, 3);
    type(view, "**x**");
    press(view, "z", { ctrlKey: true });
    expect(text.toString()).not.toContain("\\");
  });

  it("セルの中で「/」を打っても一覧を開かない（表の行を崩さない）", () => {
    const { view } = setup(TABLE, { issue: "課題" });
    moveTo(view, 2);
    type(view, "/");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

it("入力欄からフォーカスが外れたら、自分のカーソルを配るのをやめる（打った後に名札が残らない）", async () => {
  // jsdom の document.hasFocus() は常に false なので、入力欄に入ったことを CodeMirror が知れるようにする。
  const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const doc = new Y.Doc();
  const text = doc.getText("prd:problem");
  const awareness = new Awareness(doc);
  const result = render(
    <>
      <p id="label">課題</p>
      <PrdSectionEditor text={text} awareness={awareness} labelledBy="label" />
      <button type="button">外</button>
    </>,
  );
  const element = result.container.querySelector(".cm-editor");
  if (!(element instanceof HTMLElement)) throw new Error("入力欄がありません");
  const view = EditorView.findFromDOM(element);
  if (!view) throw new Error("入力欄がありません");
  act(() => view.focus());
  // CodeMirror は入った・離れたを少し後で知らせる。入ったと知るまで待つ。
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
  act(() => awareness.setLocalStateField("cursor", { anchor: {}, head: {} }));
  act(() => screen.getByRole("button", { name: "外" }).focus());
  await waitFor(() => expect(awareness.getLocalState()?.cursor).toBeNull());
  awareness.destroy();
  hasFocus.mockRestore();
});

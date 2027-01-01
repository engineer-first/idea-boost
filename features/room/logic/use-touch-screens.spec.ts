// 触れる画面案の直しを、届くまで手元に重ね、断られたら今の形に戻し、自分の操作だけを元に戻す。
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { touchPagesFixture } from "@/contracts/touch-screen.fixture";
import {
  applyTouchOps,
  readTouchText,
  type TouchOp,
} from "@/contracts/touch-screen-ops";
import {
  TOUCH_IDLE_MS,
  TOUCH_WRITE_DELAY_MS,
  useTouchScreens,
} from "./use-touch-screens";

const cardId = "61111111-1111-4111-8111-111111111111";
beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(online = true) {
  const edits: Extract<ClientMessage, { type: "touch-screen:edit" }>[] = [];
  const marks: (string | null)[] = [];
  const send = vi.fn((message: ClientMessage) => {
    if (message.type === "touch-screen:edit") edits.push(message);
    if (message.type === "touch-screen:writing")
      marks.push(message.writing?.key ?? null);
    return true;
  });
  const { result, rerender } = renderHook(
    ({ connected }) => useTouchScreens({ connected, send }),
    { initialProps: { connected: online } },
  );
  const receive = (message: unknown) =>
    act(() => {
      result.current.applyMessage(message as ServerMessage);
    });
  // サーバーに保存されている形。
  let saved = touchPagesFixture();
  let revision = 0;
  const snapshot = (touchWritings: { cardId: string; key: string }[] = []) =>
    receive({
      type: "snapshot",
      touchScreens: [{ cardId, revision, pages: saved }],
      touchWritings,
    });
  snapshot();
  const controls = () => {
    const found = result.current.controlsOf(cardId);
    if (!found) throw new Error("画面案がありません");
    return found;
  };
  return {
    edits,
    marks,
    send,
    receive,
    snapshot,
    controls,
    text: (key: string) => readTouchText(controls().pages, key),
    connect: (connected: boolean) => rerender({ connected }),
    /** サーバーが受けて配る。操作を渡さなければ、最後に送った物を受ける。 */
    save: (message = edits.at(-1)) => {
      if (!message) throw new Error("送った操作がありません");
      saved = applyTouchOps(saved, message.ops)?.pages ?? saved;
      revision += 1;
      receive({
        type: "touch-screen:updated",
        operationId: message.operationId,
        screen: { cardId, revision, pages: saved },
      });
    },
    refuse: (message = edits.at(-1)) =>
      receive({
        type: "error",
        code: "content-conflict",
        message: "",
        operationId: message?.operationId,
      }),
    /** ほかの人の直しが保存された。配られるのは、つながっているときだけ。 */
    other: (key: string, value: string, deliver = true) => {
      saved =
        applyTouchOps(saved, [{ op: "set", key, text: value }])?.pages ?? saved;
      revision += 1;
      if (deliver)
        receive({
          type: "touch-screen:updated",
          screen: { cardId, revision, pages: saved },
        });
    },
    taken: (...keys: string[]) =>
      receive({
        type: "touch-screen:writings",
        writings: keys.map((key) => ({ cardId, key })),
      }),
    type: (key: string, value: string) =>
      act(() => {
        controls().focusText(key);
        controls().typeText(key, value, false);
      }),
    wait: (ms = TOUCH_WRITE_DELAY_MS) =>
      act(() => void vi.advanceTimersByTime(ms)),
    leave: (key: string) => act(() => controls().blurText(key)),
  };
}

describe("触れる画面案の直し", () => {
  it("送った直しは届く前から見え、断られたら今の形に戻り、元に戻す物にも残らない", () => {
    const { controls, refuse } = setup();
    act(() => void controls().edit([{ op: "remove", partId: "c1" }]));
    expect(controls().pages[0]?.parts).toHaveLength(3);
    expect(controls().canUndo).toBe(true);
    refuse();
    expect(controls().pages[0]?.parts).toHaveLength(4);
    expect(controls().canUndo).toBe(false);
  });

  it("自分の後にほかの人が直した文は元に戻さず、その前の自分の操作を戻す", () => {
    const { controls, text, save, other } = setup();
    act(() => void controls().edit([{ op: "set", key: "b1", text: "行こう" }]));
    save();
    act(() => void controls().edit([{ op: "set", key: "h1", text: "私の文" }]));
    save();
    other("h1", "ほかの人の文");
    act(() => controls().undo());
    expect(text("h1")).toBe("ほかの人の文");
    expect(text("b1")).toBe("みんなに見せて、歩き出そう。");
  });

  const addOption: TouchOp = {
    op: "add-item",
    partId: "c1",
    index: 1,
    item: { id: "mine", text: "" },
  };
  const addPart: TouchOp = {
    op: "insert",
    pageId: "s1",
    index: 1,
    part: { id: "mine", kind: "body", text: "" },
  };

  it.each([
    ["選択肢", "c1.mine", addOption],
    ["部品", "mine", addPart],
  ])(
    "足した%sをほかの人が書き直したら、元に戻しても消さない",
    (_, key, add) => {
      const { controls, text, save, other, type, wait, leave } = setup();
      act(
        () => void controls().edit([{ op: "set", key: "b1", text: "行こう" }]),
      );
      save();
      act(() => void controls().edit([add]));
      save();
      type(key, "魚");
      wait();
      save();
      leave(key);
      other(key, "焼き魚定食");
      act(() => controls().undo());
      expect(text(key)).toBe("焼き魚定食");
      expect(text("b1")).toBe("みんなに見せて、歩き出そう。");
    },
  );

  describe("足した選択肢に書いたのが自分だけなら、元に戻すと選択肢まで消える", () => {
    const key = "c1.mine";
    const added = () => {
      const board = setup();
      act(() => void board.controls().edit([addOption]));
      board.save();
      return board;
    };
    const write = (board: ReturnType<typeof setup>, text: string) => {
      board.type(key, text);
      board.wait();
      board.leave(key);
    };
    const undo = (board: ReturnType<typeof setup>) =>
      act(() => board.controls().undo());

    it("文、選択肢の順に戻る", () => {
      const board = added();
      write(board, "魚");
      board.save();
      undo(board);
      expect(board.text(key)).toBe("");
      undo(board);
      expect(board.text(key)).toBeNull();
    });

    it("書き直した文の返事の前に戻す", () => {
      const board = added();
      write(board, "魚");
      board.save();
      write(board, "鮭");
      undo(board);
      expect(board.text(key)).toBeNull();
    });

    it("書いた文の返事の前に消して、戻す", () => {
      const board = added();
      write(board, "魚");
      act(
        () =>
          void board
            .controls()
            .edit([{ op: "remove-item", partId: "c1", itemId: "mine" }]),
      );
      board.save(board.edits[1]);
      board.save();
      undo(board);
      board.save();
      expect(board.text(key)).toBe("魚");
      undo(board);
      expect(board.text(key)).toBeNull();
    });

    it("返事の前に切れたり入り直したりしても戻る", () => {
      const board = added();
      write(board, "魚");
      // 送った文が届く前の形で入り直し、その後に届く。
      board.snapshot();
      board.save();
      undo(board);
      undo(board);
      board.connect(false);
      board.snapshot();
      board.connect(true);
      for (let i = 0; i < 3 && board.controls().canUndo; i++) undo(board);
      expect(board.text(key)).toBeNull();
    });
  });

  it("切れている間にほかの人が書き直した選択肢も、元に戻しても消さない", () => {
    const board = setup();
    act(() => void board.controls().edit([addOption]));
    board.save();
    board.connect(false);
    board.other("c1.mine", "焼き魚定食", false);
    board.snapshot();
    board.connect(true);
    act(() => board.controls().undo());
    expect(board.text("c1.mine")).toBe("焼き魚定食");
  });

  it("ほかの人が書いている文は元に戻せず、断られても書き終えた後に戻せる", () => {
    const { controls, text, save, taken, refuse } = setup();
    act(() => void controls().edit([{ op: "set", key: "h1", text: "私の文" }]));
    save();
    act(() => controls().undo());
    refuse();
    taken("h1");
    expect(controls().canUndo).toBe(false);
    taken();
    act(() => controls().undo());
    expect(text("h1")).toBe("今日の気分は？");
  });

  it("遅れて届いた古い形で、新しい形を戻さない", () => {
    const { controls, text, save, receive } = setup();
    act(() => void controls().edit([{ op: "set", key: "h1", text: "新しい" }]));
    save();
    receive({
      type: "touch-screen:updated",
      screen: { cardId, revision: 0, pages: touchPagesFixture() },
    });
    expect(text("h1")).toBe("新しい");
  });
});

describe("書きかけの文", () => {
  it("続けて送った文は、元に戻すと 1 回で書く前の文に戻る", () => {
    const { edits, type, wait, save, leave, controls, text } = setup();
    type("h1", "今");
    wait();
    type("h1", "今の気分");
    wait();
    expect(edits.map((message) => message.ops[0])).toEqual([
      { op: "set", key: "h1", text: "今", was: "今日の気分は？" },
      { op: "set", key: "h1", text: "今の気分", was: "今" },
    ]);
    save(edits[0]);
    save(edits[1]);
    expect(text("h1")).toBe("今の気分");
    leave("h1");
    act(() => controls().undo());
    expect(text("h1")).toBe("今日の気分は？");
    expect(controls().canUndo).toBe(false);
  });

  it("届かないまま切れた文は、入り直した後に送り直す", () => {
    const { edits, type, wait, leave, connect, snapshot, text, save } = setup();
    type("h1", "切れかけの文");
    wait();
    leave("h1");
    connect(false);
    snapshot();
    connect(true);
    expect(text("h1")).toBe("切れかけの文");
    expect(edits).toHaveLength(2);
    save();
    expect(text("h1")).toBe("切れかけの文");
  });

  it("届いていた文は、返事が来る前に切れても送り直さない", () => {
    const { edits, type, wait, other, connect, snapshot, text } = setup();
    type("h1", "届いた文");
    wait();
    other("h1", "届いた文", false);
    connect(false);
    snapshot();
    connect(true);
    expect(text("h1")).toBe("届いた文");
    expect(edits).toHaveLength(1);
  });

  it("切れている間にほかの人が直した文は上書きせず、本人が選ぶ", () => {
    const mine = setup();
    mine.type("h1", "私の古い書きかけ");
    mine.connect(false);
    mine.leave("h1");
    mine.other("h1", "ほかの人の文", false);
    mine.snapshot();
    mine.connect(true);
    expect(mine.edits).toEqual([]);
    expect(mine.controls().refused).toEqual(["h1"]);
    expect(mine.text("h1")).toBe("私の古い書きかけ");
    act(() => mine.controls().resolveText("h1", true));
    expect(mine.edits.at(-1)?.ops).toEqual([
      { op: "set", key: "h1", text: "私の古い書きかけ", was: "ほかの人の文" },
    ]);

    const theirs = setup();
    theirs.type("h1", "やめる文");
    theirs.connect(false);
    theirs.other("h1", "ほかの人の文", false);
    theirs.snapshot();
    theirs.connect(true);
    theirs.wait();
    act(() => theirs.controls().resolveText("h1", false));
    expect(theirs.text("h1")).toBe("ほかの人の文");
    expect(theirs.edits).toEqual([]);
  });

  it("ほぼ同時に書き始めて先を越されたら、送らずに持ち、空いたら続きを送る", () => {
    const { edits, type, wait, taken, leave, text } = setup();
    type("h1", "後から来た文");
    taken("h1");
    wait();
    leave("h1");
    expect(edits).toEqual([]);
    expect(text("h1")).toBe("後から来た文");
    taken();
    expect(edits.at(-1)?.ops[0]).toMatchObject({ text: "後から来た文" });
  });

  it("印が届く前に送って断られた文も消さず、空いたら送り直す", () => {
    const { edits, type, wait, taken, refuse, leave, text } = setup();
    type("h1", "断られた文");
    wait();
    taken("h1");
    refuse();
    leave("h1");
    expect(text("h1")).toBe("断られた文");
    expect(edits).toHaveLength(1);
    taken();
    expect(edits).toHaveLength(2);
  });

  it("保存した後もその欄にいる間に、ほかの人が直したら、その文が見える", () => {
    const { type, wait, save, other, leave, text } = setup();
    type("h1", "私の文");
    wait();
    save();
    wait(TOUCH_IDLE_MS * 2);
    other("h1", "ほかの人の文");
    expect(text("h1")).toBe("ほかの人の文");
    leave("h1");
    expect(text("h1")).toBe("ほかの人の文");
  });

  it("足したばかりの選択肢にも、返事を待たずに打てる", () => {
    const { controls, edits, type, leave, save, text } = setup();
    act(
      () =>
        void controls().edit([
          {
            op: "add-item",
            partId: "c1",
            index: 3,
            item: { id: "n1", text: "" },
          },
        ]),
    );
    type("c1.n1", "辛い物");
    expect(text("c1.n1")).toBe("辛い物");
    leave("c1.n1");
    expect(edits).toHaveLength(1);
    save();
    expect(edits.at(-1)?.ops[0]).toMatchObject({ text: "辛い物", was: "" });
  });

  it("部品ごと消えた文は、片付けて送らない", () => {
    const { edits, controls, type, connect, receive } = setup();
    type("h1", "消える文");
    connect(false);
    const pages = touchPagesFixture();
    pages[0]?.parts.shift();
    receive({
      type: "snapshot",
      touchScreens: [{ cardId, revision: 9, pages }],
    });
    connect(true);
    expect(edits).toEqual([]);
    expect(controls().refused).toEqual([]);
  });
});

describe("切断と元に戻す", () => {
  it("返事が来る前に切れた「元に戻す」は、もう一度押せる", () => {
    const { controls, save, connect, snapshot, text } = setup();
    act(() => void controls().edit([{ op: "set", key: "h1", text: "私の文" }]));
    save();
    act(() => controls().undo());
    connect(false);
    snapshot();
    connect(true);
    expect(text("h1")).toBe("私の文");
    act(() => controls().undo());
    expect(text("h1")).toBe("今日の気分は？");
  });
});

describe("自分の AI の直し", () => {
  const answered = {
    id: "71111111-1111-4111-8111-111111111111",
    kind: "touch-edit",
    cardId,
    partId: "c1",
    message: "短く",
    status: "answered",
    reply: "短くしました",
    createdAt: 1,
    undo: [
      { op: "remove", partId: "n1" },
      { op: "set", key: "c1.o1", text: "がっつり", was: "肉" },
      { op: "set", key: "h1", text: "今日の気分は？", was: "気分は？" },
    ],
  };
  const note = { id: "n1", kind: "body" as const, text: "足した文" };

  it("「元に戻す」で前の形に戻り、その後に人が直した文だけは残す。同じ知らせが 2 度来ても 1 回分", () => {
    const { controls, receive, other, text, save, send } = setup();
    other("c1.o1", "肉");
    other("h1", "気分は？");
    receive({ type: "card-requests:updated", requests: [answered] });
    receive({ type: "card-requests:updated", requests: [answered] });
    other("h1", "人が直した");
    act(() => controls().undo());
    // 依頼の ID で送り、読み直した後にもう一度戻せる物として届かないようにする。
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ operationId: answered.id }),
    );
    save();
    expect(text("c1.o1")).toBe("がっつり");
    expect(text("h1")).toBe("人が直した");
    expect(controls().canUndo).toBe(false);
  });

  it("戻したと分かれば、返事の前に切れていても、ほかのタブでも、もう一度戻せる物に残さない", () => {
    const { controls, receive, other, connect } = setup();
    const used = [{ ...answered, undo: [] }];
    const pages = applyTouchOps(touchPagesFixture(), [
      { op: "set", key: "c1.o1", text: "肉" },
    ])?.pages;
    other("c1.o1", "肉");
    receive({ type: "card-requests:updated", requests: [answered] });
    act(() => controls().undo());
    connect(false);
    // 戻した後に、ほかの人がまた同じ文へ直していても。
    receive({
      type: "snapshot",
      touchScreens: [{ cardId, revision: 9, pages }],
      cardRequests: used,
    });
    connect(true);
    expect(controls().canUndo).toBe(false);

    const tab = setup();
    tab.other("c1.o1", "肉");
    tab.receive({ type: "card-requests:updated", requests: [answered] });
    expect(tab.controls().canUndo).toBe(true);
    tab.receive({ type: "card-requests:updated", requests: used });
    expect(tab.controls().canUndo).toBe(false);

    // 2 つのタブで同時に押し、こちらの分が後から断られたときも。
    const late = setup();
    late.other("c1.o1", "肉");
    late.receive({ type: "card-requests:updated", requests: [answered] });
    act(() => late.controls().undo());
    late.receive({ type: "card-requests:updated", requests: used });
    late.receive({ type: "error", operationId: answered.id });
    expect(late.controls().canUndo).toBe(false);
  });

  it("入り直した後でも戻せ、足した部品も消える", () => {
    const { controls, receive } = setup();
    const pages = applyTouchOps(touchPagesFixture(), [
      { op: "insert", pageId: "s1", index: 2, part: note },
    ])?.pages;
    receive({
      type: "snapshot",
      touchScreens: [{ cardId, revision: 5, pages }],
      cardRequests: [answered],
    });
    act(() => controls().undo());
    expect(controls().pages[0]?.parts.some((part) => part.id === "n1")).toBe(
      false,
    );
  });
});

describe("書いている印", () => {
  it("ほかの人が書き終えるのを待って打つと、その時に付く", () => {
    const { marks, taken, controls } = setup();
    taken("h1");
    act(() => controls().focusText("h1"));
    expect(marks).toEqual([]);
    taken();
    act(() => controls().typeText("h1", "続き", false));
    expect(marks).toEqual(["h1"]);
  });

  it("欄にいても手が止まったら外し、また打つと付け直す", () => {
    const { marks, type, wait } = setup();
    type("h1", "途中");
    wait(TOUCH_IDLE_MS * 2);
    expect(marks.at(-1)).toBeNull();
    const count = marks.length;
    wait(TOUCH_IDLE_MS);
    expect(marks).toHaveLength(count);
    type("h1", "途中から");
    expect(marks.at(-1)).toBe("h1");
  });

  it("欄を離れたとき、送ってから外す", () => {
    const { send, type, leave } = setup();
    type("h1", "書いた");
    leave("h1");
    expect(send.mock.calls.map(([message]) => message.type).slice(-2)).toEqual([
      "touch-screen:edit",
      "touch-screen:writing",
    ]);
  });
});

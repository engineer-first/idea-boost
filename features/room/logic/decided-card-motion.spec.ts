import { afterEach, describe, expect, it, vi } from "vitest";
import { gatherNotes } from "./decided-card-motion";

function boardNote(id: string, content: string): HTMLElement {
  // 2 軸マップや小さい表示の付箋は、大きな字の 1 行だけにして「…」で省いている。
  const note = document.createElement("div");
  note.dataset.slot = "sticky-note";
  note.dataset.noteId = id;
  const body = document.createElement("p");
  body.dataset.testid = "note-card-clamped-body";
  body.style.fontSize = "52px";
  body.style.lineHeight = "79px";
  body.style.setProperty("-webkit-line-clamp", "1");
  body.textContent = content;
  note.append(body);
  note.getBoundingClientRect = () => new DOMRect(40, 40, 46, 34);
  document.body.append(note);
  return note;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("決まったアイデアの見せ場で集める付箋", () => {
  it("盤面で本文を省いていても、大きく見せる決めた 1 枚は読める字の大きさで全文を出す", () => {
    const source = boardNote("decided", "空き時間カレンダー共有");
    boardNote("other", "5分相談");
    const layer = document.createElement("div");
    document.body.append(layer);

    const { cancel } = gatherNotes(
      layer,
      [
        { id: "other", color: "#fff", decided: false },
        { id: "decided", color: "#fff", decided: true },
      ],
      "note",
    );

    const [other, decided] = [...layer.querySelectorAll("p")];
    expect(decided?.textContent).toBe("空き時間カレンダー共有");
    expect(decided?.style.fontSize).toBe("16px");
    expect(decided?.style.lineHeight).toBe("24px");
    expect(decided?.style.getPropertyValue("-webkit-line-clamp")).toBe("5");
    // 小さいまま集まる付箋と、盤面に残る元の付箋は変えない。
    expect(other?.style.fontSize).toBe("52px");
    expect(source.querySelector("p")?.style.fontSize).toBe("52px");
    cancel();
  });
});

import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { prdCaretFrom, prdCaretSelection } from "./prd-caret";

describe("prdCaret", () => {
  it("ほかの人が前に文字を足しても、打っていた文字の後ろの位置を保つ", () => {
    const doc = new Y.Doc();
    const text = doc.getText("problem");
    text.insert(0, "仲間が見つからない");
    const caret = prdCaretFrom("problem", text, { anchor: 3, head: 3 });
    text.insert(0, "空きコマに");
    expect(prdCaretSelection(caret, doc)).toEqual({ anchor: 8, head: 8 });
  });
});

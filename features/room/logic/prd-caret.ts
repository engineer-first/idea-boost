import * as Y from "yjs";
import type { PrdSectionKey } from "@/contracts/outcome-prd";

/**
 * PRD で打っていた節とカーソル。開き方（盤面の札・横・全画面）を変えても同じ所から打てるよう、
 * ほかの人が前に文字を足しても位置がずれない Yjs の相対位置で持つ。
 */
export type PrdCaret = {
  section: PrdSectionKey;
  anchor: Y.RelativePosition;
  head: Y.RelativePosition;
};

export function prdCaretFrom(
  section: PrdSectionKey,
  text: Y.Text,
  selection: { anchor: number; head: number },
): PrdCaret {
  return {
    section,
    anchor: Y.createRelativePositionFromTypeIndex(text, selection.anchor),
    head: Y.createRelativePositionFromTypeIndex(text, selection.head),
  };
}

/** 今の本文での位置。文書が違えば null。 */
export function prdCaretSelection(
  caret: PrdCaret,
  doc: Y.Doc,
): { anchor: number; head: number } | null {
  const anchor = Y.createAbsolutePositionFromRelativePosition(
    caret.anchor,
    doc,
  );
  const head = Y.createAbsolutePositionFromRelativePosition(caret.head, doc);
  if (!anchor || !head) return null;
  return { anchor: anchor.index, head: head.index };
}

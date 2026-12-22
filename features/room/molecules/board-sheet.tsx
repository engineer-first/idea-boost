"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";

export type BoardSheetProps = {
  /** 読み上げで伝えるシートの名前。 */
  label: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
  /**
   * 開く前の場所が無い（大きなカードで直した後に開き直したなど）ときに、閉じたらフォーカスを戻す先。
   */
  returnFocusTo?: () => HTMLElement | null;
};

// スマホ縦で、タップで選んだ付箋の操作を出す下のシート。
// 「付箋をタップで選ぶ → 下のシートで操作する」の型を、どのステップでもこの部品でそろえる。
// 盤面を見せたまま操作できるよう非モーダルにし、ほかの付箋をタップすれば中身が入れ替わる。
// 盤面の押下の取り扱い（パン・範囲選択）に巻き込まないよう、native の操作部品として印を付ける。
// notes・dot-vote から room は import できないので、シートは room の templates で組み立てる。
// 開く札はスマホ縦で縦にスクロールする列の中にもあるので、切り取られないよう body に出す。
export function BoardSheet({
  label,
  onClose,
  children,
  testId = "board-sheet",
  returnFocusTo,
}: BoardSheetProps) {
  const t = useTranslations("app.boardSheet");
  const sheetRef = useRef<HTMLElement>(null);
  // 付箋の長押しで開いたとき、指はまだ離れていない。その指でシートの文字を選ばせない（iPhone のコピー・つまみ）。
  // シートを押し始めたら、今までどおり文字を選べる。
  const [isPressed, setIsPressed] = useState(false);
  const returnFocusToRef = useRef(returnFocusTo);
  returnFocusToRef.current = returnFocusTo;
  // 開いたらシートへフォーカスを移し、読み上げとキーボードで続けて操作できるようにする。
  // 閉じたら開く前の場所（押した付箋など）へ戻す。開く前の場所が無ければ returnFocusTo の先へ戻す。
  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    sheetRef.current?.focus({ preventScroll: true });
    return () => {
      const sheet = sheetRef.current;
      const active = document.activeElement;
      const focusWasInSheet =
        active === null ||
        active === document.body ||
        sheet?.contains(active) === true;
      if (!focusWasInSheet) return;
      const target = opener?.isConnected
        ? opener
        : (returnFocusToRef.current?.() ?? null);
      target?.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <section
      ref={sheetRef}
      role="dialog"
      aria-modal="false"
      aria-label={label}
      tabIndex={-1}
      data-testid={testId}
      data-board-native-control=""
      className={`pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex max-h-[70dvh] flex-col rounded-t-xl bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-tool outline-none ${
        isPressed
          ? ""
          : "select-none [-webkit-touch-callout:none] [&_input]:select-text [&_textarea]:select-text"
      }`}
      onPointerDownCapture={() => setIsPressed(true)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onClose();
      }}
    >
      {/* つまみは引き出せる見た目の手がかり。閉じるはつまみと同じ段の右に置き、本文に重ねない。 */}
      <div className="relative flex h-11 shrink-0 justify-center pt-2">
        <span
          aria-hidden="true"
          className="h-1 w-10 rounded-full bg-line-strong"
        />
        <Hint label={t("close")}>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            aria-label={t("close")}
            // 指で押しやすい 44px 角にし、アイコンはシートの主ボタンと同じ 20px にそろえる。
            className="absolute top-0 right-1 size-11 [&_svg:not([class*='size-'])]:size-5"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </Button>
        </Hint>
      </div>
      <div className="min-h-0 overflow-y-auto px-4">{children}</div>
    </section>,
    document.body,
  );
}

export type BoardSheetNoteProps = {
  color: NoteColor;
  content: string;
  /** 本文が空のときに出す言葉。 */
  placeholder: string;
};

// シートの中で、どの付箋を操作しているかを作者色の紙と全文で示す。名前は出さない。
export function BoardSheetNote({
  color,
  content,
  placeholder,
}: BoardSheetNoteProps) {
  const style = NOTE_COLOR_STYLES[color];
  return (
    <p
      data-testid="board-sheet-note"
      className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-note p-3 text-base"
      style={{
        backgroundColor: style.backgroundColor,
        color: style.foregroundColor,
      }}
    >
      {content || placeholder}
    </p>
  );
}

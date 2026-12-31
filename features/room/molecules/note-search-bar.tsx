"use client";

import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type MouseEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { useKeyboardInset } from "../logic/use-keyboard-inset";

export type NoteSearchBarProps = {
  /** スマホ縦。画面の下（キーボードのすぐ上）に置き、Enter ではキーボードをしまう。 */
  phone: boolean;
  /** 見ている当たりが前から何枚目か。0 なら、どの当たりも見ていない。 */
  position: number;
  count: number;
  /** 言葉では当たらず、意味の近い付箋を出している。 */
  near?: boolean;
  /** 意味の近い付箋を探している。 */
  seeking?: boolean;
  /** 見ている当たりの言葉。画面には出さず、読み上げだけで伝える。 */
  currentText?: string | null;
  /** composing は、日本語入力の変換の途中。前の結果を残したときは false を返す。 */
  onSearch: (query: string, composing: boolean) => boolean;
  onStep: (direction: 1 | -1) => void;
  onClose: () => void;
  /** キーボードの高さが変わり、欄の場所を置き直した。 */
  onKeyboardChange?: () => void;
};

// 打つ手が止まってから探すまでの時間。
const SEARCH_DELAY_MS = 150;
const EDGE = 12;

/** 付箋を探す欄。打つと当たりへ動き、矢印で前後の当たりへ送る。 */
export function NoteSearchBar({
  phone,
  position,
  count,
  near = false,
  seeking = false,
  currentText,
  onSearch,
  onStep,
  onClose,
  onKeyboardChange,
}: NoteSearchBarProps) {
  const t = useTranslations("app.boardSearch");
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 答えを出し終えた言葉があるか。打つ前と消した後は、枚数も「なし」も出さない。
  const [searched, setSearched] = useState(false);
  const inset = useKeyboardInset(phone);

  // iPhone は、押した操作の中でフォーカスを移さないとキーボードを出さない。
  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );
  const reportKeyboard = useEffectEvent(() => onKeyboardChange?.());
  const insetRef = useRef(inset);
  useEffect(() => {
    if (insetRef.current === inset) return;
    insetRef.current = inset;
    reportKeyboard();
  }, [inset]);

  const search = useEffectEvent((composing: boolean) => {
    timerRef.current = null;
    const query = inputRef.current?.value ?? "";
    if (onSearch(query, composing)) setSearched(query.trim() !== "");
  });
  const schedule = (composing: boolean) => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => search(composing), SEARCH_DELAY_MS);
  };
  // ボタンを押しても入力欄からフォーカスを外さず、キーボードを出したままにする。
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  const iconButton = "h-11 w-10 [&_svg:not([class*='size-'])]:size-5";

  return (
    <search
      className={`board-hud pointer-events-auto flex h-[3.375rem] items-center gap-0.5 rounded-xl border border-border bg-background pr-1 pl-3 shadow-tool ${
        phone ? "fixed inset-x-3 z-50" : "w-[26.25rem] max-w-full"
      }`}
      style={phone ? { bottom: inset + EDGE } : undefined}
      data-testid="note-search-bar"
      data-cursor-private="true"
      // 前後・閉じるのボタンにいるときの Escape も、盤面へ渡さずに検索を閉じる。
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <Search aria-hidden="true" className="size-5 shrink-0" />
      <input
        ref={inputRef}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={t("open")}
        className="h-11 w-0 min-w-0 flex-1 bg-transparent px-1.5 text-base outline-none"
        onChange={(event) =>
          schedule((event.nativeEvent as InputEvent).isComposing === true)
        }
        onCompositionEnd={() => schedule(false)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (timerRef.current !== null) {
            clearTimeout(timerRef.current);
            search(false);
          } else if (!phone) onStep(event.shiftKey ? -1 : 1);
          if (phone) event.currentTarget.blur();
        }}
      />
      <output
        className="px-1 text-sm whitespace-nowrap text-muted-foreground tabular-nums"
        aria-live="polite"
      >
        {searched && near ? (
          <span
            className={
              // スマホ縦は欄が狭いので、上に浮かせる。PC は上に道具箱があるので、欄の中に置く。
              phone
                ? "absolute bottom-full left-0 mb-2 rounded-full bg-background px-3 py-1 font-bold text-foreground shadow-tool"
                : "mr-2 text-foreground"
            }
          >
            {t("near")}{" "}
          </span>
        ) : null}
        {!searched ? (
          ""
        ) : count > 0 ? (
          `${position}/${count}`
        ) : seeking ? (
          <LoaderCircle
            aria-hidden="true"
            data-testid="note-search-seeking"
            className="size-5 motion-safe:animate-spin"
          />
        ) : (
          t("none")
        )}
        {searched && currentText ? (
          <span className="sr-only"> {currentText}</span>
        ) : null}
      </output>
      {count > 1 || (count === 1 && position === 0) ? (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={iconButton}
            aria-label={t("previous")}
            onMouseDown={keepFocus}
            onClick={() => onStep(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={iconButton}
            aria-label={t("next")}
            onMouseDown={keepFocus}
            onClick={() => onStep(1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={iconButton}
        aria-label={t("close")}
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
    </search>
  );
}

/** 検索で動く前の位置と倍率へ、自分の画面を戻す。 */
export function NoteSearchReturnButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("app.boardSearch");
  return (
    <Button
      type="button"
      variant="outline"
      className="pointer-events-auto h-11 gap-1.5 rounded-full pr-3.5 pl-3 text-sm font-bold shadow-tool [&_svg:not([class*='size-'])]:size-5"
      data-testid="note-search-return"
      onClick={onClick}
    >
      <Undo2 aria-hidden="true" />
      {t("returnHome")}
    </Button>
  );
}

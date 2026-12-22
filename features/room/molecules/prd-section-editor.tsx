"use client";

import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import type { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { PRD_SECTION_BODY_MAX } from "@/contracts/outcome-prd";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  closePrdSlash,
  type PrdSlashKey,
  type PrdSlashState,
  prdLiveMarkdown,
  prdSlashField,
  prdSlashRange,
} from "../logic/prd-live-markdown";
import {
  applyPrdSlashFormat,
  filterPrdSlashItems,
  isPrdSlashFormatId,
  PRD_SLASH_FORMAT_IDS,
  PRD_SLASH_KEYWORDS,
  type PrdSlashRoomId,
} from "../logic/prd-markdown";
import {
  PrdSlashMenu,
  type PrdSlashMenuItem,
  prdSlashOptionId,
} from "./prd-slash-menu";

/** 「/」から入れられる、このルームで決めたことと自分の AI の入口。空の項目は一覧に出さない。 */
export type PrdSlashSource = {
  issue?: string;
  question?: string;
  idea?: string;
  /** 自分の AI をつなぐ案内を開く。無ければ一覧に出さない。 */
  onAskAi?: () => void;
};

export type PrdSectionEditorProps = {
  /** 節の本文。ほかの人の打った文字もここへ届く。 */
  text: Y.Text;
  /** 相手のカーソル。無ければ自分のカーソルも送らない。 */
  awareness: Awareness | null;
  labelledBy: string;
  describedBy?: string;
  /** 開いた直後に入力欄へ移る。 */
  autoFocus?: boolean;
  /** 書けなくなった（サーバーが閉じた）とき。本文は読めるまま残す。 */
  readOnly?: boolean;
  /** 「/」から入れる決めた内容。 */
  slash?: PrdSlashSource;
  /** 開いた直後に置くカーソル（別の開き方で打っていた位置）。autoFocus と一緒に使う。 */
  initialSelection?: { anchor: number; head: number };
  /** この欄で打っている間、カーソルが動くたびに知らせる。 */
  onSelectionChange?: (selection: { anchor: number; head: number }) => void;
};

// 色は DESIGN.md の名前（CSS 変数）で書く。相手のカーソルの色は付箋の色で、y-codemirror.next が当てる。
const theme = EditorView.theme({
  "&": { fontSize: "inherit", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  // 折り返すので横にはみ出さない。1 行目の相手の名前の札が欄の上に出られるよう、切り取らない。
  ".cm-scroller": {
    fontFamily: "inherit",
    // 本文の行の高さは、置く所（outcome-prd-view.module.css）が決める。
    lineHeight: "var(--prd-leading, 1.75rem)",
    overflow: "visible",
  },
  ".cm-content": { padding: "0", minHeight: "1.75rem", caretColor: "auto" },
  ".cm-line": { padding: "0" },
  // 相手の名前は、触れなくても常に出す（誰がどこを書いているかを見せる）。
  // 白地に本文色で読みやすくし、縁をカーソルと同じ色（border-color を受け継ぐ）にする。
  // 下の文字を押せるよう札はクリックを通し、長い名前は省略して横にはみ出さない。
  ".cm-ySelectionInfo": {
    opacity: "1",
    color: "var(--foreground)",
    backgroundColor: "var(--background)",
    border: "1px solid",
    borderColor: "inherit",
    fontFamily: "inherit",
    fontSize: "0.75rem",
    borderRadius: "0.25rem",
    top: "-1.25rem",
    padding: "0 0.25rem",
    pointerEvents: "none",
    maxWidth: "8rem",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  ".cm-ySelectionCaret": { borderLeftWidth: "2px", borderRightWidth: "0" },
  // 打ちながら変わる Markdown の見た目。記号は隠し、見出し・点・四角・線で見せる。
  ".cm-line.cm-prd-h1": {
    fontSize: "1.5rem",
    lineHeight: "2.25rem",
    fontWeight: "700",
    paddingTop: "0.5rem",
  },
  ".cm-line.cm-prd-h2": {
    fontSize: "1.25rem",
    lineHeight: "2rem",
    fontWeight: "700",
    paddingTop: "0.375rem",
  },
  ".cm-line.cm-prd-h3": {
    fontSize: "1.125rem",
    lineHeight: "1.75rem",
    fontWeight: "700",
    paddingTop: "0.25rem",
  },
  // 折り返した 2 行目も、点・四角の後ろにそろえる。
  ".cm-line.cm-prd-li": { paddingLeft: "1.5rem", textIndent: "-1.5rem" },
  ".cm-prd-bullet, .cm-prd-checkbox": {
    display: "inline-flex",
    width: "1.5rem",
    justifyContent: "center",
    textIndent: "0",
  },
  ".cm-prd-bullet": { color: "var(--muted-foreground)" },
  ".cm-prd-checkbox input": {
    width: "1rem",
    height: "1rem",
    margin: "0",
    cursor: "pointer",
    accentColor: "var(--primary)",
    verticalAlign: "-0.125rem",
  },
  ".cm-line.cm-prd-done": {
    color: "var(--muted-foreground)",
    textDecoration: "line-through",
  },
  ".cm-line.cm-prd-quote": {
    borderLeft: "3px solid var(--border)",
    paddingLeft: "0.75rem",
    color: "var(--muted-foreground)",
  },
  ".cm-prd-hr": {
    display: "inline-block",
    width: "100%",
    verticalAlign: "middle",
    borderTop: "1px solid var(--border)",
  },
  ".cm-line.cm-prd-fence, .cm-line.cm-prd-code": {
    fontFamily: "var(--font-mono)",
    backgroundColor: "var(--muted)",
    paddingLeft: "0.75rem",
    paddingRight: "0.75rem",
  },
  ".cm-line.cm-prd-fence": {
    fontSize: "0.75rem",
    color: "var(--muted-foreground)",
  },
  ".cm-line.cm-prd-code": { fontSize: "0.875rem" },
  ".cm-prd-strong": { fontWeight: "700" },
  ".cm-prd-syntax": { color: "var(--muted-foreground)" },
  ".cm-prd-placeholder": {
    color: "var(--muted-foreground)",
    pointerEvents: "none",
  },
  ".cm-prd-placeholder::before": { content: "attr(data-placeholder)" },
  // 書き方の案内は、書いている節にだけ出す（どの節にも同じ文が並ぶと文書が読みにくい）。
  "&:not(.cm-focused) .cm-prd-placeholder": { display: "none" },
  // 表：区切りの | は隠し、セルを罫線で囲む。列の幅は入力欄が行ごとに付ける。
  ".cm-line.cm-prd-table": { display: "flex", alignItems: "stretch" },
  ".cm-line.cm-prd-table-head": { fontWeight: "600" },
  ".cm-line.cm-prd-table-head .cm-prd-cell": {
    backgroundColor: "var(--muted)",
    borderTopWidth: "1px",
  },
  ".cm-line.cm-prd-table-rule": { height: "0", overflow: "hidden" },
  ".cm-prd-cell": {
    flex: "0 0 auto",
    boxSizing: "border-box",
    minWidth: "0",
    // セルの文の前後には Markdown の空白が 1 つずつあるので、左右の余白はその分だけ狭くする。
    padding: "0.125rem 0.375rem 0.125rem 0.25rem",
    borderColor: "var(--border)",
    borderStyle: "solid",
    borderWidth: "0 1px 1px 0",
    overflowWrap: "anywhere",
  },
  ".cm-prd-cell:first-of-type": { borderLeftWidth: "1px" },
  ".cm-prd-table-add": {
    color: "var(--muted-foreground)",
    borderRadius: "0.25rem",
    lineHeight: "1",
    cursor: "pointer",
  },
  ".cm-prd-table-add:hover, .cm-prd-table-add:focus-visible": {
    color: "var(--foreground)",
    backgroundColor: "var(--muted)",
  },
  ".cm-prd-table-add-column": {
    flex: "0 0 auto",
    alignSelf: "center",
    width: "1.5rem",
    height: "1.5rem",
    marginLeft: "0.25rem",
  },
  ".cm-prd-table-add-row": {
    display: "block",
    width: "1.5rem",
    height: "1.5rem",
    marginBottom: "0.25rem",
  },
});

// 自分が打った・貼った分だけを上限で止める。届いた文字（サーバーが上限で切る）は止めない。
const limit = EditorState.changeFilter.of(
  (transaction) =>
    !transaction.isUserEvent("input") ||
    transaction.newDoc.length <= PRD_SECTION_BODY_MAX ||
    transaction.newDoc.length <= transaction.startState.doc.length,
);

// 相手の名前の札は本文の文字ではないので、読み上げから外す（札は描き直されるたびに付け直す）。
const hideCaretLabels = EditorView.updateListener.of((update) => {
  for (const caret of update.view.contentDOM.querySelectorAll(
    ".cm-ySelectionCaret:not([aria-hidden])",
  ))
    caret.setAttribute("aria-hidden", "true");
});

const ROOM_IDS: readonly Exclude<PrdSlashRoomId, "ask-ai">[] = [
  "issue",
  "question",
  "idea",
];

/**
 * PRD の 1 つの節を、ほかの人と同じ文を同時に打てる入力欄。相手のカーソルと名前も出す。
 * Markdown の記号は打った瞬間に見出し・点・四角に変わり、「/」で書式や決めた内容を呼べる。
 * 文書には Markdown の文のまま入るので、各自の AI（MCP）が読み書きする形は変わらない。
 */
export function PrdSectionEditor({
  text,
  awareness,
  labelledBy,
  describedBy,
  autoFocus = false,
  readOnly = false,
  slash,
  initialSelection,
  onSelectionChange,
}: PrdSectionEditorProps) {
  const t = useTranslations("app.outcomePrd.editor");
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // 作り直した入力欄にも読み上げの結びつけを付け直すため、今の入力欄を状態でも持つ。
  const [view, setView] = useState<EditorView | null>(null);
  const focusOnMount = useRef(autoFocus);
  const selectionOnMount = useRef(initialSelection);
  // 開いた直後に戻す位置。最初に入ったときに、ブラウザが頭へ置いたカーソルをこの位置へ直す。
  const restoreOnFocus = useRef<{ anchor: number; head: number } | null>(null);
  const selectionListener = useRef(onSelectionChange);
  selectionListener.current = onSelectionChange;
  const menuId = useId();
  const [menu, setMenu] = useState<PrdSlashState | null>(null);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({});

  const allItems = useMemo((): PrdSlashMenuItem[] => {
    const format = PRD_SLASH_FORMAT_IDS.map((id) => ({
      id,
      label: t(`items.${id}`),
      keywords: PRD_SLASH_KEYWORDS[id],
    }));
    const room = ROOM_IDS.flatMap((id) => {
      const content = slash?.[id]?.trim();
      return content
        ? [
            {
              id,
              label: t(`items.${id}`),
              keywords: PRD_SLASH_KEYWORDS[id],
              preview: content,
            },
          ]
        : [];
    });
    const ai = slash?.onAskAi
      ? [
          {
            id: "ask-ai" as const,
            label: t("items.ask-ai"),
            keywords: PRD_SLASH_KEYWORDS["ask-ai"],
          },
        ]
      : [];
    return [...format, ...room, ...ai];
  }, [t, slash]);
  const items = useMemo(
    () => (menu ? filterPrdSlashItems(allItems, menu.query) : []),
    [allItems, menu],
  );
  const open = menu?.armed === true && items.length > 0;

  // 一覧は入力欄の外（React）に出すので、キーと選んだ時の処理は最新の値を参照で渡す。
  const pick = useCallback(
    (item: PrdSlashMenuItem) => {
      const view = viewRef.current;
      if (!view) return;
      const range = prdSlashRange(view.state);
      if (!range) return;
      const close = closePrdSlash.of(null);
      if (isPrdSlashFormatId(item.id)) {
        const line = view.state.doc.lineAt(range.from);
        const doc = view.state.doc;
        const previousLine =
          line.number > 1 ? doc.line(line.number - 1).text : "";
        const nextLine =
          line.number < doc.lines ? doc.line(line.number + 1).text : null;
        const result = applyPrdSlashFormat(
          line.text,
          { from: range.from - line.from, to: range.to - line.from },
          item.id,
          previousLine,
          nextLine,
        );
        view.dispatch({
          changes: result.changes.map((change) => ({
            from: line.from + change.from,
            to: line.from + change.to,
            insert: change.insert,
          })),
          selection: { anchor: line.from + result.cursor },
          effects: close,
          userEvent: "input.slash",
          scrollIntoView: true,
        });
      } else if (item.id === "ask-ai") {
        view.dispatch({
          changes: { from: range.from, to: range.to },
          effects: close,
          userEvent: "input.slash",
        });
        slash?.onAskAi?.();
      } else {
        const content = slash?.[item.id]?.trim() ?? "";
        view.dispatch({
          changes: { from: range.from, to: range.to, insert: content },
          selection: { anchor: range.from + content.length },
          effects: close,
          userEvent: "input.slash",
          scrollIntoView: true,
        });
      }
      void captureAnalyticsEvent("prd_slash_selected", { item: item.id });
      if (item.id !== "ask-ai") view.focus();
    },
    [slash],
  );
  const keyHandler = useRef<(key: PrdSlashKey) => boolean>(() => false);
  keyHandler.current = (key) => {
    if (!open) return false;
    if (key === "ArrowDown" || key === "ArrowUp") {
      const step = key === "ArrowDown" ? 1 : -1;
      setActive((current) => (current + step + items.length) % items.length);
      return true;
    }
    const item = items[Math.min(active, items.length - 1)];
    if (!item) return false;
    pick(item);
    return true;
  };

  const texts = useMemo(
    () => ({
      placeholder: t("placeholder"),
      done: t("done"),
      addRow: t("addRow"),
      addColumn: t("addColumn"),
    }),
    [t],
  );

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    const undoManager = new Y.UndoManager(text);
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          prdLiveMarkdown({
            undoManager,
            ...texts,
            onSlashKey: (key) => keyHandler.current(key),
            onTableExtend: (direction) =>
              void captureAnalyticsEvent("prd_table_extended", { direction }),
          }),
          yCollab(text, awareness, { undoManager }),
          keymap.of(yUndoManagerKeymap),
          EditorView.lineWrapping,
          // 自分で押して入ったなら、押した所を優先する。
          EditorView.domEventHandlers({
            pointerdown: () => {
              restoreOnFocus.current = null;
              return false;
            },
          }),
          EditorView.contentAttributes.of({
            "aria-labelledby": labelledBy,
            "aria-multiline": "true",
            "aria-readonly": String(readOnly),
            ...(describedBy ? { "aria-describedby": describedBy } : {}),
          }),
          limit,
          theme,
          hideCaretLabels,
          EditorView.updateListener.of((update) => {
            const next = update.state.field(prdSlashField);
            if (next !== update.startState.field(prdSlashField)) setMenu(next);
            // 共同編集の部品はフォーカスが外れてもカーソルを配り続けるので、外れたら外す。
            // 残すと、打った後に離れた人も「一緒に書いている人」に出続ける。
            if (
              update.focusChanged &&
              !update.view.hasFocus &&
              awareness?.getLocalState()?.cursor != null
            )
              awareness.setLocalStateField("cursor", null);
            const restore = restoreOnFocus.current;
            if (restore && update.view.hasFocus && update.focusChanged) {
              // 入った直後はブラウザがカーソルを頭へ置くので、覚えていた位置へもう一度置く。
              restoreOnFocus.current = null;
              queueMicrotask(() => {
                // 待つ間にほかの人が消していても、本文の中に収める。
                const length = update.view.state.doc.length;
                update.view.dispatch({
                  selection: {
                    anchor: Math.min(restore.anchor, length),
                    head: Math.min(restore.head, length),
                  },
                  scrollIntoView: true,
                });
              });
              return;
            }
            if (
              update.view.hasFocus &&
              (update.selectionSet || update.focusChanged || update.docChanged)
            ) {
              const { anchor, head } = update.state.selection.main;
              selectionListener.current?.({ anchor, head });
            }
          }),
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ],
      }),
    });
    viewRef.current = view;
    setView(view);
    if (focusOnMount.current) {
      // 開いた直後の 1 回だけ。開発時の StrictMode は作り直しをすぐもう 1 回するので、それが済んでから外す。
      queueMicrotask(() => {
        focusOnMount.current = false;
        selectionOnMount.current = undefined;
      });
      const selection = selectionOnMount.current;
      if (selection) {
        const length = view.state.doc.length;
        const restore = {
          anchor: Math.min(selection.anchor, length),
          head: Math.min(selection.head, length),
        };
        view.dispatch({ selection: restore, scrollIntoView: true });
        restoreOnFocus.current = restore;
      }
      view.focus();
    }
    return () => {
      viewRef.current = null;
      setView(null);
      setMenu(null);
      view.destroy();
      undoManager.destroy();
    };
  }, [text, awareness, labelledBy, describedBy, readOnly, texts]);

  // 開いたときと絞り込むたびに、先頭の項目を選ぶ。
  const opened = menu?.armed === true;
  useEffect(() => {
    if (opened) void captureAnalyticsEvent("prd_slash_opened", {});
  }, [opened]);
  const query = menu?.query;
  useEffect(() => {
    if (query !== undefined) setActive(0);
  }, [query]);

  // 一覧を「/」の下に出す。入力欄の幅を超えないよう、右端で止める。
  const slashFrom = menu?.from;
  useLayoutEffect(() => {
    const view = viewRef.current;
    const parent = host.current;
    if (slashFrom === undefined || !view || !parent) return;
    const coords = view.coordsAtPos(slashFrom);
    const box = parent.getBoundingClientRect();
    if (!coords) return;
    // 盤面の札の中では拡大縮小されているので、画面の px を欄の中の px に直す。
    const scale =
      parent.offsetWidth > 0 ? box.width / parent.offsetWidth || 1 : 1;
    const inner = box.width / scale;
    const width = Math.min(288, inner);
    setPosition({
      top: (coords.bottom - box.top) / scale + 4,
      left: Math.max(
        0,
        Math.min((coords.left - box.left) / scale, inner - width),
      ),
    });
  }, [slashFrom]);

  // 一覧が開いている間の Esc は、一覧だけを閉じる。全画面の窓は入力欄より先に Esc を受けて閉じるので、それより前で受ける。
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const view = viewRef.current;
      if (event.key !== "Escape" || event.isComposing || !view?.hasFocus)
        return;
      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ effects: closePrdSlash.of(null) });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  // 入力欄に、開いている一覧と選んでいる項目を読み上げ用に結びつける。
  const activeItem = open ? items[Math.min(active, items.length - 1)] : null;
  // textbox には aria-expanded を付けられないので、aria-controls と aria-activedescendant でたどる。
  useEffect(() => {
    const content = view?.contentDOM;
    if (!content) return;
    content.setAttribute("aria-autocomplete", "list");
    if (open) content.setAttribute("aria-controls", menuId);
    else content.removeAttribute("aria-controls");
    if (activeItem)
      content.setAttribute(
        "aria-activedescendant",
        prdSlashOptionId(menuId, activeItem.id),
      );
    else content.removeAttribute("aria-activedescendant");
  }, [view, open, activeItem, menuId]);

  return (
    <div className="relative">
      <div
        ref={host}
        // 開いた直後にカーソルを置く欄。ダイアログが最初のボタンへ移すのを止めるのに使う（PrdCardDialog）。
        data-prd-autofocus={autoFocus ? "" : undefined}
        // 1 枚の文書の中に置く。枠を付けず、空でも 1 行の高さにする。
        className="w-full min-w-0 text-base"
      />
      {open ? (
        <PrdSlashMenu
          id={menuId}
          items={items}
          active={Math.min(active, items.length - 1)}
          onPick={pick}
          onHover={setActive}
          style={position}
        />
      ) : null}
    </div>
  );
}

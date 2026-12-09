import {
  EditorSelection,
  EditorState,
  type Extension,
  Prec,
  type Range,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  keymap,
  WidgetType,
} from "@codemirror/view";
import { ySyncAnnotation } from "y-codemirror.next";
import type * as Y from "yjs";
import {
  continuePrdMarkup,
  matchPrdBoldClose,
  matchPrdTypedMarkup,
  type PrdLine,
  parsePrdLines,
} from "./prd-markdown";
import {
  escapePrdTableInput,
  prdTableColumnInsert,
  prdTableRow,
  prdTextWidth,
} from "./prd-table";

/**
 * PRD の入力欄（CodeMirror）で、Markdown を打ちながら見た目を変える。
 * 文書（Y.Text）には Markdown の文をそのまま書き、記号を隠す・点や四角に見せるのは表示だけで行う。
 * ほかの人や各自の AI が書いた Markdown も同じ見た目になる。
 */

/**
 * 「/」を打ってから絞り込みに打っている間。from は「/」の位置、trigger は打った鍵。
 * armed が false の間（日本語入力で「・」「／」を変換している途中）は一覧を見せない。
 */
export type PrdSlashState = {
  from: number;
  query: string;
  trigger: string;
  armed: boolean;
};

/** 「/」の一覧を閉じる（Esc・選んだ後・入力欄を離れたとき）。 */
export const closePrdSlash = StateEffect.define<null>();
const setFocused = StateEffect.define<boolean>();
/** 日本語入力の変換を確定した。 */
const compositionCommitted = StateEffect.define<null>();

/** ほかの人や AI の書いた分が届いた変更か。 */
function isRemote(tr: Transaction): boolean {
  return tr.annotation(ySyncAnnotation) !== undefined;
}

/**
 * 一覧を開く鍵。日本語入力のままだと「/」キーは「・」か「／」になるので、どちらでも開く。
 * 「；」は Notion がかな入力の代わりに使う鍵。
 */
const SLASH_TRIGGERS = ["/", "／", "；", "・"];
/** 英数字・「:」「/」「.」の直後の「/」は URL や分数なので、一覧を開かない。 */
const SLASH_BLOCKED_BEFORE = /[A-Za-z0-9:/.]/;

/** その位置の前の文字で、鍵が一覧を開けるか。「・」は文で使うので、行頭か空白の直後だけ。 */
function opensAt(trigger: string, before: string): boolean {
  if (trigger === "・") return before === "" || /\s/.test(before);
  return !SLASH_BLOCKED_BEFORE.test(before);
}

/** 変換中は鍵の文字ごと置き換わるので、前後どちらへ写しても鍵が残っている方を使う。 */
function mapTrigger(tr: Transaction, value: PrdSlashState): number | null {
  for (const assoc of [-1, 1]) {
    const at = tr.changes.mapPos(value.from, assoc);
    if (tr.newDoc.sliceString(at, at + 1) === value.trigger) return at;
  }
  return null;
}

export const prdSlashField = StateField.define<PrdSlashState | null>({
  create: () => null,
  update(value, tr) {
    if (
      tr.effects.some(
        (effect) =>
          effect.is(closePrdSlash) || (effect.is(setFocused) && !effect.value),
      )
    )
      return null;
    let next: PrdSlashState | null = value
      ? (() => {
          const from = mapTrigger(tr, value);
          return from === null ? null : { ...value, from };
        })()
      : null;
    const selection = tr.newSelection.main;
    if (!isRemote(tr) && tr.isUserEvent("input.type") && selection.empty) {
      const composing = tr.isUserEvent("input.type.compose");
      tr.changes.iterChanges((_fromA, _toA, fromB, toB, inserted) => {
        if (next && next.from >= fromB && next.from < toB) return;
        const trigger = inserted.toString().slice(0, 1);
        if (!SLASH_TRIGGERS.includes(trigger)) return;
        // 打った鍵だけ（変換中は鍵の後ろに続けて打った分も）が入った変更。
        if (toB !== selection.head) return;
        if (!composing && toB - fromB !== 1) return;
        const before = fromB > 0 ? tr.newDoc.sliceString(fromB - 1, fromB) : "";
        if (!opensAt(trigger, before)) return;
        const line = tr.newDoc.lineAt(fromB);
        const lines = parsePrdLines(tr.newDoc.toString().split("\n"));
        const parsed = lines[line.number - 1];
        if (isCode(parsed) || parsed?.kind === "table") return;
        next = {
          from: fromB,
          query: "",
          trigger,
          // 「/」「；」はすぐ開く。変換中の「・」「／」は、それだけを確定してから開く。
          armed: !composing || trigger === "；" || trigger === "/",
        };
      });
    }
    if (next === null || !selection.empty) return null;
    const doc = tr.newDoc;
    const head = selection.head;
    const from = next.from;
    if (head <= from || doc.lineAt(from).number !== doc.lineAt(head).number)
      return null;
    const query = doc.sliceString(from + 1, head);
    if (/\s/.test(query) || query.length > 20) return null;
    let armed = next.armed;
    if (
      tr.effects.some((effect) => effect.is(compositionCommitted)) &&
      !armed
    ) {
      // 「・」だけを確定したら一覧を開く。「・学生」のように続けて確定したら文として残す。
      // 変換中にほかの人が前へ文を入れたら、打った時と同じ決め方で見直す。
      if (query !== "") return null;
      const before = from > 0 ? doc.sliceString(from - 1, from) : "";
      if (!opensAt(next.trigger, before)) return null;
      armed = true;
    }
    if (
      value &&
      value.from === from &&
      value.query === query &&
      value.armed === armed
    )
      return value;
    return { ...next, from, query, armed };
  },
});

const focusedField = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects)
      if (effect.is(setFocused)) return effect.value;
    return value;
  },
});

/** 文書の各行の見分け。文が変わったときだけ数え直す（節の上限は 4000 字）。 */
const linesField = StateField.define<PrdLine[]>({
  create: (state) => parsePrdLines(state.doc.toString().split("\n")),
  update: (value, tr) =>
    tr.docChanged ? parsePrdLines(tr.newDoc.toString().split("\n")) : value,
});

/**
 * 記号を打って見た目が変わった直後。Ctrl/Cmd+Z で、記号の前に \ を入れて文のまま残す。
 * 文を直した変換（[] → - [ ] など）は、Yjs の取り消しの 1 手として戻す。
 */
type Conversion = {
  /** \ を入れる位置。 */
  escape: number;
  /** その位置から続くはずの記号。ほかの人に消されていたら \ を入れない。 */
  marker: string;
};

const conversionField = StateField.define<Conversion | null>({
  create: () => null,
  update(value, tr) {
    if (tr.effects.some((effect) => effect.is(setFocused) && !effect.value))
      return null;
    if (isRemote(tr))
      return value
        ? { ...value, escape: tr.changes.mapPos(value.escape, 1) }
        : null;
    if (!tr.docChanged && !tr.selection) return value;
    if (!tr.docChanged || !tr.isUserEvent("input.type")) return null;
    const selection = tr.newSelection.main;
    if (!selection.empty) return null;
    const line = tr.newDoc.lineAt(selection.head);
    const lines = parsePrdLines(tr.newDoc.toString().split("\n"));
    const parsed = lines[line.number - 1];
    // 表のセルでは太字にも記号の見た目にもしないので、取り消しの \ も入れない。
    if (isCode(parsed) || parsed?.kind === "table") return null;
    const before = line.text.slice(0, selection.head - line.from);
    const typed = matchPrdTypedMarkup(before, { lineEnd: line.length });
    if (typed?.type === "mark")
      return {
        escape: line.from + typed.escape,
        marker: before.slice(typed.escape),
      };
    const bold = matchPrdBoldClose(before);
    return bold === null ? null : { escape: line.from + bold, marker: "**" };
  },
});

function isCode(line: PrdLine | undefined): boolean {
  return line?.kind === "code" || line?.kind === "fence";
}

type TableLine = Extract<PrdLine, { kind: "table" }>;

/** セルを書ける表の行（見出しと本文の行）。--- の行は除く。 */
function tableRow(line: PrdLine | undefined): TableLine | null {
  return line?.kind === "table" && line.role !== "rule" ? line : null;
}

/** その行を含む表の、見出しと最後の行の行番号（1 から）。 */
function tableBlock(
  lines: readonly PrdLine[],
  number: number,
): { head: number; last: number } | null {
  if (lines[number - 1]?.kind !== "table") return null;
  let head = number;
  while ((lines[head - 1] as TableLine).role !== "head") head -= 1;
  let last = head + 1;
  while (
    lines[last]?.kind === "table" &&
    (lines[last] as TableLine).role === "row"
  )
    last += 1;
  return { head, last };
}

/** カーソルのいるセルの番号。区切りの | の後ろから次の | の前までを、そのセルとする。 */
function cellIndex(row: TableLine, column: number): number {
  const index = row.pipes.findIndex((pipe) => column <= pipe) - 1;
  return index < 0
    ? row.cells.length - 1
    : Math.min(index, row.cells.length - 1);
}

/** 記号を隠して、本文の始まりにカーソルを置く行。 */
function hiddenMarker(line: PrdLine | undefined): number | null {
  if (
    line?.kind === "heading" ||
    line?.kind === "bullet" ||
    line?.kind === "todo" ||
    line?.kind === "quote"
  )
    return line.markerTo;
  return null;
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const dom = document.createElement("span");
    dom.className = "cm-prd-bullet";
    dom.dataset.prdBullet = "";
    dom.setAttribute("aria-hidden", "true");
    dom.textContent = "•";
    return dom;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly label: string,
    readonly readOnly: boolean,
  ) {
    super();
  }
  eq(other: CheckboxWidget) {
    return (
      other.checked === this.checked &&
      other.label === this.label &&
      other.readOnly === this.readOnly
    );
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("span");
    wrap.className = "cm-prd-checkbox";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.disabled = this.readOnly;
    box.setAttribute("aria-label", this.label);
    box.addEventListener("mousedown", (event) => event.preventDefault());
    box.addEventListener("click", () => {
      // 記号の始まり（- ）から 2 つ後ろが「[」。押した時点の位置で探す（ほかの人の打鍵で動くため）。
      const start = view.posAtDOM(wrap);
      const line = view.state.doc.lineAt(start);
      const parsed = view.state.field(linesField)[line.number - 1];
      if (parsed?.kind !== "todo") return;
      const at = line.from + parsed.box + 1;
      view.dispatch({
        changes: { from: at, to: at + 1, insert: parsed.checked ? " " : "x" },
        userEvent: "input.toggle",
      });
    });
    wrap.append(box);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

class RuleWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const dom = document.createElement("span");
    dom.className = "cm-prd-hr";
    dom.setAttribute("aria-hidden", "true");
    return dom;
  }
}

class PlaceholderWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: PlaceholderWidget) {
    return other.text === this.text;
  }
  toDOM() {
    const dom = document.createElement("span");
    dom.className = "cm-prd-placeholder";
    dom.setAttribute("aria-hidden", "true");
    dom.dataset.placeholder = this.text;
    return dom;
  }
  ignoreEvent() {
    return false;
  }
}

const hide = Decoration.replace({});
const bullet = Decoration.replace({ widget: new BulletWidget() });
const rule = Decoration.replace({ widget: new RuleWidget() });
const strong = Decoration.mark({ class: "cm-prd-strong" });
const syntax = Decoration.mark({ class: "cm-prd-syntax" });
const lineClass = (name: string) => Decoration.line({ class: name });
const ESCAPED_ASTERISK = /\\(?=\*)/g;
const ESCAPED_PIPE = /\\(?=\|)/g;
const BOLD_PAIR = /(?<!\\)\*\*(?=[^\s*])(.+?)(?<=[^\s\\])\*\*/g;

type Texts = {
  placeholder: string;
  done: string;
  addRow: string;
  addColumn: string;
  /** 辺の「+」で行か列を足す。pos は押した「+」の位置。 */
  onAdd: (view: EditorView, pos: number, direction: "row" | "column") => void;
};

class TableAddWidget extends WidgetType {
  constructor(
    readonly direction: "row" | "column",
    readonly label: string,
    readonly onAdd: Texts["onAdd"],
  ) {
    super();
  }
  eq(other: TableAddWidget) {
    return other.direction === this.direction && other.label === this.label;
  }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `cm-prd-table-add cm-prd-table-add-${this.direction}`;
    button.setAttribute("aria-label", this.label);
    button.title = this.label;
    button.textContent = "+";
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () =>
      this.onAdd(view, view.posAtDOM(button), this.direction),
    );
    return button;
  }
  ignoreEvent() {
    return true;
  }
}

/** 「||」のように文字の無いセル。列の場所だけを取る。 */
class EmptyCellWidget extends WidgetType {
  constructor(readonly style: string) {
    super();
  }
  eq(other: EmptyCellWidget) {
    return other.style === this.style;
  }
  toDOM() {
    const dom = document.createElement("span");
    dom.className = "cm-prd-cell";
    dom.setAttribute("style", this.style);
    dom.setAttribute("aria-hidden", "true");
    return dom;
  }
}

/** 表の 1 列の幅。全角の文字数に合わせ、表が入力欄の幅を超えないよう列の数で割った幅で止める。 */
function cellStyle(width: number, columns: number): string {
  const em = Math.min(Math.max(width, 3), 20);
  return `width: min(calc(${em}em + 1.5rem), calc((100% - 2rem) / ${columns}))`;
}

function buildDecorations(
  state: EditorState,
  texts: Texts,
): { decorations: DecorationSet; atomic: DecorationSet } {
  const lines = state.field(linesField);
  const focused = state.field(focusedField);
  const selection = state.selection.main;
  const readOnly = state.readOnly;
  const decorations: Range<Decoration>[] = [];
  const atomic: Range<Decoration>[] = [];
  const add = (from: number, to: number, decoration: Decoration) => {
    decorations.push(decoration.range(from, to));
    if (decoration === hide || decoration.spec.widget)
      atomic.push(decoration.range(from, to));
  };
  let table: { widths: number[]; columns: number; last: number } | null = null;
  for (let number = 1; number <= state.doc.lines; number += 1) {
    const line = state.doc.line(number);
    const parsed = lines[number - 1] ?? { kind: "paragraph" };
    if (parsed.kind === "table" && parsed.role === "head") {
      const block = tableBlock(lines, number) ?? { head: number, last: number };
      const widths: number[] = [];
      for (let at = block.head; at <= block.last; at += 1) {
        const row = lines[at - 1] as TableLine;
        if (row.role === "rule") continue;
        const text = state.doc.line(at).text;
        row.cells.forEach((cell, index) => {
          widths[index] = Math.max(
            widths[index] ?? 0,
            prdTextWidth(text.slice(cell.from, cell.to)),
          );
        });
      }
      table = { widths, columns: widths.length, last: block.last };
    }
    const cursorHere =
      focused && selection.head >= line.from && selection.head <= line.to;
    switch (parsed.kind) {
      case "heading":
        add(line.from, line.from, lineClass(`cm-prd-h${parsed.level}`));
        add(line.from + parsed.markerFrom, line.from + parsed.markerTo, hide);
        break;
      case "bullet":
        add(line.from, line.from, lineClass("cm-prd-li"));
        add(line.from + parsed.markerFrom, line.from + parsed.markerTo, bullet);
        break;
      case "ordered":
        add(line.from, line.from, lineClass("cm-prd-ol"));
        add(line.from + parsed.markerFrom, line.from + parsed.markerTo, syntax);
        break;
      case "todo":
        add(
          line.from,
          line.from,
          lineClass(parsed.checked ? "cm-prd-li cm-prd-done" : "cm-prd-li"),
        );
        add(
          line.from + parsed.markerFrom,
          line.from + parsed.markerTo,
          Decoration.replace({
            widget: new CheckboxWidget(parsed.checked, texts.done, readOnly),
          }),
        );
        break;
      case "quote":
        add(line.from, line.from, lineClass("cm-prd-quote"));
        add(line.from + parsed.markerFrom, line.from + parsed.markerTo, hide);
        break;
      case "rule":
        add(line.from, line.from, lineClass("cm-prd-rule"));
        if (!cursorHere && line.length > 0) add(line.from, line.to, rule);
        break;
      case "fence":
        add(line.from, line.from, lineClass("cm-prd-fence"));
        break;
      case "code":
        add(line.from, line.from, lineClass("cm-prd-code"));
        break;
      case "escaped":
        add(line.from + parsed.slash, line.from + parsed.slash + 1, hide);
        break;
      case "table": {
        add(
          line.from,
          line.from,
          lineClass(`cm-prd-table cm-prd-table-${parsed.role}`),
        );
        if (parsed.role === "rule") {
          if (line.length > 0) add(line.from, line.to, hide);
          break;
        }
        for (const pipe of parsed.pipes)
          add(line.from + pipe, line.from + pipe + 1, hide);
        // セルの中の \| は、文書にだけ \ を残し、画面では | だけを見せる。
        for (const match of line.text.matchAll(ESCAPED_PIPE))
          add(line.from + match.index, line.from + match.index + 1, hide);
        parsed.cells.forEach((_cell, index) => {
          const from = line.from + parsed.pipes[index] + 1;
          const to =
            line.from + (parsed.pipes[index + 1] ?? line.text.trimEnd().length);
          if (to === from && table)
            decorations.push(
              Decoration.widget({
                widget: new EmptyCellWidget(
                  cellStyle(table.widths[index] ?? 0, table.columns),
                ),
                side: -1,
              }).range(from),
            );
          if (to > from && table)
            add(
              from,
              to,
              Decoration.mark({
                class: "cm-prd-cell",
                attributes: {
                  style: cellStyle(table.widths[index] ?? 0, table.columns),
                },
              }),
            );
        });
        if (readOnly) break;
        if (parsed.role === "head")
          decorations.push(
            Decoration.widget({
              widget: new TableAddWidget(
                "column",
                texts.addColumn,
                texts.onAdd,
              ),
              side: 1,
            }).range(line.to),
          );
        if (number === table?.last)
          decorations.push(
            Decoration.widget({
              widget: new TableAddWidget("row", texts.addRow, texts.onAdd),
              side: 1,
              block: true,
            }).range(line.to),
          );
        break;
      }
      case "paragraph":
        break;
    }
    if (
      line.length === 0 &&
      !isCode(parsed) &&
      !readOnly &&
      (state.doc.length === 0 || (focused && selection.empty && cursorHere))
    )
      decorations.push(
        Decoration.widget({
          widget: new PlaceholderWidget(texts.placeholder),
          side: 1,
        }).range(line.from),
      );
    if (isCode(parsed) || parsed.kind === "rule" || parsed.kind === "table")
      continue;
    // **太字**：カーソルが中にあるときだけ記号を薄く見せ、外では隠す。
    for (const match of line.text.matchAll(BOLD_PAIR)) {
      const open = line.from + match.index;
      const close = open + match[0].length - 2;
      const inside =
        focused && selection.head > open && selection.head < close + 2;
      add(open + 2, close, strong);
      add(open, open + 2, inside ? syntax : hide);
      add(close, close + 2, inside ? syntax : hide);
    }
    for (const match of line.text.matchAll(ESCAPED_ASTERISK))
      add(line.from + match.index, line.from + match.index + 1, hide);
  }
  return {
    decorations: Decoration.set(decorations, true),
    atomic: Decoration.set(atomic, true),
  };
}

function decorationsField(texts: Texts) {
  return StateField.define<{
    decorations: DecorationSet;
    atomic: DecorationSet;
  }>({
    create: (state) => buildDecorations(state, texts),
    update: (value, tr) =>
      tr.docChanged ||
      tr.selection ||
      tr.effects.some((effect) => effect.is(setFocused)) ||
      tr.startState.readOnly !== tr.state.readOnly
        ? buildDecorations(tr.state, texts)
        : value,
    provide: (field) => [
      EditorView.decorations.from(field, (value) => value.decorations),
      EditorView.atomicRanges.of((view) => view.state.field(field).atomic),
    ],
  });
}

/**
 * 隠した記号の中にカーソルが入らないよう、本文の始まりへ寄せる（Home・クリック・ほかの人が記号を入れたときも）。
 * 本文の始まりから ← で前の行へ抜けるのは、キーの割り当て（moveLeftOverMarker）で扱う。
 */
const keepCursorOutOfMarkers = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection && !(isRemote(tr) && tr.docChanged)) return tr;
  const selection = tr.newSelection.main;
  if (!selection.empty) return tr;
  const doc = tr.newDoc;
  const line = doc.lineAt(selection.head);
  const lines = tr.docChanged
    ? parsePrdLines(doc.toString().split("\n"))
    : tr.startState.field(linesField);
  const markerTo = hiddenMarker(lines[line.number - 1]);
  if (markerTo === null) return tr;
  const contentStart = line.from + markerTo;
  if (selection.head >= contentStart) return tr;
  return [
    tr,
    { selection: EditorSelection.cursor(contentStart), sequential: true },
  ];
});

/**
 * 表の行では、隠した区切りの | の外（行の頭・行の終わり）にカーソルを置かず、セルへ寄せる。
 * 最後のセルの終わりから → で来たときは、表の次の行へ送る（表から出られるように）。
 * --- の行は見せないので、下りてきたら次の行へ、上ってきたら見出しの初めのセルへ移す。
 * 自分が打った・消した変更ではカーソルを動かさない（表のすぐ下に | x | y | と打てるように）。
 */
const keepCursorInCells = EditorState.transactionFilter.of((tr) => {
  if (tr.docChanged ? !isRemote(tr) : !tr.selection) return tr;
  const selection = tr.newSelection.main;
  if (!selection.empty) return tr;
  const doc = tr.newDoc;
  const line = doc.lineAt(selection.head);
  const lines = tr.docChanged
    ? parsePrdLines(doc.toString().split("\n"))
    : tr.startState.field(linesField);
  const parsed = lines[line.number - 1];
  if (parsed?.kind !== "table") return tr;
  const previous = tr.docChanged ? null : tr.startState.selection.main.head;
  let target = selection.head;
  if (parsed.role === "rule") {
    const head = doc.line(line.number - 1);
    const headCell =
      head.from + (tableRow(lines[line.number - 2])?.cells[0].from ?? 0);
    const fromAbove = previous !== null && previous < line.from;
    const below = tableRow(lines[line.number]);
    if (!fromAbove) target = headCell;
    else if (below)
      target = doc.line(line.number + 1).from + below.cells[0].from;
    else target = line.number < doc.lines ? line.to + 1 : headCell;
  } else {
    const column = selection.head - line.from;
    const first = parsed.cells[0];
    const last = parsed.cells[parsed.cells.length - 1];
    const closed = parsed.pipes.length > parsed.cells.length;
    if (column <= parsed.pipes[0]) target = line.from + first.from;
    else if (closed && column > parsed.pipes[parsed.pipes.length - 1]) {
      const movingRight =
        previous !== null && previous >= line.from && previous < selection.head;
      target =
        movingRight && line.number < doc.lines
          ? line.to + 1
          : line.from + last.to;
    }
  }
  if (target === selection.head) return tr;
  return [tr, { selection: EditorSelection.cursor(target), sequential: true }];
});

/**
 * 自分がセルに打った・貼った・落とした・消した変更を、表を崩さない形に直す。
 * - | は \| に、改行は空白にする。
 * - セルをまたいだ選択を置き換える・消すときは、区切りの | を残してセルの中だけを変える（行をまるごと消すのは除く）。
 * - 区切りの | の直前の \ は入れない（区切りを打ち消すため）。
 * 変換中（日本語入力）の文は触らない。
 */
const guardTableEdits = EditorState.transactionFilter.of((tr) => {
  if (
    isRemote(tr) ||
    !tr.docChanged ||
    tr.isUserEvent("input.type.compose") ||
    !(
      tr.isUserEvent("input.type") ||
      tr.isUserEvent("input.paste") ||
      tr.isUserEvent("input.drop") ||
      tr.isUserEvent("delete")
    )
  )
    return tr;
  const edits: { from: number; to: number; text: string }[] = [];
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) =>
    edits.push({ from, to, text: inserted.toString() }),
  );
  if (edits.length !== 1) return tr;
  const [{ from, to, text }] = edits;
  const line = tr.startState.doc.lineAt(from);
  if (to > line.to) return tr;
  const row = tableRow(tr.startState.field(linesField)[line.number - 1]);
  if (!row) return tr;
  const a = from - line.from;
  const b = to - line.from;
  const { pipes } = row;
  const firstPipe = pipes[0];
  const lastPipe = pipes[pipes.length - 1];
  const closed = pipes.length > row.cells.length;
  // 行の頭や、行の終わりの | の後ろ（閉じていない行では文の終わり）は、セルの外なので触らない。
  if (
    b <= firstPipe ||
    (a > lastPipe && (closed || a >= line.text.trimEnd().length))
  )
    return tr;
  if (a <= firstPipe && (closed ? b > lastPipe : b >= line.length)) return tr;
  let insert = escapePrdTableInput(text);
  if (insert.endsWith("\\") && pipes.includes(b)) insert = insert.slice(0, -1);
  const covered = pipes.filter((pipe) => pipe >= a && pipe < b);
  if (covered.length === 0 && insert === text) return tr;
  // 区切りの | から置き換えるときは、その | の後ろ（次のセル）に入れる。
  const insertAt =
    a <= firstPipe ? firstPipe + 1 : insert && covered[0] === a ? a + 1 : a;
  const changes: { from: number; to: number; insert?: string }[] = [];
  let start = a;
  for (const pipe of [...covered, b]) {
    let end = pipe;
    // 残す | の両側の空白 1 つずつも残す（「| x | b |」の形のまま）。
    if (pipe !== b && end - 1 > start && line.text[end - 1] === " ") end -= 1;
    if (start !== a && start < end && line.text[start] === " ") start += 1;
    if (end > start)
      changes.push({ from: line.from + start, to: line.from + end });
    start = pipe + 1;
  }
  const at = changes.find((change) => change.from === line.from + insertAt);
  if (at) at.insert = insert;
  else if (insert)
    changes.push({
      from: line.from + insertAt,
      to: line.from + insertAt,
      insert,
    });
  const set = tr.startState.changes(changes);
  return {
    changes: set,
    selection: { anchor: set.mapPos(line.from + insertAt, -1) + insert.length },
    userEvent: tr.annotation(Transaction.userEvent),
    scrollIntoView: true,
  };
});

export type PrdSlashKey = "ArrowUp" | "ArrowDown" | "Enter" | "Tab" | "Escape";

export type PrdLiveMarkdownOptions = {
  /** 入力欄の取り消し。文を直す変換を、打った文字と別の 1 手にするのに使う。 */
  undoManager: Y.UndoManager;
  placeholder: string;
  /** ToDo の四角の読み上げ名。 */
  done: string;
  /** 表の辺の「+」の読み上げ名。 */
  addRow: string;
  addColumn: string;
  /** 「/」の一覧が開いている間のキー。扱ったら true。 */
  onSlashKey: (key: PrdSlashKey) => boolean;
  /** 表に行か列を足した（辺の「+」・最後の行の Enter）。 */
  onTableExtend?: (direction: "row" | "column") => void;
};

export function prdLiveMarkdown(options: PrdLiveMarkdownOptions): Extension {
  const { undoManager } = options;
  const slashOpen = (view: EditorView) =>
    view.state.field(prdSlashField)?.armed === true;
  const slashKey = (key: PrdSlashKey) => (view: EditorView) => {
    if (!slashOpen(view)) return false;
    if (key === "Escape") {
      view.dispatch({ effects: closePrdSlash.of(null) });
      return true;
    }
    return options.onSlashKey(key);
  };

  const undoConversion = (view: EditorView) => {
    const conversion = view.state.field(conversionField);
    if (!conversion) return false;
    const { escape: at, marker } = conversion;
    if (view.state.doc.sliceString(at, at + marker.length) !== marker)
      return false;
    // \ は記号を打った手と同じ取り消しの 1 手にまとめる。次の Ctrl+Z で記号ごと消える。
    undoManager.lastChange = Date.now();
    view.dispatch({
      changes: { from: at, insert: "\\" },
      userEvent: "input.escape",
    });
    undoManager.stopCapturing();
    return true;
  };

  const continueList = (view: EditorView) => {
    const selection = view.state.selection.main;
    if (!selection.empty) return false;
    const line = view.state.doc.lineAt(selection.head);
    if (isCode(view.state.field(linesField)[line.number - 1])) return false;
    const next = continuePrdMarkup(line.text, selection.head - line.from);
    if (!next) return false;
    if ("clear" in next) {
      view.dispatch({
        changes: {
          from: line.from + next.clear.from,
          to: line.from + next.clear.to,
        },
        userEvent: "delete",
      });
      return true;
    }
    view.dispatch({
      changes: { from: selection.head, insert: next.insert },
      selection: { anchor: selection.head + next.insert.length },
      userEvent: "input",
      scrollIntoView: true,
    });
    return true;
  };

  // 隠した記号の行で、本文の始まりから ← を押すと前の行の終わりへ抜ける。
  const moveLeftOverMarker = (view: EditorView) => {
    const selection = view.state.selection.main;
    if (!selection.empty) return false;
    const line = view.state.doc.lineAt(selection.head);
    const markerTo = hiddenMarker(
      view.state.field(linesField)[line.number - 1],
    );
    if (markerTo === null || selection.head !== line.from + markerTo)
      return false;
    if (line.from === 0) return true;
    view.dispatch({
      selection: { anchor: line.from - 1 },
      userEvent: "select",
      scrollIntoView: true,
    });
    return true;
  };

  // 本文の始まりで Backspace を押すと、隠した記号を消して文に戻す。
  const removeMarker = (view: EditorView) => {
    const selection = view.state.selection.main;
    if (!selection.empty) return false;
    const line = view.state.doc.lineAt(selection.head);
    const parsed = view.state.field(linesField)[line.number - 1];
    const markerTo = hiddenMarker(parsed);
    if (markerTo === null || !parsed || !("markerFrom" in parsed)) return false;
    if (selection.head !== line.from + markerTo) return false;
    view.dispatch({
      changes: {
        from: line.from + parsed.markerFrom,
        to: line.from + markerTo,
      },
      userEvent: "delete.backward",
    });
    return true;
  };

  // 表：列は表のすべての行の終わりへ 1 つの変更で足す。行は最後の行の下へ足す。
  const addColumn = (view: EditorView, number: number) => {
    if (view.state.readOnly) return false;
    const lines = view.state.field(linesField);
    const block = tableBlock(lines, number);
    if (!block) return false;
    const changes: { from: number; insert: string }[] = [];
    for (let at = block.head; at <= block.last; at += 1) {
      const line = view.state.doc.line(at);
      const insert = prdTableColumnInsert(
        line.text,
        (lines[at - 1] as TableLine).role,
      );
      changes.push({ from: line.from + insert.at, insert: insert.insert });
    }
    // 足した列の見出し（「|  」の 2 つの空白の間）から書けるようにする。見出しの行が最初の変更。
    view.dispatch({
      changes,
      selection: {
        anchor: changes[0].from + changes[0].insert.indexOf("|") + 2,
      },
      userEvent: "input.table",
      scrollIntoView: true,
    });
    options.onTableExtend?.("column");
    return true;
  };

  const addRow = (view: EditorView, number: number, column: number) => {
    if (view.state.readOnly) return false;
    const lines = view.state.field(linesField);
    const block = tableBlock(lines, number);
    if (!block) return false;
    const head = lines[block.head - 1] as TableLine;
    const last = view.state.doc.line(block.last);
    const row = prdTableRow(head.cells.length);
    const cell = Math.min(column, head.cells.length - 1);
    view.dispatch({
      changes: { from: last.to, insert: `\n${row}` },
      selection: { anchor: last.to + 1 + 3 * cell + 2 },
      userEvent: "input.table",
      scrollIntoView: true,
    });
    options.onTableExtend?.("row");
    return true;
  };

  const onAdd: Texts["onAdd"] = (view, pos, direction) => {
    const doc = view.state.doc;
    const lines = view.state.field(linesField);
    let number = doc.lineAt(Math.min(pos, doc.length)).number;
    if (lines[number - 1]?.kind !== "table" && number > 1) number -= 1;
    if (direction === "column") addColumn(view, number);
    else addRow(view, number, 0);
    view.focus();
  };

  /** カーソルのいる表の行とセル。 */
  const currentCell = (view: EditorView) => {
    const selection = view.state.selection.main;
    if (!selection.empty) return null;
    const line = view.state.doc.lineAt(selection.head);
    const row = tableRow(view.state.field(linesField)[line.number - 1]);
    if (!row) return null;
    return {
      line,
      row,
      index: cellIndex(row, selection.head - line.from),
      column: selection.head - line.from,
    };
  };

  /** 上か下の、セルを書ける表の行（--- の行は飛ばす）。 */
  const neighborRow = (view: EditorView, number: number, step: 1 | -1) => {
    const lines = view.state.field(linesField);
    for (let at = number + step; at >= 1 && at <= lines.length; at += step) {
      const parsed = lines[at - 1];
      if (parsed?.kind !== "table" || (parsed.role === "head" && step === 1))
        return null;
      if (parsed.role !== "rule")
        return { line: view.state.doc.line(at), row: parsed };
    }
    return null;
  };

  const moveTo = (view: EditorView, at: number) => {
    view.dispatch({
      selection: { anchor: at },
      userEvent: "select",
      scrollIntoView: true,
    });
    return true;
  };

  const nextCell = (step: 1 | -1) => (view: EditorView) => {
    const current = currentCell(view);
    if (!current) return false;
    const { line, row, index } = current;
    const sameRow = row.cells[index + step];
    if (sameRow) return moveTo(view, line.from + sameRow.to);
    const other = neighborRow(view, line.number, step);
    if (!other) return false;
    const cell =
      step === 1
        ? other.row.cells[0]
        : other.row.cells[other.row.cells.length - 1];
    return moveTo(view, other.line.from + cell.to);
  };

  const enterInTable = (view: EditorView) => {
    const current = currentCell(view);
    if (!current || view.state.readOnly) return false;
    const below = neighborRow(view, current.line.number, 1);
    const { line, row } = current;
    const empty = row.cells.every(
      (cell) => line.text.slice(cell.from, cell.to).trim() === "",
    );
    // 空の最後の行で Enter：その行を消して表の下へ出る（リストの空の行と同じ）。
    if (!below && row.role === "row" && empty) {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: "\n" },
        selection: { anchor: line.from + 1 },
        userEvent: "input",
        scrollIntoView: true,
      });
      return true;
    }
    if (!below) return addRow(view, current.line.number, current.index);
    const cell =
      below.row.cells[Math.min(current.index, below.row.cells.length - 1)];
    return moveTo(view, below.line.from + cell.to);
  };

  // 区切りの | は隠しているので、セルの初めの Backspace・終わりの Delete では消さない。
  const keepPipe = (side: "before" | "after") => (view: EditorView) => {
    const current = currentCell(view);
    if (!current) return false;
    const pipe = side === "before" ? current.column - 1 : current.column;
    return current.row.pipes.includes(pipe);
  };

  // 文を Markdown として読める形に直す変換は、打った文字とは別の取り消しの 1 手にする。
  const rewriteTyped = EditorView.updateListener.of((update) => {
    if (!update.docChanged || update.view.composing) return;
    if (
      !update.transactions.some(
        (tr) =>
          tr.isUserEvent("input.type") &&
          !tr.isUserEvent("input.type.compose") &&
          !isRemote(tr),
      )
    )
      return;
    rewriteAtCursor(update.view);
  });

  // 変換を確定したら、「・」の一覧を開くか閉じるかを決め、確定した記号（＃　など）を直す。
  // CodeMirror が確定した文を読み込むのを待ってから見る。
  // 変換を始めた時のカーソルの行。変換で行が変わらなければ、確定しても直さない。
  const lineAtStart = new WeakMap<EditorView, string>();
  const cursorLine = (view: EditorView) =>
    view.state.doc.lineAt(view.state.selection.main.head).text;
  const onCompositionEnd = EditorView.domEventHandlers({
    compositionstart(_event, view) {
      lineAtStart.set(view, cursorLine(view));
      return false;
    },
    compositionend(_event, view) {
      setTimeout(() => {
        if (view.composing || !view.dom.isConnected) return;
        view.dispatch({ effects: compositionCommitted.of(null) });
        const before = lineAtStart.get(view);
        lineAtStart.delete(view);
        if (before !== undefined && before === cursorLine(view)) return;
        rewriteAtCursor(view);
      }, 60);
      return false;
    },
  });

  function rewriteAtCursor(view: EditorView) {
    const state = view.state;
    const selection = state.selection.main;
    if (!selection.empty) return;
    const line = state.doc.lineAt(selection.head);
    if (isCode(state.field(linesField)[line.number - 1])) return;
    const previousLine =
      line.number > 1 ? state.doc.line(line.number - 1).text : "";
    const typed = matchPrdTypedMarkup(
      line.text.slice(0, selection.head - line.from),
      { lineEnd: line.length, previousLine },
    );
    if (typed?.type !== "rewrite") return;
    undoManager.stopCapturing();
    view.dispatch({
      changes: {
        from: line.from + typed.from,
        to: line.from + typed.to,
        insert: typed.insert,
      },
      selection: { anchor: line.from + typed.cursor },
      userEvent: "input.markdown",
    });
    // 変換の後に打つ文字も、変換とは別の 1 手にする。
    undoManager.stopCapturing();
  }

  return [
    linesField,
    focusedField,
    prdSlashField,
    conversionField,
    decorationsField({
      placeholder: options.placeholder,
      done: options.done,
      addRow: options.addRow,
      addColumn: options.addColumn,
      onAdd,
    }),
    keepCursorOutOfMarkers,
    keepCursorInCells,
    guardTableEdits,
    rewriteTyped,
    onCompositionEnd,
    EditorView.focusChangeEffect.of((_state, focusing) =>
      setFocused.of(focusing),
    ),
    Prec.highest(
      keymap.of([
        { key: "ArrowDown", run: slashKey("ArrowDown") },
        { key: "ArrowUp", run: slashKey("ArrowUp") },
        { key: "Enter", run: slashKey("Enter") },
        { key: "Tab", run: slashKey("Tab") },
        { key: "Escape", run: slashKey("Escape") },
        { key: "Mod-z", run: undoConversion },
        { key: "Tab", run: nextCell(1), shift: nextCell(-1) },
        { key: "Enter", run: enterInTable },
        { key: "Backspace", run: keepPipe("before") },
        { key: "Delete", run: keepPipe("after") },
        { key: "Enter", run: continueList },
        { key: "Backspace", run: removeMarker },
        { key: "ArrowLeft", run: moveLeftOverMarker },
      ]),
    ),
  ];
}

/** 打った「/…」の範囲。一覧で選んだら、この範囲を消してから入れる。 */
export function prdSlashRange(
  state: EditorState,
): { from: number; to: number } | null {
  const slash = state.field(prdSlashField);
  return slash
    ? { from: slash.from, to: slash.from + 1 + slash.query.length }
    : null;
}

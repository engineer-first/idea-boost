import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { type ComponentProps, Profiler, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { VOTE_BADGE_STAMP_SHIFT } from "@/features/dot-vote";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { markNoteArrived } from "../logic/note-arrival";
import { NoteCard } from "./note-card";

function setup(overrides: Partial<Parameters<typeof NoteCard>[0]> = {}) {
  const props = {
    note: buildNote(),
    isOwnDrag: false,
    isSelected: false,
    canEditNote: true,
    canDeleteNote: true,
    canMoveNote: true,
    onSelect: vi.fn(),
    onDragStart: vi.fn(),
    onContentChange: vi.fn(),
    onDelete: vi.fn(),
    vote: {
      phase: 3 as const,
      displayMode: "hidden" as const,
      selectedKind: null,
      voteRemaining: { subjective: 1, objective: 3 },
      canVote: true,
      pendingOperations: [],
      onVote: vi.fn(),
      onVoteRemove: vi.fn(),
    },
    ...overrides,
  };

  const view = render(<NoteCard {...props} />);

  return { props, view };
}

function getCard() {
  return screen.getByTestId("note-card");
}

// 選択・ドラッグ・キー操作を受けるサーフェス（カードに重ねた透明なbutton）。
function getNoteSurface() {
  return screen.getByRole("button", { name: /^(除外済みの)?付箋/ });
}

// pointerdown → pointerup を同じ座標で行う「移動なしのクリック」。
function clickNote(clientX = 10, clientY = 10) {
  const surface = getNoteSurface();
  fireEvent.pointerDown(surface, { pointerId: 1, clientX, clientY });
  fireEvent.pointerUp(surface, { pointerId: 1, clientX, clientY });
}

function ControlledNoteCard({
  initialNote,
  vote,
  editsInPlace,
}: Pick<ComponentProps<typeof NoteCard>, "vote" | "editsInPlace"> & {
  initialNote: ComponentProps<typeof NoteCard>["note"];
}) {
  const [note, setNote] = useState(initialNote);
  return (
    <NoteCard
      note={note}
      isOwnDrag={false}
      isSelected
      canEditNote
      canDeleteNote
      canMoveNote
      onSelect={vi.fn()}
      onDragStart={vi.fn()}
      onContentChange={(_noteId, content) =>
        setNote((current) => ({ ...current, content }))
      }
      onDelete={vi.fn()}
      vote={vote}
      editsInPlace={editsInPlace}
    />
  );
}

// 本文を編集中か。選んだ付箋は打ち始めを待つ間も本文の欄が書ける（日本語の変換を 1 文字目から受けるため）ので、
// 編集中かは付箋の印（data-editing）で見る。
function isEditingNote(textbox: HTMLElement): boolean {
  return textbox.closest("[data-editing]") !== null;
}

describe("NoteCard", () => {
  it("本文から別の操作へfocusを移した後に、編集終了で付箋へfocusを戻さない", () => {
    setup({ isSelected: true });
    fireEvent.keyDown(getNoteSurface(), { key: "Enter" });
    expect(screen.getByRole("textbox")).toHaveFocus();
    const other = document.createElement("button");
    document.body.append(other);
    try {
      act(() => other.focus());
      expect(other).toHaveFocus();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    } finally {
      other.remove();
    }
  });

  it("除外の札を出さない指定では、付箋を選んでも札を見せない", () => {
    const { props, view } = setup({ canExcludeNote: true, isSelected: true });
    const exclude = () =>
      screen.getByRole("button", { name: /^除外する/, hidden: true });
    expect(exclude()).toHaveClass("opacity-100");
    view.rerender(<NoteCard {...props} hidesCandidateAction />);
    expect(exclude()).toHaveClass("opacity-0", "pointer-events-none");
    expect(exclude()).toHaveAttribute("tabindex", "-1");
  });

  it("除外ボタンの上で除外できなくなっても、採用の当たり判定から離れたら除外ボタンを消す", () => {
    vi.useFakeTimers();
    try {
      const { props, view } = setup({ canExcludeNote: true });
      const exclude = () => screen.getByRole("button", { name: /^除外する/ });
      view.rerender(<NoteCard {...props} isAdoptionTargetHovered />);
      fireEvent.pointerEnter(exclude());
      // ボタンの上にいる間に除外できなくなる（タイマー停止・他者の確定など）。
      view.rerender(
        <NoteCard {...props} canExcludeNote={false} isAdoptionTargetHovered />,
      );
      view.rerender(<NoteCard {...props} isAdoptionTargetHovered={false} />);
      view.rerender(<NoteCard {...props} isAdoptionTargetHovered />);
      view.rerender(<NoteCard {...props} isAdoptionTargetHovered={false} />);
      act(() => vi.advanceTimersByTime(500));
      expect(exclude()).toHaveClass("opacity-0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("DOM移動でblurが届かなくても別付箋へのfocusで古い一時表示を残さない", () => {
    const { props, view } = setup({ isSelected: true, canExcludeNote: true });
    const action = screen.getByRole("button", { name: /^除外する/ });
    fireEvent.focus(getNoteSurface());
    view.rerender(<NoteCard {...props} isSelected={false} />);
    const other = document.createElement("button");
    document.body.append(other);
    try {
      fireEvent.focusIn(other);
      expect(action).toHaveClass("opacity-0");
    } finally {
      other.remove();
    }
  });

  it("選択中のSpaceは本文を書き換えず、キャンバスのパン操作へ渡す", () => {
    const onDraftChange = vi.fn();
    const onContentChange = vi.fn();
    setup({
      isSelected: true,
      note: buildNote({ content: "読む本文" }),
      onDraftChange,
      onContentChange,
    });
    const onCanvasKeyDown = vi.fn();
    window.addEventListener("keydown", onCanvasKeyDown);
    try {
      fireEvent.keyDown(getNoteSurface(), { key: " ", code: "Space" });
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
      expect(screen.getByRole("textbox")).toHaveValue("読む本文");
      expect(onCanvasKeyDown).toHaveBeenCalledOnce();
      expect(onDraftChange).not.toHaveBeenCalled();
      expect(onContentChange).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", onCanvasKeyDown);
    }
  });

  it("編集中の確定入力をblur前に下書き保存層へ渡し、切断後も文章を保持する", () => {
    const onDraftChange = vi.fn();
    const { props, view } = setup({
      isSelected: true,
      note: buildNote({ content: "確定済み" }),
      onDraftChange,
    } as never);
    clickNote();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "切断中も残す文" },
    });
    expect(onDraftChange).toHaveBeenCalledWith("note-1", "切断中も残す文");
    view.rerender(<NoteCard {...props} disabled />);
    expect(screen.getByDisplayValue("切断中も残す文")).toBeInTheDocument();
  });
  it("付箋ごとの文字サイズを本文だけに適用し、長文は全文ぶん縦へ伸ばす", () => {
    const content = "長い本文".repeat(120);
    const fontSize = 24;
    setup({ note: buildNote({ content, fontSize }) });

    const textbox = screen.getByRole("textbox");
    expect(textbox.style.fontSize).toBe("24px");
    expect(textbox.style.lineHeight).toBe("36px");
    expect(textbox).toHaveClass("overflow-y-hidden");
    expect(getCard()).toHaveStyle({
      width: "200px",
      height: `${getNoteHeight(content, fontSize)}px`,
    });
  });

  it("本文の文字の大きさを指定されたら、枠はそのままで入りきらない本文を行の途中で切らずに省く", () => {
    const content = "長い本文".repeat(40);
    setup({ note: buildNote({ content, fontSize: 14 }), bodyFontSize: 24 });

    expect(getCard()).toHaveStyle({
      height: `${getNoteHeight(content, 14)}px`,
    });
    const textbox = screen.getByRole("textbox");
    expect(textbox.style.fontSize).toBe("24px");
    const body = screen.getByTestId("note-card-clamped-body");
    expect(body).toHaveAttribute("aria-hidden", "true");
    expect(body).toHaveTextContent(content);
    expect(body.style.fontSize).toBe("24px");
    expect(body.style.lineHeight).toBe("36px");
    // 枠 min(150 以上の高さ) から上下8pxずつを除いた高さに収まる行数。
    const lines = Math.floor((getNoteHeight(content, 14) - 16) / 36);
    expect(body.style.webkitLineClamp).toBe(String(lines));
  });

  it("本文の文字の大きさを指定したまま編集を始めたら、省いた本文を外し、入りきらない行へスクロールできる", () => {
    const content = "長い本文".repeat(40);
    setup({
      isSelected: true,
      note: buildNote({ content, fontSize: 16 }),
      bodyFontSize: 24,
    });
    clickNote();

    expect(
      screen.queryByTestId("note-card-clamped-body"),
    ).not.toBeInTheDocument();
    const textbox = screen.getByRole("textbox");
    expect(textbox).toHaveClass("text-foreground");
    expect(textbox).toHaveClass("overflow-y-auto");
    expect(textbox).not.toHaveClass("overflow-y-hidden");
  });

  it("本文の文字の大きさの指定が無ければ、省いた本文を重ねない", () => {
    setup({ note: buildNote({ content: "短文" }) });
    expect(
      screen.queryByTestId("note-card-clamped-body"),
    ).not.toBeInTheDocument();
  });

  it("編集中の本文でもサーバー確定前に付箋を必要高まで伸ばす", () => {
    setup({ isSelected: true, note: buildNote({ content: "短文" }) });
    clickNote();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "あ".repeat(500) },
    });

    expect(getCard()).toHaveStyle({
      height: `${getNoteHeight("あ".repeat(500), 14)}px`,
    });
  });

  it("共有採用フォーカスを StickyNote の視覚状態へ渡す", () => {
    setup({ isAdoptionFocused: true });

    expect(getCard()).toHaveAttribute("data-adoption-focused", "true");
    expect(
      getCard().querySelector('[data-slot="sticky-note-paper"]'),
    ).toHaveInlineStyle({ outline: "3px dashed var(--ib-color-state-focus)" });
  });

  it("候補外付箋を同じ座標のゴーストとして表示し、本文を読める", () => {
    setup({
      note: buildNote({
        content: "残して読む本文",
        excluded: true,
        x: 320,
        y: 180,
      } as never),
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,
      canExcludeNote: false,
      canRestoreNote: false,
    } as never);

    expect(getCard()).toHaveAttribute("data-excluded", "true");
    expect(getCard()).toHaveStyle({ left: "320px", top: "180px" });
    expect(screen.getByDisplayValue("残して読む本文")).toBeInTheDocument();
    expect(screen.getByText("除外済み")).toBeVisible();
    expect(
      getCard().querySelector<HTMLElement>('[data-slot="sticky-note-paper"]')
        ?.style.boxShadow,
    ).toBe("none");
    expect(
      getCard().querySelector('[data-slot="sticky-note-paper"]'),
    ).toHaveStyle({ borderWidth: "1px" });
    expect(screen.getByRole("textbox")).not.toHaveClass("pt-12");
  });

  it("候補操作を付箋外の最前面レイヤーへ、ほかの道具と同じ形のボタンで短く出す", () => {
    setup({
      note: buildNote({ color: "blue" }),
      canExcludeNote: true,
    } as never);

    const action = screen.getByRole("button", { name: /^除外する/ });

    expect(getCard()).not.toContainElement(action);
    expect(action).toHaveTextContent("除外");
    expect(action).not.toHaveTextContent("除外する");
    expect(action.querySelector(".lucide-list-minus")).toBeInTheDocument();
    expect(action).toHaveClass("fixed", "z-40");
    expect(action).toHaveStyle({ width: "80px", height: "44px" });
    // 除外だけの赤いタブ（片側の角丸・切り欠き・付箋色の継ぎ目）をやめ、
    // 共通の Button と同じ白い面・線・角丸にし、危険の色は文字だけに使う。
    expect(action).toHaveAttribute("data-slot", "button");
    expect(action).toHaveClass(
      "rounded-lg",
      "border-border",
      "bg-background",
      "text-danger-text",
      "shadow-tool",
    );
    expect(action).not.toHaveClass("rounded-l-lg");
    expect(action).not.toHaveClass("bg-danger-soft");
    expect(action.style.webkitMaskImage).toBe("");
    expect(
      action.querySelector("[data-candidate-action-seam]"),
    ).not.toBeInTheDocument();
    expect(screen.getAllByTestId("candidate-target-corner")).toHaveLength(4);
  });

  it("処理中も候補操作が当たり判定を保ち、元の文言のままチラつかせない", () => {
    setup({
      canExcludeNote: true,
      candidatePending: true,
      isSelected: true,
    } as never);

    const action = screen.getByRole("button", { name: /^除外する/ });

    // disabled にするとキーボードのフォーカスが外れ、共通 Button の
    // pointer-events-none でポインターがボードへ抜けるので、押せない印だけを付ける。
    expect(action).not.toBeDisabled();
    expect(action).toHaveAttribute("aria-disabled", "true");
    expect(action).toHaveAttribute("aria-busy", "true");
    expect(action).toHaveTextContent("除外");
    expect(action).not.toHaveTextContent("処理中");
    expect(action).toHaveClass("pointer-events-auto", "opacity-100");
  });

  it("隠れている処理中の候補操作は、見えないままクリックを奪わない", () => {
    setup({ canExcludeNote: true, candidatePending: true } as never);

    const action = screen.getByRole("button", { name: /^除外する/ });

    expect(action).toHaveClass("pointer-events-none");
    expect(action).not.toHaveClass("disabled:pointer-events-auto");
  });

  it("付箋ごとの除外ボタンは、読み上げの名前に本文を添えて区別できる", () => {
    setup({
      note: buildNote({ id: "note-a", content: "宿題を後回しにする" }),
      canExcludeNote: true,
    });
    setup({
      note: buildNote({ id: "note-b", content: "朝起きられない" }),
      canExcludeNote: true,
    });

    expect(
      screen.getByRole("button", { name: "除外する: 宿題を後回しにする" }),
    ).toHaveTextContent("除外");
    expect(
      screen.getByRole("button", { name: "除外する: 朝起きられない" }),
    ).toHaveTextContent("除外");
  });

  it("除外ボタンの名前は、長い本文を先頭だけにし、空の本文は内容なしと読む", () => {
    setup({
      note: buildNote({
        id: "note-long",
        content: "一行目の本文がとても長くて読み上げが冗長になる\n二行目",
      }),
      canExcludeNote: true,
    });
    setup({
      note: buildNote({ id: "note-empty", content: "" }),
      canExcludeNote: true,
    });

    expect(
      screen.getByRole("button", {
        name: "除外する: 一行目の本文がとても長くて読み上げが冗…",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "除外する: 内容なし" }),
    ).toBeInTheDocument();
  });

  it("除外を戻すボタンも、読み上げの名前に本文を添える", () => {
    setup({
      note: buildNote({ excluded: true, content: "朝起きられない" }),
      canRestoreNote: true,
    } as never);

    expect(
      screen.getByRole("button", { name: "除外を戻す: 朝起きられない" }),
    ).toHaveTextContent("戻す");
  });

  it("除外を戻す操作は危険の色を使わない", () => {
    setup({
      note: buildNote({ excluded: true }),
      canRestoreNote: true,
    } as never);

    const action = screen.getByRole("button", { name: /^除外を戻す/ });

    expect(action).toHaveAttribute("data-slot", "button");
    expect(action).toHaveClass("rounded-lg", "bg-background");
    expect(action).not.toHaveClass("text-danger-text");
  });

  it("候補操作を付箋の左下へ隙間なく置き、画面下端では左上へ逃がす", () => {
    setup({ canExcludeNote: true } as never);
    const card = getCard();
    const surface = getNoteSurface();
    const action = screen.getByRole("button", { name: /^除外する/ });
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1024,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 800,
    });
    const rect = vi.spyOn(card, "getBoundingClientRect");
    rect.mockReturnValue({
      bottom: 250,
      height: 150,
      left: 100,
      right: 300,
      top: 100,
      width: 200,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    fireEvent.focus(surface);

    expect(action).toHaveAttribute("data-placement", "bottom");
    expect(action).toHaveStyle({ left: "100px", top: "250px" });

    rect.mockReturnValue({
      bottom: 790,
      height: 150,
      left: 100,
      right: 300,
      top: 640,
      width: 200,
      x: 100,
      y: 640,
      toJSON: () => ({}),
    });
    fireEvent(window, new Event("resize"));

    expect(action).toHaveAttribute("data-placement", "top");
    expect(action).toHaveStyle({ left: "100px", top: "596px" });
  });

  it("付箋から候補操作へポインターを移しても表示を保つ", () => {
    vi.useFakeTimers();
    try {
      setup({ canExcludeNote: true } as never);
      const surface = getNoteSurface();
      const action = screen.getByRole("button", { name: /^除外する/ });

      fireEvent.pointerEnter(surface);
      act(() => vi.advanceTimersByTime(150));
      expect(action).toHaveClass("opacity-100");
      fireEvent.pointerLeave(surface);
      fireEvent.pointerEnter(action);
      act(() => vi.advanceTimersByTime(700));

      expect(action).toHaveClass("opacity-100");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ポインターが乗った瞬間に候補操作を出し、別の付箋へ移ればすぐ切り替わる", () => {
    vi.useFakeTimers();
    try {
      setup({
        note: buildNote({ id: "target-note" }),
        canExcludeNote: true,
      } as never);
      setup({
        note: buildNote({ id: "front-note" }),
        canExcludeNote: true,
      } as never);
      const [targetSurface, frontSurface] = screen.getAllByRole("button", {
        name: "付箋",
      });
      const targetAction = document.querySelector<HTMLElement>(
        '[data-candidate-action-note-id="target-note"]',
      );
      const frontAction = document.querySelector<HTMLElement>(
        '[data-candidate-action-note-id="front-note"]',
      );
      if (!targetAction || !frontAction) {
        throw new Error("候補操作がありません");
      }

      // 待ち時間なしで出る。
      fireEvent.pointerEnter(targetSurface);
      act(() => vi.advanceTimersByTime(0));
      expect(targetAction).toHaveClass("opacity-100");

      // 離れた直後に別の付箋へ乗っても、元の付箋のタイマー待ちで塞がれない。
      fireEvent.pointerLeave(targetSurface);
      fireEvent.pointerEnter(frontSurface);
      act(() => vi.advanceTimersByTime(0));
      expect(frontAction).toHaveClass("opacity-100");
      expect(targetAction).toHaveClass("opacity-0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("タッチ端末では付箋をタップした後だけ候補操作と対象表示を出す", () => {
    setup({ canExcludeNote: true } as never);
    const surface = getNoteSurface();
    const action = screen.getByRole("button", { name: /^除外する/ });
    const targetCorners = screen.getAllByTestId("candidate-target-corner");

    expect(action).toHaveClass("opacity-0");
    expect(action.className).not.toContain("[@media(hover:none)]");
    expect(targetCorners[0]?.parentElement).toHaveClass("opacity-0");

    fireEvent.pointerDown(surface, {
      pointerId: 11,
      pointerType: "touch",
    });
    fireEvent.pointerUp(surface, {
      pointerId: 11,
      pointerType: "touch",
    });

    expect(action).toHaveClass("opacity-100");
    expect(targetCorners[0]?.parentElement).toHaveClass("opacity-100");
  });

  it("別の付箋をタップしたら前の候補操作を閉じる", () => {
    setup({
      note: buildNote({ id: "first-note" }),
      canExcludeNote: true,
    } as never);
    setup({
      note: buildNote({ id: "second-note" }),
      canExcludeNote: true,
    } as never);
    const [firstSurface, secondSurface] = screen.getAllByRole("button", {
      name: "付箋",
    });
    const firstAction = document.querySelector<HTMLElement>(
      '[data-candidate-action-note-id="first-note"]',
    );
    const secondAction = document.querySelector<HTMLElement>(
      '[data-candidate-action-note-id="second-note"]',
    );
    if (!firstSurface || !secondSurface || !firstAction || !secondAction) {
      throw new Error("候補操作がありません");
    }

    fireEvent.pointerDown(firstSurface, {
      pointerId: 11,
      pointerType: "touch",
    });
    fireEvent.pointerUp(firstSurface, {
      pointerId: 11,
      pointerType: "touch",
    });
    expect(firstAction).toHaveClass("opacity-100");

    fireEvent.pointerDown(secondSurface, {
      pointerId: 12,
      pointerType: "touch",
    });
    fireEvent.pointerUp(secondSurface, {
      pointerId: 12,
      pointerType: "touch",
    });

    expect(firstAction).toHaveClass("opacity-0");
    expect(secondAction).toHaveClass("opacity-100");
  });

  it("タッチドラッグの完了後には候補操作を表示しない", () => {
    setup({ canExcludeNote: true, canMoveNote: true } as never);
    const surface = getNoteSurface();
    const action = screen.getByRole("button", { name: /^除外する/ });

    fireEvent.pointerDown(surface, {
      clientX: 10,
      clientY: 10,
      pointerId: 11,
      pointerType: "touch",
    });
    fireEvent.pointerMove(surface, {
      buttons: 1,
      clientX: 30,
      clientY: 30,
      pointerId: 11,
      pointerType: "touch",
    });
    fireEvent.pointerUp(surface, {
      clientX: 30,
      clientY: 30,
      pointerId: 11,
      pointerType: "touch",
    });

    expect(action).toHaveClass("opacity-0");
  });

  it("Tabで付箋から候補操作へ移り、その次は本来の次要素へ進む", () => {
    setup({
      note: buildNote({ id: "target-note" }),
      canExcludeNote: true,
    } as never);
    setup({
      note: buildNote({ id: "next-note" }),
      canExcludeNote: true,
    } as never);
    const [targetSurface, nextSurface] = screen.getAllByRole("button", {
      name: "付箋",
    });
    const targetAction = document.querySelector<HTMLButtonElement>(
      '[data-candidate-action-note-id="target-note"]',
    );
    if (!targetAction) throw new Error("候補操作がありません");

    targetSurface?.focus();
    fireEvent.keyDown(targetSurface, { key: "Tab" });
    expect(targetAction).toHaveFocus();

    fireEvent.keyDown(targetAction, { key: "Tab" });
    expect(nextSurface).toHaveFocus();

    targetAction.focus();
    fireEvent.keyDown(targetAction, { key: "Tab", shiftKey: true });
    expect(targetSurface).toHaveFocus();
  });

  it("候補操作の先に要素がない場合はTabの既定動作を妨げない", () => {
    setup({ canExcludeNote: true } as never);
    const surface = getNoteSurface();
    const action = screen.getByRole("button", { name: /^除外する/ });

    surface.focus();
    fireEvent.keyDown(surface, { key: "Tab" });

    expect(action).toHaveFocus();
    expect(fireEvent.keyDown(action, { key: "Tab" })).toBe(true);
  });

  it("右クリックは即実行せず、操作名付きメニューから候補外と復帰を実行できる", () => {
    const onExclude = vi.fn();
    const onRestore = vi.fn();
    const { view } = setup({
      canExcludeNote: true,
      canRestoreNote: true,
      onExclude,
      onRestore,
    } as never);

    fireEvent.contextMenu(getNoteSurface());
    expect(onExclude).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: "除外する" }));
    expect(onExclude).toHaveBeenCalledWith("note-1");

    view.unmount();

    setup({
      note: buildNote({ excluded: true } as never),
      canExcludeNote: true,
      canRestoreNote: true,
      onExclude,
      onRestore,
    } as never);
    fireEvent.contextMenu(getNoteSurface());
    expect(onRestore).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitem", { name: "除外を戻す" }));
    expect(onRestore).toHaveBeenCalledWith("note-1");
  });

  it("候補操作メニューを開いた後に切断されたら操作を送らない", () => {
    const onExclude = vi.fn();
    const { props, view } = setup({ canExcludeNote: true, onExclude } as never);

    fireEvent.contextMenu(getNoteSurface());
    const menuItem = screen.getByRole("menuitem", { name: "除外する" });
    view.rerender(<NoteCard {...props} disabled />);
    fireEvent.click(menuItem);

    expect(onExclude).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("menuitem", { name: "除外する" }),
    ).not.toBeInTheDocument();
  });

  it("Shift+F10 は復帰を即実行せず、メニュー項目へフォーカスする", () => {
    const onRestore = vi.fn();
    setup({
      note: buildNote({ excluded: true } as never),
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,
      canRestoreNote: true,
      onRestore,
    } as never);

    fireEvent.keyDown(getNoteSurface(), { key: "F10", shiftKey: true });

    const item = screen.getByRole("menuitem", { name: "除外を戻す" });
    expect(item).toHaveFocus();
    expect(onRestore).not.toHaveBeenCalled();
    fireEvent.click(item);
    expect(onRestore).toHaveBeenCalledWith("note-1");
  });

  it("通常候補は付箋近傍の明示操作から候補外にできる", () => {
    const onExclude = vi.fn();
    setup({ canExcludeNote: true, onExclude } as never);

    fireEvent.click(screen.getByRole("button", { name: /^除外する/ }));

    expect(onExclude).toHaveBeenCalledWith("note-1");
  });

  it("タップすると候補外付箋の復帰操作を表示する", () => {
    setup({
      note: buildNote({ excluded: true } as never),
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,
      canRestoreNote: true,
    } as never);
    const restore = screen.getByRole("button", { name: /^除外を戻す/ });

    fireEvent.pointerDown(getNoteSurface(), {
      pointerId: 7,
      pointerType: "touch",
      clientX: 10,
      clientY: 10,
    });
    fireEvent.pointerUp(getNoteSurface(), {
      pointerId: 7,
      pointerType: "touch",
      clientX: 10,
      clientY: 10,
    });

    expect(restore).toHaveClass("opacity-100");
    expect(getCard()).toHaveClass("opacity-90");
    expect(screen.getByText("除外済み")).toBeVisible();
  });

  it("非ホストもタップすると候補外付箋の本文を読める濃さに戻せる", () => {
    setup({
      note: buildNote({ excluded: true } as never),
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,
      canExcludeNote: false,
      canRestoreNote: false,
    } as never);

    const surface = getNoteSurface();
    fireEvent.pointerDown(surface, {
      pointerId: 8,
      pointerType: "touch",
    });
    fireEvent.pointerUp(surface, { pointerId: 8, pointerType: "touch" });

    expect(getCard()).toHaveClass("opacity-90");
    expect(screen.getByText("除外済み")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^除外を戻す/ })).toBeNull();
  });

  it("ホバーとフォーカスで候補外付箋の復帰操作を表示する", () => {
    vi.useFakeTimers();
    try {
      setup({
        note: buildNote({ excluded: true } as never),
        canEditNote: false,
        canDeleteNote: false,
        canMoveNote: false,
        canRestoreNote: true,
      } as never);
      const surface = getNoteSurface();
      const restore = screen.getByRole("button", { name: /^除外を戻す/ });

      fireEvent.pointerEnter(surface);
      act(() => vi.advanceTimersByTime(150));
      expect(restore).toHaveClass("opacity-100");
      fireEvent.pointerLeave(surface);
      expect(restore).toHaveClass("opacity-100");
      act(() => vi.advanceTimersByTime(1_000));
      expect(restore).toHaveClass("opacity-0");
      fireEvent.focus(surface);
      expect(restore).toHaveClass("opacity-100");
    } finally {
      vi.useRealTimers();
    }
  });

  it("非ホストには候補外・復帰操作を表示しない", () => {
    setup({
      note: buildNote({ excluded: true } as never),
      canExcludeNote: false,
      canRestoreNote: false,
    } as never);

    expect(screen.queryByRole("button", { name: /^除外を戻す/ })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "除外を戻す" })).toBeNull();
  });
  it("付箋の本文を表示する", () => {
    setup({ note: buildNote({ content: "こんにちは" }) });

    expect(screen.getByDisplayValue("こんにちは")).toBeInTheDocument();
  });

  it("マイ付箋の読み取り中の本文欄にも付箋の本文と分かる名前を付ける", () => {
    setup({ note: buildNote({ content: "朝が弱い", visibility: "private" }) });

    expect(screen.getByRole("textbox", { name: "付箋の本文" })).toHaveValue(
      "朝が弱い",
    );
  });

  it("ボード上の付箋の本文欄は入力の案内を名前のまま保つ", () => {
    setup({ note: buildNote({ content: "共有した", visibility: "shared" }) });

    const textbox = screen.getByRole("textbox");
    expect(textbox).toHaveAttribute("placeholder", "メモを入力...");
    expect(textbox).not.toHaveAttribute("aria-label");
  });

  it("追加直後の付箋は本文を入力できる状態でフォーカスする", () => {
    setup({
      note: buildNote({ content: "" }),
      isSelected: true,
      autoFocusEditor: true,
    });

    expect(isEditingNote(screen.getByRole("textbox"))).toBe(true);
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it.each<NoteColor>(["yellow", "green", "blue", "pink", "orange", "purple"])(
    "%s の付箋をFigJam風パステルカラーで表示する",
    (color) => {
      setup({ note: buildNote({ color }) });

      expect(
        getCard().querySelector('[data-slot="sticky-note-paper"]'),
      ).toHaveStyle({
        backgroundColor: NOTE_COLOR_STYLES[color].backgroundColor,
      });
    },
  );

  it("薄い付箋色の上で本文を常に濃色で表示する", () => {
    setup();

    const textarea = screen.getByRole("textbox");
    expect(textarea).toHaveClass("text-foreground");
    expect(textarea.className).not.toContain("dark:text-");
  });

  it("ドラッグ専用の操作者名や色枠を付箋へ重ねない", () => {
    setup({ note: buildNote({ color: "yellow", content: "本文" }) });
    expect(screen.getByRole("textbox")).toHaveValue("本文");
    expect(screen.queryByText(/移動中/)).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("active-note-drag-outline"),
    ).not.toBeInTheDocument();
  });

  it("本文の入力はコントラクトの上限文字数で制限される", () => {
    // サーバー（RoomDO）は上限超過を invalid-message で黙って拒否するため、
    // UI 側で制限しないと「本人にだけ保存されて見える」分岐が起きる。
    setup();

    expect(screen.getByRole("textbox")).toHaveAttribute(
      "maxlength",
      String(NOTE_CONTENT_MAX_LENGTH),
    );
  });

  describe("ドット投票", () => {
    it("投票中は自分が貼ったシールだけを表示し、他者の集計を見せない", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 3, votedByMe: false, ownCount: 0 },
            objective: { count: 5, votedByMe: true, ownCount: 2 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: null,
          voteRemaining: { subjective: 1, objective: 1 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      expect(
        screen.getByRole("button", {
          name: "「需要ありそう」シール 2票のうち1票を取り消す",
        }),
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText("「イチオシ！」シール 3票"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("「需要ありそう」シール 5票"),
      ).not.toBeInTheDocument();
    });

    it("投票中の自分の票は付箋の右下の角の札にまとめ、本文の下に票のための余白を取らない", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 1, votedByMe: true, ownCount: 1 },
          },
          dotVoteStickers: [
            {
              id: "33333333-3333-4333-8333-333333333333",
              kind: "objective",
              x: 0.25,
              y: 0.75,
            },
          ],
        }),
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: null,
          voteRemaining: { subjective: 1, objective: 2 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      const sticker = screen.getByRole("button", {
        name: "「需要ありそう」シール 1票を取り消す",
      });
      const badge = screen.getByTestId("note-vote-badge");
      expect(badge).toContainElement(sticker);
      expect(screen.getByRole("textbox")).not.toHaveClass("pb-12");
    });

    it("シール選択中でもNoteCard自身のクリックでは投票せず、ボードの配置操作へ委ねる", () => {
      const onVote = vi.fn();
      setup({
        isSelected: true,
        canEditNote: false,
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: "subjective",
          voteRemaining: { subjective: 1, objective: 3 },
          canVote: true,
          pendingOperations: [],
          onVote,
          onVoteRemove: vi.fn(),
        },
      });

      clickNote();

      expect(onVote).not.toHaveBeenCalled();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });

    it.each(["Enter", " "])(
      "シール選択中に%sを押すと、表示中の付箋の高さを添えて投票する",
      (key) => {
        const onVote = vi.fn();
        const { props } = setup({
          isSelected: true,
          canEditNote: false,
          vote: {
            phase: 3,
            displayMode: "voting",
            selectedKind: "subjective",
            voteRemaining: { subjective: 1, objective: 3 },
            canVote: true,
            pendingOperations: [],
            onVote,
            onVoteRemove: vi.fn(),
          },
        });

        fireEvent.keyDown(getNoteSurface(), { key });

        // 置き場所を付箋の下の余白に決めるため、表示中の付箋の高さ（最小150px）を渡す。
        expect(onVote).toHaveBeenCalledWith(props.note.id, "subjective", 150);
        expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
      },
    );

    it("2軸マップで高さを抑えた長い付箋では、抑えた後の高さを添えて投票する", () => {
      const onVote = vi.fn();
      const { props } = setup({
        note: buildNote({ content: "長い本文".repeat(40) }),
        maxDisplayHeight: 220,
        bodyFontSize: 12,
        isSelected: true,
        canEditNote: false,
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: "objective",
          voteRemaining: { subjective: 1, objective: 3 },
          canVote: true,
          pendingOperations: [],
          onVote,
          onVoteRemove: vi.fn(),
        },
      });

      fireEvent.keyDown(getNoteSurface(), { key: "Enter" });

      expect(onVote).toHaveBeenCalledWith(props.note.id, "objective", 220);
    });

    it("付箋のホバーでは投票用プレビューを出さない", () => {
      setup({
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: "subjective",
          voteRemaining: { subjective: 1, objective: 3 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      fireEvent.pointerEnter(getNoteSurface());

      expect(
        screen.queryByRole("img", { name: "「イチオシ！」シールを貼る位置" }),
      ).not.toBeInTheDocument();
    });

    it("シール選択中にドラッグしようとしても投票しない", () => {
      const onVote = vi.fn();
      setup({
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: "objective",
          voteRemaining: { subjective: 1, objective: 3 },
          canVote: true,
          pendingOperations: [],
          onVote,
          onVoteRemove: vi.fn(),
        },
      });

      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 50,
        clientY: 10,
      });
      fireEvent.pointerUp(surface, {
        pointerId: 1,
        clientX: 50,
        clientY: 10,
      });
      fireEvent.click(surface);

      expect(onVote).not.toHaveBeenCalled();
    });

    it("決選投票の後は、前の投票の票を今の票の手前に灰色で残す", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 1, votedByMe: false, ownCount: 0 },
            objective: { count: 0, votedByMe: false, ownCount: 0 },
          },
          previousVotes: { subjective: 3, objective: 2 },
        }),
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      const badge = screen.getByTestId("note-vote-badge");
      const previous = within(badge).getByRole("group", { name: "前の投票" });
      expect(previous).toHaveClass("grayscale");
      expect(
        within(previous).getByRole("img", { name: "「イチオシ！」シール 3票" }),
      ).toBeInTheDocument();
      expect(
        within(previous).getByRole("img", {
          name: "「需要ありそう」シール 2票",
        }),
      ).toBeInTheDocument();
      // 今の票は灰色の外に、いつもの札で出す。
      const current = screen.getByRole("img", {
        name: "「イチオシ！」シール 1票",
      });
      expect(previous).not.toContainElement(current);
      expect(badge).toContainElement(current);
    });

    it("決選投票の前の票は、投票中も残す", () => {
      setup({
        note: buildNote({ previousVotes: { subjective: 0, objective: 4 } }),
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: null,
          voteRemaining: { subjective: 1, objective: 1 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });
      const previous = screen.getByRole("group", { name: "前の投票" });
      expect(
        within(previous).getByRole("img", {
          name: "「需要ありそう」シール 4票",
        }),
      ).toBeInTheDocument();
      expect(
        within(previous).queryByRole("img", { name: /イチオシ/ }),
      ).not.toBeInTheDocument();
    });

    it("結果では右下の角の札にイチオシ！→需要ありそうの順で全票を数え、本文の下に余白を取らない", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 3, votedByMe: false, ownCount: 0 },
            objective: { count: 5, votedByMe: true, ownCount: 2 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      expect(
        screen.getByRole("img", { name: "「イチオシ！」シール 3票" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("img", { name: "「需要ありそう」シール 5票" }),
      ).toBeInTheDocument();
      const badge = screen.getByTestId("note-vote-badge");
      const groups = screen.getAllByRole("img", { name: /シール \d+票/ });
      expect(badge).toContainElement(groups[0]);
      expect(screen.getByRole("textbox")).not.toHaveClass("pb-12");
      expect(groups[0]).toHaveAccessibleName("「イチオシ！」シール 3票");
      expect(groups[1]).toHaveAccessibleName("「需要ありそう」シール 5票");
      expect(
        screen.getAllByTestId("dot-vote-sticker-image-subjective"),
      ).toHaveLength(3);
      expect(
        screen.getAllByTestId("dot-vote-sticker-image-objective"),
      ).toHaveLength(5);
    });

    it("結果では AI の票を種類ごとに数えて見分けられる形で出す", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 2, votedByMe: false, ownCount: 0 },
            objective: { count: 3, votedByMe: false, ownCount: 0 },
          },
          dotVoteStickers: [
            { id: "s1", kind: "subjective", x: 0.5, y: 0.5, ai: true },
            { id: "s2", kind: "subjective", x: 0.5, y: 0.5 },
            { id: "o1", kind: "objective", x: 0.5, y: 0.5, ai: true },
            { id: "o2", kind: "objective", x: 0.5, y: 0.5, ai: true },
            { id: "o3", kind: "objective", x: 0.5, y: 0.5 },
          ],
        }),
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      expect(
        screen.getByRole("img", {
          name: "「イチオシ！」シール 2票（うち AI 1票）",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("img", {
          name: "「需要ありそう」シール 3票（うち AI 2票）",
        }),
      ).toBeInTheDocument();
    });

    it("高得票では札のシールを5枚までにして票数で示し、付箋外の候補操作の大きさは変えない", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 11, votedByMe: false, ownCount: 0 },
            objective: { count: 24, votedByMe: false, ownCount: 0 },
          },
        }),
        canExcludeNote: true,
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      expect(
        screen.getAllByTestId("dot-vote-sticker-image-subjective"),
      ).toHaveLength(5);
      expect(
        screen.getAllByTestId("dot-vote-sticker-image-objective"),
      ).toHaveLength(5);
      expect(
        screen.getByRole("img", { name: "「イチオシ！」シール 11票" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("img", { name: "「需要ありそう」シール 24票" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^除外する/ })).toHaveStyle({
        width: "80px",
        height: "44px",
      });
    });

    it("決定のはんこが右下に来るときも、票の札は右下のままにし、はんこの左へずらす", () => {
      setup({
        isDecided: true,
        decisionPlacement: {
          originX: 0.5,
          originY: 0.5,
          stampCorner: "bottom-right",
        },
        note: buildNote({
          dotVotes: {
            subjective: { count: 2, votedByMe: false, ownCount: 0 },
            objective: { count: 0, votedByMe: false, ownCount: 0 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      const badge = screen.getByTestId("note-vote-badge");
      expect(badge).toHaveAttribute(
        "data-shift",
        String(VOTE_BADGE_STAMP_SHIFT),
      );
      expect(badge).toHaveStyle({
        transform: `translateX(-${VOTE_BADGE_STAMP_SHIFT}px)`,
      });
    });

    it("前の層に描く除外した付箋の札も、付箋と同じく薄く灰色にする", () => {
      const layer = document.createElement("div");
      document.body.append(layer);
      setup({
        voteBadgeLayer: layer,
        note: buildNote({
          excluded: true,
          dotVotes: {
            subjective: { count: 2, votedByMe: false, ownCount: 0 },
            objective: { count: 0, votedByMe: false, ownCount: 0 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      const badge = within(layer).getByTestId("note-vote-badge");
      expect(badge.closest('[data-slot="sticky-note-vote-frame"]')).toHaveClass(
        "opacity-45",
        "grayscale",
      );
      layer.remove();
    });

    it("盤面が決めた左へのずれ・下へ送る幅と、前に出して縁取る指定を、右下の札に反映する", () => {
      setup({
        voteBadgePlacement: { shift: 24, drop: 32, raised: true },
        note: buildNote({
          dotVotes: {
            subjective: { count: 2, votedByMe: false, ownCount: 0 },
            objective: { count: 0, votedByMe: false, ownCount: 0 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      const badge = screen.getByTestId("note-vote-badge");
      expect(badge).toHaveStyle({
        transform: "translateX(-24px) translateY(32px)",
      });
      expect(badge).toHaveAttribute("data-raised", "true");
    });

    it("票が無い付箋には札を出さない", () => {
      setup({
        vote: {
          phase: 3,
          displayMode: "result",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 0 },
          canVote: false,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      expect(screen.queryByTestId("note-vote-badge")).not.toBeInTheDocument();
    });

    it("自分のシールだけを1票ずつ取り消せる", () => {
      const onVoteRemove = vi.fn();
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 2, votedByMe: true, ownCount: 2 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: null,
          voteRemaining: { subjective: 1, objective: 1 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove,
        },
      });

      fireEvent.click(
        screen.getByRole("button", {
          name: "「需要ありそう」シール 2票のうち1票を取り消す",
        }),
      );

      expect(onVoteRemove).toHaveBeenCalledWith("note-1", "objective");
    });

    it("座標のない自分の票も種類ごとの札にし、イチオシ！を需要ありそうより左に置く", () => {
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 1, votedByMe: true, ownCount: 1 },
            objective: { count: 2, votedByMe: true, ownCount: 2 },
          },
        }),
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: null,
          voteRemaining: { subjective: 0, objective: 1 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove: vi.fn(),
        },
      });

      const buttons = within(
        screen.getByTestId("note-vote-badge"),
      ).getAllByRole("button");
      expect(
        buttons.map((button) => button.getAttribute("aria-label")),
      ).toEqual([
        "「イチオシ！」シール 1票を取り消す",
        "「需要ありそう」シール 2票のうち1票を取り消す",
      ]);
    });

    it("札のクリックは、その種類で最後に貼ったシールのIDだけを削除コールバックへ渡す", () => {
      const onStickerRemove = vi.fn();
      const onVoteRemove = vi.fn();
      const stickerId = "33333333-3333-4333-8333-333333333333";
      setup({
        note: buildNote({
          dotVotes: {
            subjective: { count: 0, votedByMe: false, ownCount: 0 },
            objective: { count: 2, votedByMe: true, ownCount: 2 },
          },
          dotVoteStickers: [
            { id: "first-sticker", kind: "objective", x: 0.5, y: 0.5 },
            { id: stickerId, kind: "objective", x: 0.25, y: 0.75 },
          ],
        }),
        vote: {
          phase: 3,
          displayMode: "voting",
          selectedKind: null,
          voteRemaining: { subjective: 1, objective: 2 },
          canVote: true,
          pendingOperations: [],
          onVote: vi.fn(),
          onVoteRemove,
          onStickerRemove,
        },
      });

      fireEvent.click(
        screen.getByRole("button", {
          name: "「需要ありそう」シール 2票のうち1票を取り消す",
        }),
      );

      expect(onStickerRemove).toHaveBeenCalledWith(stickerId);
      expect(onVoteRemove).not.toHaveBeenCalled();
    });
  });

  describe("手ざわり", () => {
    const press = (clientX = 10, clientY = 10) =>
      fireEvent.pointerDown(getNoteSurface(), {
        pointerId: 1,
        clientX,
        clientY,
      });

    it("押すと沈む印が付き、動かさずに離すと外れる（クリックだけ）", () => {
      const { props } = setup();
      expect(getCard()).toHaveAttribute("data-grab", "movable");
      press();
      expect(getCard()).toHaveAttribute("data-grab", "pressed");
      fireEvent.pointerUp(getNoteSurface(), {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
      });
      expect(getCard()).toHaveAttribute("data-grab", "movable");
      expect(props.onDragStart).not.toHaveBeenCalled();
    });

    it("指の押下でも沈み、取り消されたら外れる", () => {
      setup();
      fireEvent.pointerDown(getNoteSurface(), {
        pointerId: 1,
        pointerType: "touch",
      });
      expect(getCard()).toHaveAttribute("data-grab", "pressed");
      fireEvent.pointerCancel(getNoteSurface(), {
        pointerId: 1,
        pointerType: "touch",
      });
      expect(getCard()).toHaveAttribute("data-grab", "movable");
    });

    it("盤面が離す合図を付箋へ渡さなくても、沈んだまま残らない（スマホの長押し）", () => {
      setup();
      press();
      const stop = (event: Event) => event.stopPropagation();
      document.addEventListener("pointerup", stop, true);
      fireEvent.pointerUp(getNoteSurface(), { pointerId: 1 });
      document.removeEventListener("pointerup", stop, true);
      expect(getCard()).toHaveAttribute("data-grab", "movable");
    });

    it("押している間の Escape でも外れる", () => {
      setup();
      press();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(getCard()).toHaveAttribute("data-grab", "movable");
    });

    it("掴むと浮き、通信が切れて掴みが外れたら元に戻る。押した印は残らない", () => {
      const { props, view } = setup();
      press();
      fireEvent.pointerMove(getNoteSurface(), {
        pointerId: 1,
        buttons: 1,
        clientX: 40,
        clientY: 40,
      });
      expect(props.onDragStart).toHaveBeenCalledTimes(1);
      view.rerender(<NoteCard {...props} isOwnDrag />);
      expect(getCard()).toHaveAttribute("data-grab", "held");
      view.rerender(<NoteCard {...props} disabled />);
      expect(getCard()).toHaveAttribute("data-grab", "still");
      view.rerender(<NoteCard {...props} />);
      expect(getCard()).toHaveAttribute("data-grab", "movable");
    });

    // isOwnDrag は重なり順の値で、選んで前に出した・動かした後も、サーバーの返事が届くまで真のまま残る。
    it("前に出した返事が届かないままでも、押して離しただけでは浮かない", () => {
      const { props, view } = setup();
      press();
      view.rerender(<NoteCard {...props} isOwnDrag />);
      expect(getCard()).toHaveAttribute("data-grab", "pressed");
      fireEvent.pointerUp(getNoteSurface(), {
        pointerId: 1,
        clientX: 10,
        clientY: 10,
      });
      expect(getCard()).toHaveAttribute("data-grab", "movable");
    });

    it.each(["pointerUp", "pointerCancel"] as const)(
      "動かして離したら（%s）、移動の返事を待たずに元へ戻る",
      (end) => {
        const { props, view } = setup();
        press();
        fireEvent.pointerMove(getNoteSurface(), {
          pointerId: 1,
          buttons: 1,
          clientX: 40,
          clientY: 40,
        });
        view.rerender(<NoteCard {...props} isOwnDrag />);
        expect(getCard()).toHaveAttribute("data-grab", "held");
        fireEvent[end](window, { pointerId: 1 });
        expect(getCard()).toHaveAttribute("data-grab", "movable");
      },
    );

    it("離す合図で初めて動いたと分かった時は、浮いたまま残らない", () => {
      const { props, view } = setup();
      press();
      fireEvent.pointerUp(getNoteSurface(), {
        pointerId: 1,
        clientX: 60,
        clientY: 60,
      });
      expect(props.onDragStart).toHaveBeenCalledTimes(1);
      view.rerender(<NoteCard {...props} isOwnDrag />);
      expect(getCard()).toHaveAttribute("data-grab", "movable");
    });

    it("押した点を軸にし、離して元の大きさに戻る途中で掴み直しても軸を変えない", () => {
      setup();
      const card = getCard();
      card.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
      const origin = () => card.style.getPropertyValue("--note-grab-origin");
      press(50, 20);
      expect(origin()).toBe("25.0% 20.0%");
      fireEvent.pointerUp(getNoteSurface(), {
        pointerId: 1,
        clientX: 50,
        clientY: 20,
      });
      // 戻る途中（まだ 100% でない）。
      const surface = getNoteSurface();
      const styles = vi
        .spyOn(window, "getComputedStyle")
        .mockReturnValue({ scale: "1.02" } as CSSStyleDeclaration);
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 150,
        clientY: 80,
      });
      styles.mockRestore();
      expect(origin()).toBe("25.0% 20.0%");
    });

    it("編集中と、動かせない付箋は沈まない", () => {
      const { props, view } = setup({ isSelected: true });
      clickNote();
      expect(getCard()).toHaveAttribute("data-editing");
      fireEvent.pointerDown(screen.getByRole("textbox"), { pointerId: 2 });
      expect(getCard()).toHaveAttribute("data-grab", "still");
      view.unmount();

      setup({ ...props, isSelected: false, canMoveNote: false });
      press();
      expect(getCard()).toHaveAttribute("data-grab", "still");
    });

    it("ほかの人から届いたばかりの付箋だけ、1 度だけ現れる動きを付ける", () => {
      const animate = vi.fn();
      HTMLElement.prototype.animate = animate;
      try {
        setup().view.unmount();
        expect(animate).not.toHaveBeenCalled();
        markNoteArrived("note-1");
        setup().view.unmount();
        setup();
        expect(animate).toHaveBeenCalledTimes(1);
      } finally {
        Reflect.deleteProperty(HTMLElement.prototype, "animate");
      }
    });
  });

  describe("選択", () => {
    it("付箋ごとに重なり順を閉じ込めるstacking contextを作る", () => {
      setup();

      expect(getCard()).toHaveClass("isolate");
    });

    it("未選択の付箋はclick確定でonSelectを呼ぶ", () => {
      const onSelect = vi.fn();
      setup({ onSelect });

      fireEvent.pointerDown(getNoteSurface(), {
        pointerId: 1,
        clientX: 0,
        clientY: 0,
      });

      expect(onSelect).not.toHaveBeenCalled();
      fireEvent.pointerUp(getNoteSurface(), { pointerId: 1 });
      expect(onSelect).toHaveBeenCalledWith("note-1", {
        shiftKey: false,
        bringToFront: true,
      });
    });

    it("選択状態はdata-selected属性で見た目に反映される", () => {
      setup({ isSelected: true });

      expect(getCard()).toHaveAttribute("data-selected", "true");
    });

    it("未選択時はdata-selected属性が付かない", () => {
      setup({ isSelected: false });

      expect(getCard()).not.toHaveAttribute("data-selected");
    });

    it("isDecided=true の付箋を強調し、決定済みのstatusを表示する", () => {
      setup({ isDecided: true });

      expect(getCard()).toHaveAttribute("data-decided", "true");
      expect(
        getCard().querySelector('[data-slot="sticky-note-paper"]'),
      ).toHaveInlineStyle({
        outline: "4px solid var(--ib-color-state-decided)",
      });
      expect(
        screen.getByRole("status", { name: "取り組む課題に決定済み" }),
      ).toHaveTextContent("決定");
    });
  });

  describe("決定のはんこ", () => {
    it("onClearDecision があれば、決定済みのはんこから確定を取り消せる", () => {
      const onClearDecision = vi.fn();
      setup({ isDecided: true, onClearDecision });

      fireEvent.click(
        screen.getByRole("button", { name: "決定のはんこ（確定を取り消す）" }),
      );

      expect(onClearDecision).toHaveBeenCalledTimes(1);
    });

    it("切断中は取り消せず、onClearDecision が無ければはんこは押せない", () => {
      const onClearDecision = vi.fn();
      const { view } = setup({
        isDecided: true,
        onClearDecision,
        disabled: true,
      });
      expect(
        screen.getByRole("button", { name: "決定のはんこ（確定を取り消す）" }),
      ).toBeDisabled();
      view.unmount();

      setup({ isDecided: true });
      expect(
        screen.queryByRole("button", {
          name: "決定のはんこ（確定を取り消す）",
        }),
      ).not.toBeInTheDocument();
    });
  });

  describe("編集モード", () => {
    it("選択済みの付箋をクリックすると編集モードに入りtextareaへフォーカスが移る", () => {
      setup({ isSelected: true });

      clickNote();

      const textarea = screen.getByRole("textbox");
      expect(textarea).toHaveFocus();
      expect(isEditingNote(textarea)).toBe(true);
    });

    it("未選択の付箋のクリックでは編集モードに入らない", () => {
      setup({ isSelected: false });

      clickNote();

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });

    it("editingDisabled 中は選択済みの付箋をクリックしても編集モードに入らない", () => {
      setup({ isSelected: true, editingDisabled: true });

      clickNote();

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });

    it("editingDisabled 中は選択済みの付箋でEnterを押しても編集モードに入らない", () => {
      setup({ isSelected: true, editingDisabled: true });

      fireEvent.keyDown(getNoteSurface(), { key: "Enter" });

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });

    it("編集中にeditingDisabledになると編集を強制終了し、onContentChangeを呼ばずに本文を巻き戻す", () => {
      const onContentChange = vi.fn();
      const { props, view } = setup({
        isSelected: true,
        onContentChange,
        note: buildNote({ content: "サーバー上の本文" }),
      });

      clickNote();
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "未送信の下書き" },
      });

      view.rerender(<NoteCard {...props} editingDisabled />);

      expect(getCard()).not.toHaveAttribute("data-editing");
      expect(onContentChange).not.toHaveBeenCalled();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
      expect(screen.getByDisplayValue("サーバー上の本文")).toBeInTheDocument();
    });

    it("editingDisabled 中に手動でblurしてもonContentChangeを呼ばない", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, editingDisabled: true, onContentChange });

      const textarea = screen.getByRole("textbox");
      fireEvent.blur(textarea);

      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("選択中にEnterで編集モードに入る", () => {
      setup({ isSelected: true });

      fireEvent.keyDown(getNoteSurface(), { key: "Enter" });

      expect(screen.getByRole("textbox")).toHaveFocus();
    });

    it("選択中に文字キーを押すと編集を開始し、その文字を本文へ追加する", () => {
      setup({ isSelected: true, note: buildNote({ content: "既存の本文" }) });

      fireEvent.keyDown(getNoteSurface(), { key: "a" });

      const textarea = screen.getByRole("textbox");
      expect(textarea).toHaveFocus();
      expect(isEditingNote(textarea)).toBe(true);
      expect(textarea).toHaveValue("既存の本文a");
    });

    it.each([
      { key: "a", ctrlKey: true },
      { key: "a", metaKey: true },
      { key: "a", altKey: true },
    ])("修飾キー付きの文字入力はショートカットとして保持する", (keyEvent) => {
      setup({ isSelected: true });

      fireEvent.keyDown(getNoteSurface(), keyEvent);

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
      expect(screen.getByDisplayValue("付箋の本文")).toBeInTheDocument();
    });

    it("編集してフォーカスが外れるとonContentChangeを呼び編集モードを終了する", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, onContentChange });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "更新後の本文" } });
      fireEvent.blur(textarea);

      expect(onContentChange).toHaveBeenCalledWith("note-1", "更新後の本文");
      expect(isEditingNote(textarea)).toBe(false);
    });

    describe("編集中のマイ付箋を押したまま動かしたとき", () => {
      function setupEditingPrivateNote(
        overrides: Partial<Parameters<typeof NoteCard>[0]> = {},
      ) {
        const result = setup({
          note: buildNote({ visibility: "private" }),
          isSelected: true,
          ...overrides,
        });
        vi.spyOn(getCard(), "getBoundingClientRect").mockReturnValue(
          DOMRect.fromRect({ x: 0, y: 0, width: 200, height: 150 }),
        );
        clickNote();
        return { ...result, textarea: screen.getByRole("textbox") };
      }

      it("カードの外まで引っ張ると本文を確定してドラッグを始める", () => {
        const { props, textarea } = setupEditingPrivateNote();
        fireEvent.change(textarea, { target: { value: "直した本文" } });

        fireEvent.pointerDown(textarea, {
          pointerId: 2,
          buttons: 1,
          clientX: 100,
          clientY: 60,
        });
        fireEvent.pointerMove(textarea, {
          pointerId: 2,
          buttons: 1,
          clientX: 260,
          clientY: 80,
        });

        expect(props.onContentChange).toHaveBeenCalledWith(
          "note-1",
          "直した本文",
        );
        expect(props.onDragStart).toHaveBeenCalledExactlyOnceWith(
          "note-1",
          expect.objectContaining({ pointerId: 2, clientX: 260 }),
          { clientX: 100, clientY: 60 },
        );
        expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
      });

      it("カードの中で動かしている間は文字選択として扱いドラッグを始めない", () => {
        const { props, textarea } = setupEditingPrivateNote();

        fireEvent.pointerDown(textarea, {
          pointerId: 2,
          buttons: 1,
          clientX: 20,
          clientY: 20,
        });
        fireEvent.pointerMove(textarea, {
          pointerId: 2,
          buttons: 1,
          clientX: 180,
          clientY: 120,
        });
        fireEvent.pointerUp(textarea, {
          pointerId: 2,
          clientX: 180,
          clientY: 120,
        });
        fireEvent.pointerMove(textarea, {
          pointerId: 2,
          buttons: 0,
          clientX: 260,
          clientY: 80,
        });

        expect(props.onDragStart).not.toHaveBeenCalled();
        expect(isEditingNote(textarea)).toBe(true);
      });

      it("移動できない工程ではカードの外へ引っ張っても編集を続ける", () => {
        const { props, textarea } = setupEditingPrivateNote({
          canMoveNote: false,
        });

        fireEvent.pointerDown(textarea, {
          pointerId: 2,
          buttons: 1,
          clientX: 100,
          clientY: 60,
        });
        fireEvent.pointerMove(textarea, {
          pointerId: 2,
          buttons: 1,
          clientX: 260,
          clientY: 80,
        });

        expect(props.onDragStart).not.toHaveBeenCalled();
        expect(isEditingNote(textarea)).toBe(true);
      });
    });

    it("編集中にEscapeで編集モードを終え、付箋の打ち始めを待つ欄へフォーカスを戻す", () => {
      setup({ isSelected: true, editsInPlace: true });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.keyDown(textarea, { key: "Escape" });

      expect(isEditingNote(textarea)).toBe(false);
      expect(textarea).toHaveFocus();
      expect(textarea).toHaveAttribute("data-note-key-target");
    });

    it("Escapeは編集の取り消しで、打った本文を送らずに元の本文へ戻す", () => {
      const onContentChange = vi.fn();
      const onDraftChange = vi.fn();
      setup({
        isSelected: true,
        editsInPlace: true,
        onContentChange,
        onDraftChange,
      });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "編集した本文" } });
      fireEvent.keyDown(textarea, { key: "Escape" });

      expect(onContentChange).not.toHaveBeenCalled();
      expect(textarea).toHaveValue("付箋の本文");
      expect(onDraftChange).toHaveBeenLastCalledWith("note-1", "付箋の本文");
    });

    it("Enterで確定し、Shift+Enterは改行のまま編集を続ける", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, editsInPlace: true, onContentChange });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "1行目" } });
      fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
      expect(isEditingNote(textarea)).toBe(true);
      expect(onContentChange).not.toHaveBeenCalled();

      fireEvent.keyDown(textarea, { key: "Enter" });
      expect(isEditingNote(textarea)).toBe(false);
      expect(onContentChange).toHaveBeenCalledWith("note-1", "1行目");
    });

    it("変換中のEnterでは確定しない", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, editsInPlace: true, onContentChange });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.compositionStart(textarea);
      fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });

      expect(isEditingNote(textarea)).toBe(true);
      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("親が本文を同期更新してもEnterで確定した入力を空に戻さない", () => {
      const initialNote = buildNote({ content: "" });
      const vote = {
        phase: 3 as const,
        displayMode: "hidden" as const,
        selectedKind: null,
        voteRemaining: { subjective: 1, objective: 3 },
        canVote: true,
        pendingOperations: [],
        onVote: vi.fn(),
        onVoteRemove: vi.fn(),
      };
      render(
        <ControlledNoteCard
          initialNote={initialNote}
          vote={vote}
          editsInPlace
        />,
      );

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "親へ同期する本文" } });
      fireEvent.keyDown(textarea, { key: "Enter" });

      expect(screen.getByRole("textbox")).toHaveValue("親へ同期する本文");
    });

    it("Enterで確定した直後の描画に、編集前の本文を挟まない", () => {
      const vote = {
        phase: 3 as const,
        displayMode: "hidden" as const,
        selectedKind: null,
        voteRemaining: { subjective: 1, objective: 3 },
        canVote: true,
        pendingOperations: [],
        onVote: vi.fn(),
        onVoteRemove: vi.fn(),
      };
      const painted: string[] = [];
      render(
        <Profiler
          id="note"
          onRender={() => {
            const body = document.querySelector("textarea");
            if (body) painted.push(body.value);
          }}
        >
          <ControlledNoteCard
            initialNote={buildNote({ content: "編集前の本文" })}
            vote={vote}
            editsInPlace
          />
        </Profiler>,
      );

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "確定した本文" } });
      painted.length = 0;
      fireEvent.keyDown(textarea, { key: "Enter" });

      expect(isEditingNote(textarea)).toBe(false);
      expect(painted.length).toBeGreaterThan(0);
      expect(painted).not.toContain("編集前の本文");
    });

    it("Enterで確定した本文を親が受け取らなければ、親の本文へ戻す", () => {
      setup({ isSelected: true, editsInPlace: true, onContentChange: vi.fn() });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "送れなかった本文" } });
      fireEvent.keyDown(textarea, { key: "Enter" });

      expect(textarea).toHaveValue("付箋の本文");
    });

    it("選んだ付箋でF2を押すと編集に入る", () => {
      setup({ isSelected: true, editsInPlace: true });

      fireEvent.keyDown(getNoteSurface(), { key: "F2" });

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(true);
    });
  });

  describe("選んだ付箋の打ち始め", () => {
    it("選んだ付箋は、本文の欄が打ち始めを待つ入力先になる", () => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      expect(textarea).toHaveAttribute("data-note-key-target");
      expect(textarea).not.toHaveAttribute("readonly");
      expect(isEditingNote(textarea)).toBe(false);
    });

    it("直せない付箋・選んでいない付箋は待たない", () => {
      setup({ isSelected: true, editsInPlace: true, canEditNote: false });
      expect(screen.getByRole("textbox")).not.toHaveAttribute(
        "data-note-key-target",
      );
    });

    it("待っている欄で変換が始まったら、その場で編集に入る（1 文字目を取りこぼさない）", () => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      fireEvent.compositionStart(textarea);

      expect(isEditingNote(textarea)).toBe(true);
    });

    it("待っている欄に文字が入ったら編集に入り、その文字を下書きへ渡す", () => {
      const onDraftChange = vi.fn();
      setup({ isSelected: true, editsInPlace: true, onDraftChange });

      const textarea = screen.getByRole("textbox");
      fireEvent.keyDown(textarea, { key: "a" });
      fireEvent.change(textarea, { target: { value: "付箋の本文a" } });

      expect(isEditingNote(textarea)).toBe(true);
      expect(onDraftChange).toHaveBeenCalledWith("note-1", "付箋の本文a");
    });

    it("待っている欄のBackspaceは本文を消さない", () => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      const allowed = fireEvent.keyDown(textarea, { key: "Backspace" });

      expect(allowed).toBe(false);
      expect(textarea).toHaveValue("付箋の本文");
    });

    it("待っている欄の文字は、盤面のショートカットへ渡さない", () => {
      setup({ isSelected: true, editsInPlace: true });
      const onBoardKeyDown = vi.fn();
      window.addEventListener("keydown", onBoardKeyDown);
      try {
        fireEvent.keyDown(screen.getByRole("textbox"), { key: "h" });
        expect(onBoardKeyDown).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener("keydown", onBoardKeyDown);
      }
    });

    it.each([
      { key: "Backspace", metaKey: true },
      { key: "Backspace", altKey: true },
      { key: "Delete", ctrlKey: true },
    ])("待っている欄の修飾キー付きの削除(%o)は本文を消さない", (init) => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      const allowed = fireEvent.keyDown(textarea, init);

      expect(allowed).toBe(false);
      expect(isEditingNote(textarea)).toBe(false);
    });

    it("待っている欄から Tab で出られる（付箋の表面へ移り、欄へ引き戻さない）", () => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      textarea.focus();
      const allowed = fireEvent.keyDown(textarea, { key: "Tab" });

      expect(allowed).toBe(true);
      expect(getNoteSurface()).toHaveFocus();
    });

    it("待っている欄は選んだ付箋の見た目のまま（文字カーソルを出さず、付箋の名前で読む）", () => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      expect(textarea).toHaveClass("caret-transparent");
      expect(textarea).toHaveAccessibleName(
        getNoteSurface().getAttribute("aria-label") ?? "",
      );
    });

    it("選択を外したら、欄に残ったフォーカスを付箋の表面へ戻す", () => {
      const { props, view } = setup({ isSelected: true, editsInPlace: true });
      const textarea = screen.getByRole("textbox");
      textarea.focus();

      view.rerender(<NoteCard {...props} isSelected={false} />);

      expect(getNoteSurface()).toHaveFocus();
    });

    it("日本語入力がオンの Space（変換中の印付き）では編集に入らない", () => {
      setup({ isSelected: true, editsInPlace: true });

      const textarea = screen.getByRole("textbox");
      fireEvent.keyDown(textarea, {
        key: "Process",
        code: "Space",
        keyCode: 229,
      });

      expect(isEditingNote(textarea)).toBe(false);
    });

    it("待っている欄から Tab で、付箋の候補操作（除外）へ移る", () => {
      setup({
        isSelected: true,
        editsInPlace: true,
        canExcludeNote: true,
      } as never);
      const action = document.querySelector<HTMLButtonElement>(
        '[data-candidate-action-note-id="note-1"]',
      );
      if (!action) throw new Error("候補操作がありません");

      const textarea = screen.getByRole("textbox");
      textarea.focus();
      fireEvent.keyDown(textarea, { key: "Tab" });

      expect(action).toHaveFocus();
    });

    it("待っている欄からの blur では確定しない", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, editsInPlace: true, onContentChange });

      fireEvent.blur(screen.getByRole("textbox"));

      expect(onContentChange).not.toHaveBeenCalled();
    });
  });

  describe("その場で直す付箋でないとき（マイ付箋）", () => {
    it("選んでも打ち始めを待つ欄にしない", () => {
      setup({ isSelected: true });
      expect(screen.getByRole("textbox")).not.toHaveAttribute(
        "data-note-key-target",
      );
    });

    it("Enterは改行のまま編集を続け、Escapeは編集を終えて確定する", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, onContentChange });

      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "書いた本文" } });
      fireEvent.keyDown(textarea, { key: "Enter" });
      expect(isEditingNote(textarea)).toBe(true);

      fireEvent.keyDown(textarea, { key: "Escape" });
      expect(isEditingNote(textarea)).toBe(false);
      expect(onContentChange).toHaveBeenCalledWith("note-1", "書いた本文");
    });
  });

  describe("枝の板のキー（onBranchKey）", () => {
    it("選んだ付箋の Tab は子、Enter は兄弟、矢印は付箋の移動として板へ渡す", () => {
      const onBranchKey = vi.fn(() => true);
      setup({ isSelected: true, editsInPlace: true, onBranchKey });
      const textarea = screen.getByRole("textbox");

      expect(fireEvent.keyDown(textarea, { key: "Tab" })).toBe(false);
      expect(fireEvent.keyDown(textarea, { key: "Enter" })).toBe(false);
      expect(fireEvent.keyDown(textarea, { key: "ArrowDown" })).toBe(false);

      expect(onBranchKey.mock.calls).toEqual([
        ["note-1", "child"],
        ["note-1", "sibling"],
        ["note-1", "ArrowDown"],
      ]);
      expect(isEditingNote(textarea)).toBe(false);
    });

    it("枝の板では、選んだ付箋で使えるキーを読み上げに伝える", () => {
      setup({ isSelected: true, editsInPlace: true, onBranchKey: vi.fn() });
      expect(screen.getByRole("textbox")).toHaveAttribute(
        "aria-keyshortcuts",
        "Tab Enter ArrowUp ArrowDown ArrowLeft ArrowRight",
      );
    });

    it("板が扱わなかったキーは、これまでどおり（Enter で書き始める）", () => {
      const onBranchKey = vi.fn(() => false);
      setup({ isSelected: true, editsInPlace: true, onBranchKey });
      const textarea = screen.getByRole("textbox");

      fireEvent.keyDown(textarea, { key: "Enter" });

      expect(isEditingNote(textarea)).toBe(true);
    });

    it("書いている途中の Enter・Tab は、確定してから兄弟・子へ進む", () => {
      const onBranchKey = vi.fn(() => true);
      const onContentChange = vi.fn();
      setup({
        isSelected: true,
        editsInPlace: true,
        onBranchKey,
        onContentChange,
      });
      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.change(textarea, { target: { value: "直した" } });
      fireEvent.keyDown(textarea, { key: "Tab" });

      expect(onContentChange).toHaveBeenCalledWith("note-1", "直した");
      expect(onBranchKey).toHaveBeenCalledWith("note-1", "child");
    });

    it("書いている途中の Shift+Enter は改行のまま", () => {
      const onBranchKey = vi.fn(() => true);
      setup({ isSelected: true, editsInPlace: true, onBranchKey });
      clickNote();
      const textarea = screen.getByRole("textbox");
      fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

      expect(onBranchKey).not.toHaveBeenCalled();
      expect(isEditingNote(textarea)).toBe(true);
    });
  });

  describe("キーボード削除", () => {
    it("AT-011: 共有付箋はBackspaceでは削除しない", () => {
      const onDelete = vi.fn();
      setup({ isSelected: true, onDelete });

      fireEvent.keyDown(getNoteSurface(), { key: "Backspace" });

      expect(onDelete).not.toHaveBeenCalled();
    });

    it.each(["Delete", "Backspace"])(
      "選択中（非編集）の個人付箋で%sを押すとonDeleteを呼ぶ",
      (key) => {
        const onDelete = vi.fn();
        setup({
          isSelected: true,
          onDelete,
          note: buildNote({ visibility: "private" }),
        });

        fireEvent.keyDown(getNoteSurface(), { key });

        expect(onDelete).toHaveBeenCalledWith("note-1");
      },
    );

    it("canDeleteNote=falseではBackspace/DeleteでもonDeleteを呼ばない", () => {
      const onDelete = vi.fn();

      setup({
        isSelected: true,
        canDeleteNote: false,
        onDelete,
        note: buildNote({ visibility: "private" }),
      });

      fireEvent.keyDown(getNoteSurface(), { key: "Backspace" });
      fireEvent.keyDown(getNoteSurface(), { key: "Delete" });

      expect(onDelete).not.toHaveBeenCalled();
    });

    it.each(["Delete", "Backspace"])(
      "編集中の%sは文字削除でありonDeleteを呼ばない",
      (key) => {
        const onDelete = vi.fn();
        setup({
          isSelected: true,
          onDelete,
          note: buildNote({ visibility: "private" }),
        });

        clickNote();
        fireEvent.keyDown(screen.getByRole("textbox"), { key });

        expect(onDelete).not.toHaveBeenCalled();
      },
    );
  });

  describe("ドラッグ", () => {
    it.each([false, true])(
      "途中moveが届かなくても解放位置で移動を開始し、編集にしない selected=%s",
      (isSelected) => {
        const { props } = setup({ isSelected });
        const surface = getNoteSurface();
        fireEvent.pointerDown(surface, {
          pointerId: 1,
          buttons: 1,
          clientX: 50,
          clientY: 50,
        });
        fireEvent.pointerUp(surface, {
          pointerId: 1,
          buttons: 0,
          clientX: 120,
          clientY: 80,
        });
        expect(props.onDragStart).toHaveBeenCalledExactlyOnceWith(
          "note-1",
          expect.objectContaining({
            type: "pointerup",
            clientX: 120,
            clientY: 80,
          }),
          { clientX: 50, clientY: 50 },
        );
        expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
        expect(props.onSelect).not.toHaveBeenCalledWith(
          "note-1",
          expect.objectContaining({ bringToFront: true }),
        );
      },
    );
    it("閾値内のmoveの後に離した座標が遠ければドラッグとして扱う", () => {
      const { props } = setup({ isSelected: true });
      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        buttons: 1,
        clientX: 50,
        clientY: 50,
      });
      fireEvent.pointerMove(surface, {
        pointerId: 1,
        buttons: 1,
        clientX: 52,
        clientY: 51,
      });
      fireEvent.pointerUp(surface, {
        pointerId: 1,
        buttons: 0,
        clientX: 120,
        clientY: 80,
      });
      expect(props.onDragStart).toHaveBeenCalledOnce();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });
    it("移動禁止なら解放時の大きな移動も選択や編集へ化けない", () => {
      const { props } = setup({ isSelected: true, canMoveNote: false });
      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        buttons: 1,
        clientX: 50,
        clientY: 50,
      });
      fireEvent.pointerUp(surface, {
        pointerId: 1,
        buttons: 0,
        clientX: 120,
        clientY: 80,
      });
      expect(props.onDragStart).not.toHaveBeenCalled();
      expect(props.onSelect).not.toHaveBeenCalled();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });
    // 速く振りながら離すと、ブラウザは捕捉を外し、ボタンが離れた移動（buttons=0）を
    // 離す合図より先に届ける。
    it.each(["lostpointercapture", "buttons=0 の移動"])(
      "%sの後に離す合図が届くと、動き出す前なら付箋を選ぶ",
      (before) => {
        const { props } = setup();
        const surface = getNoteSurface();
        fireEvent.pointerDown(surface, {
          pointerId: 1,
          buttons: 1,
          clientX: 50,
          clientY: 50,
        });
        if (before === "lostpointercapture")
          fireEvent.lostPointerCapture(surface, { pointerId: 1 });
        else
          fireEvent.pointerMove(surface, {
            pointerId: 1,
            buttons: 0,
            clientX: 52,
            clientY: 50,
          });
        fireEvent.pointerUp(surface, {
          pointerId: 1,
          clientX: 52,
          clientY: 50,
        });
        expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("note-1", {
          shiftKey: false,
          bringToFront: true,
        });
        expect(props.onDragStart).not.toHaveBeenCalled();
      },
    );
    it("lostpointercaptureと buttons=0 の移動の後に離す合図が届くと、離した位置で移動を始める", () => {
      const { props } = setup();
      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        buttons: 1,
        clientX: 50,
        clientY: 50,
      });
      fireEvent.lostPointerCapture(surface, { pointerId: 1 });
      fireEvent.pointerMove(surface, {
        pointerId: 1,
        buttons: 0,
        clientX: 80,
        clientY: 50,
      });
      expect(props.onDragStart).not.toHaveBeenCalled();
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 80, clientY: 50 });
      expect(props.onDragStart).toHaveBeenCalledExactlyOnceWith(
        "note-1",
        expect.objectContaining({ type: "pointerup", clientX: 80 }),
        { clientX: 50, clientY: 50 },
      );
    });
    it.each([
      { clientX: 52, buttons: 0, ending: "0.5秒待つ" },
      { clientX: 80, buttons: 0, ending: "0.5秒待つ" },
      { clientX: 80, buttons: 0, ending: "次の押下が届く" },
      { clientX: 80, buttons: 2, ending: "すぐ" },
    ])(
      "主ボタンを失った移動（x=$clientX, buttons=$buttons）の後、離す合図が届かないまま「$ending」と押下を捨て、選択・編集・ドラッグを開始せず、次のクリックを受け付ける",
      ({ clientX, buttons, ending }) => {
        const { props } = setup({ isSelected: true });
        const surface = getNoteSurface();
        fireEvent.pointerDown(surface, {
          pointerId: 1,
          buttons: 1,
          clientX: 50,
          clientY: 50,
        });
        vi.useFakeTimers();
        try {
          fireEvent.pointerMove(surface, {
            pointerId: 1,
            buttons,
            clientX,
            clientY: 50,
          });
          if (ending === "0.5秒待つ") act(() => vi.advanceTimersByTime(501));
        } finally {
          vi.useRealTimers();
        }
        if (ending === "次の押下が届く")
          fireEvent.pointerDown(document.body, { pointerId: 1, buttons: 1 });
        fireEvent.pointerUp(surface, {
          pointerId: 1,
          clientX,
          clientY: 50,
        });

        expect(props.onDragStart).not.toHaveBeenCalled();
        expect(props.onSelect).not.toHaveBeenCalled();
        expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);

        clickNote();
        expect(props.onSelect).toHaveBeenCalledOnce();
        expect(isEditingNote(screen.getByRole("textbox"))).toBe(true);
      },
    );

    it("閾値を超えるポインター移動でonDragStartを呼ぶ", () => {
      const onDragStart = vi.fn();
      setup({
        note: buildNote({ x: 100, y: 100 }),
        onDragStart,
      });

      const surface = getNoteSurface();

      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 50,
        clientY: 50,
      });
      expect(onDragStart).not.toHaveBeenCalled();

      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 80,
        clientY: 70,
      });
      expect(onDragStart).toHaveBeenCalledWith("note-1", expect.any(Object), {
        clientX: 50,
        clientY: 50,
      });
    });

    it("閾値内の移動はクリック扱いでドラッグイベントを発火しない", () => {
      const onDragStart = vi.fn();
      setup({ onDragStart });

      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 50,
        clientY: 50,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 52,
        clientY: 51,
      });
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 52, clientY: 51 });

      expect(onDragStart).not.toHaveBeenCalled();
    });

    it("ドラッグ後のpointerupでは選択済みでも編集モードに入らない", () => {
      setup({ isSelected: true });

      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 50,
        clientY: 50,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 80,
        clientY: 70,
      });
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 80, clientY: 70 });

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });

    it("ドラッグ開始前のポインター移動は無視する", () => {
      const onDragStart = vi.fn();
      setup({ onDragStart });

      fireEvent.pointerMove(getNoteSurface(), {
        buttons: 1,
        pointerId: 1,
        clientX: 999,
        clientY: 999,
      });

      expect(onDragStart).not.toHaveBeenCalled();
    });
  });

  describe("無効化（未接続時）", () => {
    // WebSocket が connecting / closed の間は、操作してもサーバーに
    // 届かず（room-client が握りつぶす）画面だけ変化してしまう。
    // それを防ぐため disabled=true の間は選択・ドラッグ・編集開始・削除を
    // すべて無効化する。
    it("disabled中のpointerdownはonSelectを呼ばない", () => {
      const onSelect = vi.fn();
      setup({ disabled: true, onSelect });

      fireEvent.pointerDown(getNoteSurface(), {
        pointerId: 1,
        clientX: 0,
        clientY: 0,
      });

      expect(onSelect).not.toHaveBeenCalled();
    });

    it("disabled中はドラッグしてもonDragStartを呼ばない", () => {
      const onDragStart = vi.fn();
      setup({
        disabled: true,
        note: buildNote({ x: 100, y: 100 }),
        onDragStart,
      });

      const surface = getNoteSurface();
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        clientX: 50,
        clientY: 50,
      });
      fireEvent.pointerMove(surface, {
        buttons: 1,
        pointerId: 1,
        clientX: 80,
        clientY: 70,
      });
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 80, clientY: 70 });

      expect(onDragStart).not.toHaveBeenCalled();
    });

    it("disabled中は選択済みでもEnterで編集モードに入らない", () => {
      setup({ disabled: true, isSelected: true });

      fireEvent.keyDown(getNoteSurface(), { key: "Enter" });

      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    });

    it("disabled中は選択済みでもBackspace/DeleteでonDeleteを呼ばない", () => {
      const onDelete = vi.fn();
      setup({
        disabled: true,
        isSelected: true,
        onDelete,
        note: buildNote({ visibility: "private" }),
      });

      fireEvent.keyDown(getNoteSurface(), { key: "Backspace" });
      fireEvent.keyDown(getNoteSurface(), { key: "Delete" });

      expect(onDelete).not.toHaveBeenCalled();
    });

    it("編集中の切断では編集と未確定本文を保持し、送信しない", () => {
      const onContentChange = vi.fn();
      const { props, view } = setup({
        isSelected: true,
        onContentChange,
        note: buildNote({ content: "サーバー上の本文" }),
      });

      clickNote();
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "未送信の下書き" },
      });

      view.rerender(<NoteCard {...props} disabled />);

      expect(onContentChange).not.toHaveBeenCalled();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(true);
      expect(screen.getByDisplayValue("未送信の下書き")).toBeInTheDocument();
    });

    it("disabled中に手動でblurしてもonContentChangeを呼ばない", () => {
      const onContentChange = vi.fn();
      setup({ isSelected: true, disabled: true, onContentChange });

      const textarea = screen.getByRole("textbox");
      fireEvent.blur(textarea);

      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("付箋のサーフェスにaria-disabledが付く", () => {
      setup({ disabled: true });

      expect(getNoteSurface()).toHaveAttribute("aria-disabled", "true");
    });
  });

  describe("他ユーザーの更新の反映", () => {
    it("非編集時はnote.contentの更新を本文へ反映する", () => {
      const { props, view } = setup();

      view.rerender(
        <NoteCard {...props} note={buildNote({ content: "他人の更新" })} />,
      );

      expect(screen.getByDisplayValue("他人の更新")).toBeInTheDocument();
    });

    it("編集中はnote.contentの更新で本文を上書きしない", () => {
      const { props, view } = setup({ isSelected: true });

      clickNote();
      fireEvent.change(screen.getByRole("textbox"), {
        target: { value: "編集中の本文" },
      });

      view.rerender(
        <NoteCard
          {...props}
          isSelected
          note={buildNote({ content: "他人の更新" })}
        />,
      );

      expect(screen.getByDisplayValue("編集中の本文")).toBeInTheDocument();
    });
  });
});

it("選択した付箋の候補操作はホバーとフォーカスが外れても表示する", () => {
  setup({ isSelected: true, canExcludeNote: true });
  const surface = getNoteSurface();
  fireEvent.focus(surface);
  fireEvent.blur(surface);
  expect(screen.getByRole("button", { name: /^除外する/ })).toHaveClass(
    "opacity-100",
  );
});

// 除外・戻すを受けて付箋と選択を持つ、盤面の代わり。
function CandidateBoard({
  initiallySelected = false,
}: {
  initiallySelected?: boolean;
}) {
  const [note, setNote] = useState(buildNote());
  const [selected, setSelected] = useState(initiallySelected);
  return (
    <NoteCard
      note={note}
      isOwnDrag={false}
      isSelected={selected}
      canEditNote={false}
      canDeleteNote={false}
      canMoveNote
      canExcludeNote={!note.excluded}
      canRestoreNote={note.excluded}
      onSelect={() => setSelected(true)}
      onCandidateActionDismiss={() => setSelected(false)}
      onDragStart={vi.fn()}
      onContentChange={vi.fn()}
      onDelete={vi.fn()}
      onExclude={() => setNote((current) => ({ ...current, excluded: true }))}
      onRestore={() => setNote((current) => ({ ...current, excluded: false }))}
      vote={{
        phase: 3,
        displayMode: "hidden",
        selectedKind: null,
        voteRemaining: { subjective: 1, objective: 3 },
        canVote: true,
        pendingOperations: [],
        onVote: vi.fn(),
        onVoteRemove: vi.fn(),
      }}
    />
  );
}

function getCandidateAction() {
  return screen.getByRole("button", { name: /^除外(する|を戻す)/ });
}

// マウスで付箋からボタンへ移り、押す（ブラウザは押したボタンへフォーカスを移す）。
function pressCandidateActionWithMouse(
  point: { clientX?: number; clientY?: number } = {},
) {
  const surface = getNoteSurface();
  fireEvent.pointerEnter(surface);
  fireEvent.pointerLeave(surface);
  const action = getCandidateAction();
  fireEvent.pointerEnter(action);
  act(() => action.focus());
  fireEvent.click(action, { detail: 1, ...point });
}

describe("候補操作（除外・戻す）を隠す", () => {
  it("マウスで除外を押したら、その付箋を選ばず、戻すのボタンを残さない", () => {
    vi.useFakeTimers();
    try {
      render(<CandidateBoard />);
      pressCandidateActionWithMouse();

      expect(getCandidateAction()).toHaveAccessibleName(/^除外を戻す/);
      expect(getCandidateAction()).toHaveClass("opacity-0");
      expect(getCard()).not.toHaveAttribute("data-selected");
      // 隠れたボタンにフォーカスを残さない。
      expect(getCandidateAction()).not.toHaveFocus();

      // ポインターがボタンのあった場所から離れても、出てこない。
      fireEvent.pointerLeave(getCandidateAction());
      act(() => vi.advanceTimersByTime(1_000));
      expect(getCandidateAction()).toHaveClass("opacity-0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("マウスで戻すを押した後も、除外のボタンを残さない", () => {
    render(<CandidateBoard />);
    pressCandidateActionWithMouse();
    pressCandidateActionWithMouse();

    expect(getCandidateAction()).toHaveAccessibleName(/^除外する/);
    expect(getCandidateAction()).toHaveClass("opacity-0");
  });

  it("選んでいた付箋で押したら、選択を外してボタンを隠す", () => {
    render(<CandidateBoard initiallySelected />);
    expect(getCandidateAction()).toHaveClass("opacity-100");

    pressCandidateActionWithMouse();

    expect(getCard()).not.toHaveAttribute("data-selected");
    expect(getCandidateAction()).toHaveClass("opacity-0");
  });

  it("押した後に付箋へ乗り直すと出て、マウスが離れたら隠れる", () => {
    vi.useFakeTimers();
    try {
      render(<CandidateBoard />);
      pressCandidateActionWithMouse();
      fireEvent.pointerLeave(getCandidateAction());

      fireEvent.pointerEnter(getNoteSurface());
      expect(getCandidateAction()).toHaveClass("opacity-100");

      fireEvent.pointerLeave(getNoteSurface());
      act(() => vi.advanceTimersByTime(1_000));
      expect(getCandidateAction()).toHaveClass("opacity-0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("押したときポインターが付箋の上にあれば、乗り直すまで出さない", () => {
    render(<CandidateBoard />);
    vi.spyOn(getCard(), "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 100, 200, 120),
    );
    pressCandidateActionWithMouse({ clientX: 150, clientY: 150 });

    // ボタンが消えると、下にあった付箋へポインターが入った合図が届く。
    fireEvent.pointerLeave(getCandidateAction());
    fireEvent.pointerEnter(getNoteSurface());
    expect(getCandidateAction()).toHaveClass("opacity-0");

    fireEvent.pointerLeave(getNoteSurface());
    fireEvent.pointerEnter(getNoteSurface());
    expect(getCandidateAction()).toHaveClass("opacity-100");
  });

  it("キーボードで押したら、フォーカスをボタンに残して出したままにする", () => {
    render(<CandidateBoard />);
    act(() => getNoteSurface().focus());
    fireEvent.keyDown(getNoteSurface(), { key: "Tab" });
    expect(getCandidateAction()).toHaveFocus();

    // Enter・Space で押したときの click は detail が 0。
    fireEvent.click(getCandidateAction(), { detail: 0 });

    expect(getCandidateAction()).toHaveAccessibleName(/^除外を戻す/);
    expect(getCandidateAction()).toHaveFocus();
    expect(getCandidateAction()).toHaveClass("opacity-100");
    expect(getCard()).not.toHaveAttribute("data-selected");
  });

  it("処理中もボタンを disabled にせず、キーボードのフォーカスを失わせない", () => {
    const onExclude = vi.fn();
    setup({
      canExcludeNote: true,
      candidatePending: true,
      isSelected: true,
      onExclude,
    });
    const action = getCandidateAction();

    expect(action).not.toBeDisabled();
    expect(action).toHaveAttribute("aria-disabled", "true");
    act(() => action.focus());
    fireEvent.click(action, { detail: 0 });
    expect(onExclude).not.toHaveBeenCalled();
    expect(action).toHaveFocus();
  });

  it("ボタンの上の Esc で隠し、フォーカスを付箋へ戻す。Tab でまた出せる", () => {
    render(<CandidateBoard />);
    act(() => getNoteSurface().focus());
    fireEvent.keyDown(getNoteSurface(), { key: "Tab" });
    expect(getCandidateAction()).toHaveClass("opacity-100");

    fireEvent.keyDown(getCandidateAction(), { key: "Escape" });

    expect(getCandidateAction()).toHaveClass("opacity-0");
    expect(getNoteSurface()).toHaveFocus();

    fireEvent.keyDown(getNoteSurface(), { key: "Tab" });
    expect(getCandidateAction()).toHaveFocus();
    expect(getCandidateAction()).toHaveClass("opacity-100");
  });

  it("選んだ付箋では、ボタンの上の Esc で選択も外すよう伝える", () => {
    const onCandidateActionDismiss = vi.fn();
    setup({ canExcludeNote: true, isSelected: true, onCandidateActionDismiss });
    act(() => getCandidateAction().focus());

    fireEvent.keyDown(getCandidateAction(), { key: "Escape" });

    expect(onCandidateActionDismiss).toHaveBeenCalledOnce();
    expect(getNoteSurface()).toHaveFocus();
  });

  it("メニューの Esc は、メニューだけを閉じてフォーカスを付箋へ戻す", () => {
    const onCandidateActionDismiss = vi.fn();
    setup({ canExcludeNote: true, isSelected: true, onCandidateActionDismiss });
    fireEvent.contextMenu(getNoteSurface());
    const item = screen.getByRole("menuitem", { name: "除外する" });
    expect(item).toHaveFocus();

    fireEvent.keyDown(item, { key: "Escape" });

    expect(item).not.toBeInTheDocument();
    expect(getNoteSurface()).toHaveFocus();
    expect(onCandidateActionDismiss).not.toHaveBeenCalled();
  });

  it("付箋の上の Esc でも隠す", () => {
    render(<CandidateBoard />);
    act(() => getNoteSurface().focus());
    expect(getCandidateAction()).toHaveClass("opacity-100");

    fireEvent.keyDown(getNoteSurface(), { key: "Escape" });

    expect(getCandidateAction()).toHaveClass("opacity-0");
    expect(getNoteSurface()).toHaveFocus();
  });

  it("タッチで出したボタンは、ほかを押すと隠れる", () => {
    setup({ canExcludeNote: true });
    const surface = getNoteSurface();
    fireEvent.pointerDown(surface, { pointerId: 11, pointerType: "touch" });
    fireEvent.pointerUp(surface, { pointerId: 11, pointerType: "touch" });
    expect(getCandidateAction()).toHaveClass("opacity-100");

    fireEvent.pointerDown(document.body, {
      pointerId: 12,
      pointerType: "touch",
    });

    expect(getCandidateAction()).toHaveClass("opacity-0");
  });

  it("タッチで押して操作を済ませたら隠れる", () => {
    render(<CandidateBoard />);
    const surface = getNoteSurface();
    fireEvent.pointerDown(surface, { pointerId: 11, pointerType: "touch" });
    fireEvent.pointerUp(surface, { pointerId: 11, pointerType: "touch" });
    expect(getCandidateAction()).toHaveClass("opacity-100");

    fireEvent.click(getCandidateAction(), { detail: 1 });

    expect(getCandidateAction()).toHaveAccessibleName(/^除外を戻す/);
    expect(getCandidateAction()).toHaveClass("opacity-0");
  });

  it("メニューからマウスで選んだ後も、ボタンを残さない", () => {
    render(<CandidateBoard />);
    fireEvent.contextMenu(getNoteSurface());
    fireEvent.click(screen.getByRole("menuitem", { name: "除外する" }), {
      detail: 1,
    });

    expect(getCandidateAction()).toHaveClass("opacity-0");
    expect(getCard()).not.toHaveAttribute("data-selected");
  });
});

describe("#522 focus・pointerの境界", () => {
  it.each(["Escape", "blur"])(
    "閾値前の%sでpointer captureを解放し移動を再開しない",
    (reason) => {
      const { props } = setup({ isSelected: true });
      const surface = getNoteSurface();
      surface.hasPointerCapture = vi.fn(() => true);
      surface.releasePointerCapture = vi.fn();
      fireEvent.pointerDown(surface, {
        pointerId: 91,
        buttons: 1,
        clientX: 50,
        clientY: 60,
      });
      if (reason === "Escape") fireEvent.keyDown(surface, { key: "Escape" });
      else fireEvent.blur(window);
      expect(surface.releasePointerCapture).toHaveBeenCalledWith(91);
      fireEvent.pointerMove(surface, {
        pointerId: 91,
        buttons: 1,
        clientX: 80,
        clientY: 90,
      });
      expect(props.onDragStart).not.toHaveBeenCalled();
    },
  );

  it.each(["Enter", "h", "Delete", "Backspace"])(
    "AT-005: 未選択focusで%sは対象化だけを行う",
    (key) => {
      const { props } = setup({ note: buildNote({ visibility: "private" }) });
      fireEvent.keyDown(getNoteSurface(), { key });
      expect(props.onSelect).toHaveBeenCalledWith("note-1");
      expect(props.onDelete).not.toHaveBeenCalled();
      expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    },
  );
  it("AT-023: IME変換中のEnterは本文編集を開始しない", () => {
    setup({ isSelected: true });
    fireEvent.keyDown(getNoteSurface(), { key: "Enter", isComposing: true });
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
  });
  it("AT-002: handの付箋Enterは対象化のみ、再clickでも編集しない", () => {
    const { props } = setup({
      isSelected: true,
      ...{ interactionTool: "hand" as const },
    });
    fireEvent.keyDown(getNoteSurface(), { key: "Enter" });
    clickNote();
    expect(props.onSelect).toHaveBeenCalledWith("note-1");
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
  });
  it("AT-006: Shiftはpointerupでtoggleを通知し再click編集しない", () => {
    const { props } = setup({ isSelected: true });
    fireEvent.pointerDown(getNoteSurface(), { pointerId: 1, shiftKey: true });
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerUp(getNoteSurface(), { pointerId: 1 });
    expect(props.onSelect).toHaveBeenCalledWith("note-1", {
      shiftKey: true,
      bringToFront: false,
    });
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
  });
  it("AT-007: 複数選択中は本文・Delete・候補操作を発火しない", () => {
    const { props } = setup({
      isSelected: true,
      canExcludeNote: true,
      ...{ isMultiSelected: true },
    });
    fireEvent.keyDown(getNoteSurface(), { key: "h" });
    fireEvent.keyDown(getNoteSurface(), { key: "Delete" });
    expect(props.onDelete).not.toHaveBeenCalled();
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    expect(
      screen.queryByRole("button", { name: /^除外する/ }),
    ).not.toBeInTheDocument();
  });
  it("AT-003: 禁止dragを編集clickへ落とさない", () => {
    setup({ isSelected: true, canMoveNote: false });
    fireEvent.pointerDown(getNoteSurface(), {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    fireEvent.pointerMove(getNoteSurface(), {
      buttons: 1,
      pointerId: 1,
      clientX: 80,
      clientY: 10,
    });
    fireEvent.pointerUp(getNoteSurface(), {
      pointerId: 1,
      clientX: 80,
      clientY: 10,
    });
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
  });
  it("AT-002: 別pointerのmove/upは押下を奪わない", () => {
    const { props } = setup({ isSelected: true });
    fireEvent.pointerDown(getNoteSurface(), {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    fireEvent.pointerMove(getNoteSurface(), {
      buttons: 1,
      pointerId: 2,
      clientX: 80,
      clientY: 10,
    });
    fireEvent.pointerUp(getNoteSurface(), { pointerId: 2 });
    expect(props.onDragStart).not.toHaveBeenCalled();
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
    fireEvent.pointerUp(getNoteSurface(), {
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(true);
  });
  it("AT-004: pointercancelの後のupでは編集しない", () => {
    setup({ isSelected: true });
    fireEvent.pointerDown(getNoteSurface(), { pointerId: 1 });
    fireEvent.pointerCancel(getNoteSurface(), { pointerId: 1 });
    fireEvent.pointerUp(getNoteSurface(), { pointerId: 1 });
    expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
  });
  it.each(["Delete", "Backspace"])(
    "AT-011: %sのrepeatで次の対象を連続削除しない",
    (key) => {
      const { props } = setup({
        isSelected: true,
        note: buildNote({ visibility: "private" }),
      });
      fireEvent.keyDown(getNoteSurface(), { key, repeat: true });
      expect(props.onDelete).not.toHaveBeenCalled();
    },
  );
});

it("AT-002: window blur後に古いpointerupで編集を始めない", () => {
  setup({ isSelected: true });
  fireEvent.pointerDown(getNoteSurface(), { pointerId: 1 });
  fireEvent.blur(window);
  fireEvent.pointerUp(getNoteSurface(), { pointerId: 1 });
  expect(isEditingNote(screen.getByRole("textbox"))).toBe(false);
});
it("AT-011: 共有付箋はDeleteで削除権限を増やさない", () => {
  const { props } = setup({ isSelected: true });
  fireEvent.keyDown(getNoteSurface(), { key: "Delete" });
  expect(props.onDelete).not.toHaveBeenCalled();
});

it("AT-004: composition中のEscapeはisComposing通知なしでも本文編集を終えない", () => {
  setup({ isSelected: true });
  clickNote();
  const editor = screen.getByRole("textbox");
  fireEvent.compositionStart(editor);
  fireEvent.keyDown(editor, { key: "Escape" });
  expect(isEditingNote(editor)).toBe(true);
});

it("IMEのblur後に予約した保存は、実行前に共有操作が停止したら下書きを変更しない", () => {
  vi.useFakeTimers();
  try {
    const onDraftChange = vi.fn();
    const onDraftCompositionEnd = vi.fn();
    const { props, view } = setup({
      isSelected: true,
      onDraftChange,
      onDraftCompositionEnd,
    });
    clickNote();
    const editor = screen.getByRole("textbox");
    fireEvent.compositionStart(editor);
    fireEvent.change(editor, { target: { value: "回収する変換入力" } });
    fireEvent.blur(editor);
    fireEvent.compositionEnd(editor);
    expect(onDraftCompositionEnd).toHaveBeenCalledWith(
      "note-1",
      "回収する変換入力",
    );
    onDraftChange.mockClear();
    view.rerender(<NoteCard {...props} disabled />);
    act(() => vi.runAllTimers());
    expect(onDraftChange).not.toHaveBeenCalled();
    expect(props.onContentChange).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

describe("ふきだし型の付箋", () => {
  it("文字の長さで幅が変わり、付箋型は幅が変わらない", () => {
    const { view, props } = setup({
      note: buildNote({ content: "はい" }),
      noteStyle: "bubble",
    });
    const short = Number.parseFloat(getCard().style.width);
    expect(getCard()).toHaveAttribute("data-note-style", "bubble");
    expect(short).toBeLessThan(NOTE_WIDTH);
    view.rerender(
      <NoteCard
        {...props}
        note={buildNote({ content: "駅前の商店街でゴミ拾いイベント" })}
      />,
    );
    expect(Number.parseFloat(getCard().style.width)).toBeGreaterThan(short);
    view.rerender(
      <NoteCard
        {...props}
        noteStyle="sticky"
        note={buildNote({ content: "はい" })}
      />,
    );
    expect(getCard().style.width).toBe(`${NOTE_WIDTH}px`);
    expect(getCard()).not.toHaveAttribute("data-note-style", "bubble");
  });
});

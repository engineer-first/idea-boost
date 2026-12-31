import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { MEMBER_COLOR_ASSIGNMENT_ORDER } from "@/contracts/room-protocol";
import { buildNote } from "@/contracts/room-protocol.fixture";
import { NOTE_COLOR_NAMES } from "@/features/room-members";
import { NoteCard } from "./note-card";

const meta = {
  title: "Notes/NoteCard",
  component: NoteCard,
  parameters: {
    layout: "padded",
  },
  args: {
    note: buildNote(),
    isOwnDrag: false,
    isSelected: false,
    canEditNote: true,
    canDeleteNote: true,
    canMoveNote: true,
    onSelect: fn(),
    onDragStart: fn(),
    onContentChange: fn(),
    onDelete: fn(),
    vote: {
      phase: 3,
      displayMode: "hidden",
      selectedKind: null,
      voteRemaining: { subjective: 1, objective: 3 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
  decorators: [
    (Story) => (
      <div style={{ position: "relative", width: 400, minHeight: 300 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NoteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const RightEdgeContent: Story = {
  args: {
    note: buildNote({
      content: "（例）どうすれば、買い物を忘れずに安くできるだろう？",
      color: "purple",
    }),
  },
};

export const Empty: Story = {
  args: {
    note: buildNote({ content: "" }),
  },
};

export const LongContent: Story = {
  args: {
    note: buildNote({
      content:
        "長めのメモの例です。本文が基準高に収まらない場合は、文字サイズを保ったまま全文が見える高さまで付箋が伸びます。".repeat(
          2,
        ),
    }),
  },
};

export const ShortAt12px: Story = {
  args: {
    note: buildNote({ content: "短い本文", fontSize: 12 }),
  },
};

export const MediumAt14px: Story = {
  args: {
    note: buildNote({
      content:
        "中程度の本文です。改行や折り返しを含んでも、付箋の中で全文を続けて読めます。\n操作のための余白も保ちます。",
      fontSize: 14,
    }),
  },
};

export const LongAt24px: Story = {
  args: {
    note: buildNote({
      content:
        "24pxの長文です。文字を自動で縮小せず、本文の終わりまで表示できるように付箋そのものが縦へ伸びます。".repeat(
          6,
        ),
      fontSize: 24,
    }),
    className: "relative",
    style: {},
  },
};

export const MaximumLengthAt24px: Story = {
  args: {
    note: buildNote({
      content: "最大長の確認用本文。".repeat(200).slice(0, 2_000),
      fontSize: 24,
    }),
    className: "relative",
    style: {},
  },
};

// 2軸マップの全体表示（倍率0.5）で本文を画面上12pxに保つときの見た目。
// 枠は16pxの高さのまま、入りきらない本文は行の途中で切らずに「…」で省く。
const IDEA_MAP_CLAMPED_CONTENT =
  "空きコマ勉強マッチ：科目・空き時間の募集にワンタップで参加。授業の合間に一緒に勉強できる人を探せる。";

export const ClampedInIdeaMap: Story = {
  args: {
    note: buildNote({ content: IDEA_MAP_CLAMPED_CONTENT }),
    bodyFontSize: 24,
    className: "relative",
    style: {},
  },
};

// 検索で当たった言葉の塗り。後ろに敷いた文字の折り返しが、本文と重なることを見る。
export const SearchHit: Story = {
  name: "検索の当たり",
  args: {
    note: buildNote({ content: IDEA_MAP_CLAMPED_CONTENT }),
    searchTerms: ["勉強", "合間"],
  },
};

export const SearchHitDecided: Story = {
  name: "検索の当たり：決定した付箋",
  args: { ...SearchHit.args, isDecided: true },
};

export const SearchHitBubble: Story = {
  name: "検索の当たり：ふきだし型",
  args: { ...SearchHit.args, noteStyle: "bubble" },
};

export const SearchHitInIdeaMap: Story = {
  name: "検索の当たり：2 軸マップ",
  args: { ...SearchHit.args, bodyFontSize: 24 },
};

export const ClampedInIdeaMapDecided: Story = {
  args: {
    note: buildNote({ content: IDEA_MAP_CLAMPED_CONTENT }),
    bodyFontSize: 24,
    isDecided: true,
    className: "relative",
    style: {},
  },
};

export const ClampedInIdeaMapResult: Story = {
  args: {
    note: buildNote({ content: IDEA_MAP_CLAMPED_CONTENT }),
    bodyFontSize: 24,
    editingDisabled: true,
    className: "relative",
    style: {},
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

// 単一選択。privateのDelete、再click・Enter・文字入力は対象権限に従う。
export const Selected: Story = {
  args: {
    isSelected: true,
  },
};

export const DirectInput: Story = {
  args: {
    isSelected: true,
    note: buildNote({ content: "" }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const surface = canvas.getByRole("button", { name: "付箋" });
    surface.focus();
    await userEvent.keyboard("a");
    await expect(canvas.getByRole("textbox")).toHaveValue("a");
  },
};

// 自分がドラッグ中: 「持ち上げた」表現として影が深くなる。
export const Dragging: Story = {
  args: {
    isSelected: true,
    isOwnDrag: true,
  },
  play: async ({ canvasElement }) => {
    const surface = within(canvasElement).getByRole("button", { name: "付箋" });
    fireEvent.pointerDown(surface, { pointerId: 1, clientX: 20, clientY: 20 });
    fireEvent.pointerMove(surface, {
      pointerId: 1,
      buttons: 1,
      clientX: 40,
      clientY: 40,
    });
    await expect(surface.closest('[data-testid="note-card"]')).toHaveAttribute(
      "data-grab",
      "held",
    );
  },
};

export const Voted: Story = {
  args: {
    note: buildNote({
      dotVotes: {
        subjective: { count: 1, votedByMe: true, ownCount: 1 },
        objective: { count: 3, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "voting",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 1 },
      canVote: true,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

export const VotePreview: Story = {
  args: {
    vote: {
      phase: 3,
      displayMode: "voting",
      selectedKind: "subjective",
      voteRemaining: { subjective: 1, objective: 3 },
      canVote: true,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

export const Decided: Story = {
  args: {
    isDecided: true,
  },
};

export const ExcludedForHost: Story = {
  args: {
    note: buildNote({ excluded: true }),
    canEditNote: false,
    canDeleteNote: false,
    canMoveNote: false,
    canExcludeNote: true,
    canRestoreNote: true,
    onExclude: fn(),
    onRestore: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const card = canvas.getByTestId("note-card");
    const surface = canvas.getByRole("button", { name: "除外済みの付箋" });
    const restore = page.getByRole("button", { name: /^除外を戻す/ });

    await userEvent.hover(surface);
    await waitFor(() => expect(restore).toBeVisible());
    await userEvent.unhover(surface);
    surface.focus();
    await waitFor(() => expect(restore).toBeVisible());
    // 実タッチはbrowserテストで検証する。storyではfocus時の読みやすさを確認。
    await waitFor(() => expect(getComputedStyle(card).opacity).toBe("0.9"));
    await expect(canvas.getByText("除外済み", { exact: true })).toBeVisible();
  },
};

export const CandidateContextMenu: Story = {
  args: {
    canExcludeNote: true,
    onExclude: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const surface = canvas.getByRole("button", { name: "付箋" });

    fireEvent.contextMenu(surface);
    await expect(args.onExclude).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("menuitem", { name: "除外する" }));
    await expect(args.onExclude).toHaveBeenCalledWith("note-1");
  },
};

export const CandidateActionForTouch: Story = {
  args: {
    canExcludeNote: true,
    onExclude: fn(),
  },
};

export const MultipleCandidateActionsForTouch: Story = {
  args: {
    canExcludeNote: true,
    onExclude: fn(),
  },
  render: (args) => (
    <>
      <NoteCard
        {...args}
        note={buildNote({ id: "first-note", content: "最初の付箋" })}
        style={{ left: 20, top: 20 }}
      />
      <NoteCard
        {...args}
        note={buildNote({ id: "second-note", content: "次の付箋" })}
        style={{ left: 220, top: 20 }}
      />
    </>
  ),
};

export const OverlappedCandidateAction: Story = {
  args: {
    canExcludeNote: true,
    onExclude: fn(),
  },
  render: (args) => (
    <>
      <NoteCard
        {...args}
        note={buildNote({
          id: "target-note",
          content: "奥にある候補",
        })}
        style={{ left: 30, top: 30, zIndex: 1 }}
      />
      <NoteCard
        {...args}
        note={buildNote({
          id: "front-note",
          content: "手前の付箋",
        })}
        style={{ left: 54, top: 80, zIndex: 2 }}
      />
    </>
  ),
  play: async ({ canvasElement }) => {
    const target = canvasElement.querySelector<HTMLElement>(
      '[data-note-id="target-note"]',
    );
    if (!target) throw new Error("対象の付箋がありません");
    const surface = within(target).getByRole("button", { name: "付箋" });
    const action = canvasElement.ownerDocument.querySelector<HTMLButtonElement>(
      '[data-candidate-action-note-id="target-note"]',
    );
    if (!action) throw new Error("対象の候補操作がありません");

    await userEvent.hover(surface);
    await waitFor(() => expect(action).toBeVisible());
    await expect(target).not.toContainElement(action);
  },
};

export const ExcludedKeyboardMenu: Story = {
  args: {
    note: buildNote({ excluded: true }),
    canEditNote: false,
    canDeleteNote: false,
    canMoveNote: false,
    canRestoreNote: true,
    onRestore: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const surface = canvas.getByRole("button", { name: "除外済みの付箋" });
    surface.focus();
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    const menuItem = page.getByRole("menuitem", { name: "除外を戻す" });
    await expect(menuItem).toHaveFocus();
    await expect(args.onRestore).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expect(args.onRestore).toHaveBeenCalledWith("note-1");
  },
};

export const ExcludedForParticipant: Story = {
  args: {
    note: buildNote({ excluded: true }),
    canEditNote: false,
    canDeleteNote: false,
    canMoveNote: false,
    canExcludeNote: false,
    canRestoreNote: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const card = canvas.getByTestId("note-card");
    const surface = canvas.getByRole("button", { name: "除外済みの付箋" });

    surface.focus();

    await waitFor(() => expect(getComputedStyle(card).opacity).toBe("0.9"));
    await expect(canvas.getByText("除外済み", { exact: true })).toBeVisible();
    await expect(
      page.queryByRole("button", { name: /^除外を戻す/ }),
    ).not.toBeInTheDocument();
  },
};

export const ResultStep: Story = {
  args: {
    isSelected: true,
    editingDisabled: true,
    note: buildNote({
      content: "0票のときは結果シールも票数も表示しません。",
      dotVotes: {
        subjective: { count: 0, votedByMe: false, ownCount: 0 },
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
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

// 自分の AI が書いた付箋に、人と AI の票が入った結果。AI の票は白抜きの丸に水色の線。
export const ResultAiAuthored: Story = {
  args: {
    editingDisabled: true,
    note: buildNote({
      content: "使う人の 1 日の流れから見直す",
      aiAuthored: true,
      dotVotes: {
        subjective: { count: 1, votedByMe: false, ownCount: 0 },
        objective: { count: 3, votedByMe: false, ownCount: 0 },
      },
      dotVoteStickers: [
        { id: "s1", kind: "subjective", x: 0.5, y: 0.5 },
        { id: "o1", kind: "objective", x: 0.5, y: 0.5 },
        { id: "o2", kind: "objective", x: 0.5, y: 0.5 },
        { id: "o3", kind: "objective", x: 0.5, y: 0.5, ai: true },
      ],
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

export const ResultWithFewVotes: Story = {
  args: {
    editingDisabled: true,
    note: buildNote({
      content: "少数票は1票1枚のシールで比較できます。",
      dotVotes: {
        subjective: { count: 1, votedByMe: false, ownCount: 0 },
        objective: { count: 3, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

export const ResultWithLongContent: Story = {
  args: {
    editingDisabled: true,
    note: buildNote({
      content:
        "長文のアイデアでも、本文が結果シールの下へ潜り込まないように付箋の内側に専用の結果余白を確保します。本文はスクロールして全文を読めます。",
      dotVotes: {
        subjective: { count: 2, votedByMe: false, ownCount: 0 },
        objective: { count: 7, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

export const ResultWithManyVotes: Story = {
  args: {
    editingDisabled: true,
    note: buildNote({
      content: "票が多いと、札のシールは重なりを詰め、票数で示します。",
      dotVotes: {
        subjective: { count: 12, votedByMe: false, ownCount: 0 },
        objective: { count: 27, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

const resultVote = {
  phase: 3 as const,
  displayMode: "result" as const,
  selectedKind: null,
  voteRemaining: { subjective: 0, objective: 0 },
  canVote: false,
  pendingOperations: [],
  onVote: fn(),
  onVoteRemove: fn(),
};
const someVotes = {
  subjective: { count: 3, votedByMe: false, ownCount: 0 },
  objective: { count: 2, votedByMe: false, ownCount: 0 },
};

// 吹き出し型も、票は右下の角に枠をまたいで貼る札で出し、中に余白を取らない。
export const ResultBubble: Story = {
  args: {
    editingDisabled: true,
    noteStyle: "bubble",
    note: buildNote({ content: "駅前にベンチを増やす", dotVotes: someVotes }),
    vote: resultVote,
  },
};

// 右下の札が隣の付箋に掛かるときは、右下のまま白で縁取って前に出す。
// ほかの札に掛かるときは、盤面が決めた幅だけ下の辺に沿って左へずらす。
export const ResultRaisedBadge: Story = {
  args: {
    editingDisabled: true,
    voteBadgePlacement: { shift: 24, raised: true },
    note: buildNote({ content: "図書室を夜まで開ける", dotVotes: someVotes }),
    vote: resultVote,
  },
};

export const ResultWithCandidateAction: Story = {
  args: {
    editingDisabled: true,
    canEditNote: false,
    canDeleteNote: false,
    canMoveNote: false,
    canExcludeNote: true,
    onExclude: fn(),
    note: buildNote({
      content: "付箋外の候補操作と結果表示を重ねずに表示します。",
      dotVotes: {
        subjective: { count: 3, votedByMe: false, ownCount: 0 },
        objective: { count: 8, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByRole("button", { name: "付箋" }));
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).getByRole("button", {
          name: /^除外する/,
        }),
      ).toBeVisible(),
    );
  },
};

export const ResultExcludedForHost: Story = {
  args: {
    editingDisabled: true,
    canEditNote: false,
    canDeleteNote: false,
    canMoveNote: false,
    canRestoreNote: true,
    onRestore: fn(),
    note: buildNote({
      content: "候補外の本文・票・配置は保ったまま戻せます。",
      excluded: true,
      dotVotes: {
        subjective: { count: 2, votedByMe: false, ownCount: 0 },
        objective: { count: 5, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(
      canvas.getByRole("button", { name: "除外済みの付箋" }),
    );
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).getByRole("button", {
          name: /^除外を戻す/,
        }),
      ).toBeVisible(),
    );
  },
};

export const ResultWithDecision: Story = {
  args: {
    isDecided: true,
    editingDisabled: true,
    note: buildNote({
      content: "決定済みの印と結果表示を同時に確認できます。",
      dotVotes: {
        subjective: { count: 4, votedByMe: false, ownCount: 0 },
        objective: { count: 10, votedByMe: false, ownCount: 0 },
      },
    }),
    vote: {
      phase: 3,
      displayMode: "result",
      selectedKind: null,
      voteRemaining: { subjective: 0, objective: 0 },
      canVote: false,
      pendingOperations: [],
      onVote: fn(),
      onVoteRemove: fn(),
    },
  },
};

/** 右隣が近いとき盤面が選ぶ左上のはんこ。本文は左の余白を広げて1行目をはんこから逃がす。 */
export const ResultWithDecisionStampTopLeft: Story = {
  args: {
    ...ResultWithLongContent.args,
    isDecided: true,
    decisionPlacement: { originX: 1, originY: 0.5, stampCorner: "top-left" },
  },
};

/** 右上がグループ名に重なるとき盤面が選ぶ右下のはんこ。票の札は右下のまま、はんこの左へずれる。 */
export const ResultWithDecisionStampBottomRight: Story = {
  args: {
    ...ResultWithLongContent.args,
    isDecided: true,
    decisionPlacement: {
      originX: 0.5,
      originY: 0,
      stampCorner: "bottom-right",
    },
  },
};

export const ResultOnDarkCanvas: Story = {
  args: {
    ...ResultWithManyVotes.args,
    className: "relative",
    style: {},
  },
  decorators: [
    (Story) => (
      <div className="rounded-lg bg-slate-950 p-12">
        <Story />
      </div>
    ),
  ],
};

// 基本高を超える前後。投票結果も同じ本文領域を確保する。
export const HeightBoundary: Story = {
  render: (args) => (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(4, 200px)",
        alignItems: "start",
        gap: 24,
      }}
    >
      {[14, 18, 24].flatMap((fontSize) =>
        [3, 4, 5, 6].map((lines) => (
          <div key={`${fontSize}-${lines}`}>
            <p>
              {fontSize}px・{lines}行
            </p>
            <NoteCard
              {...args}
              note={buildNote({
                id: `height-${fontSize}-${lines}`,
                content: Array.from({ length: lines }, () => "行").join("\n"),
                fontSize,
              })}
              className="relative"
              style={{}}
            />
          </div>
        )),
      )}
    </div>
  ),
};

export const HeightBoundaryWithResults: Story = {
  ...HeightBoundary,
  args: {
    vote: { ...meta.args.vote, displayMode: "result" },
  },
};

// 右端まで本文を広げても、折り返しと下部の票・決定表示が干渉しない。
export const TextWidthBoundary: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-start gap-6">
      {[12, 14, 24].flatMap((fontSize) =>
        (["hidden", "voting", "result"] as const).map((displayMode) => (
          <NoteCard
            {...args}
            key={`${fontSize}-${displayMode}`}
            note={buildNote({
              id: `width-${fontSize}-${displayMode}`,
              content:
                "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ",
              fontSize,
              dotVotes: {
                subjective: { count: 2, votedByMe: false, ownCount: 0 },
                objective: { count: 7, votedByMe: false, ownCount: 0 },
              },
            })}
            isDecided={displayMode === "result"}
            vote={{ ...args.vote, displayMode }}
            className="relative"
            style={{}}
          />
        )),
      )}
    </div>
  ),
};

export const SelectedCandidate: Story = {
  args: { isSelected: true, canExcludeNote: true, canEditNote: false },
};
export const CandidatePending: Story = {
  args: {
    note: buildNote({ excluded: true }),
    isSelected: true,
    canRestoreNote: true,
    candidatePending: true,
    canEditNote: false,
  },
};
export const SelectedExcludedForParticipant: Story = {
  args: {
    note: buildNote({ excluded: true }),
    isSelected: true,
    canMoveNote: true,
    canEditNote: false,
    canExcludeNote: false,
    canRestoreNote: false,
  },
};

export const MultiSelected: Story = {
  args: { isSelected: true, isMultiSelected: true, canExcludeNote: true },
};
export const Hand: Story = {
  args: { isSelected: true, interactionTool: "hand" },
};

export const DecidedWithVotingStickers: Story = {
  args: {
    isDecided: true,
    isSelected: true,
    note: buildNote({
      content: "ABCDEFGH",
      dotVoteStickers: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          kind: "objective",
          x: 0.25,
          y: 0.75,
        },
      ],
    }),
    vote: { ...meta.args.vote, displayMode: "voting", canVote: true },
  },
};

type ColorGridState = "plain" | "selected" | "adoptionFocused" | "decided";

// 全20色の地の上で、本文・選択の青い輪・注目のオレンジ・決定の緑・投票のシールが見えるかを並べて確かめる。
// 並びは新しい参加者へ割り当てる順。
function renderColorGrid(state: ColorGridState): Story["render"] {
  return (args) => (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(5, 200px)",
        alignItems: "start",
        gap: 48,
      }}
    >
      {MEMBER_COLOR_ASSIGNMENT_ORDER.map((color, index) => (
        <NoteCard
          {...args}
          key={color}
          note={buildNote({
            id: `color-${color}`,
            color,
            content: `${index + 1}. ${NOTE_COLOR_NAMES[color]}`,
            dotVotes: {
              subjective: { count: 2, votedByMe: false, ownCount: 0 },
              objective: { count: 3, votedByMe: false, ownCount: 0 },
            },
          })}
          isSelected={state === "selected"}
          isAdoptionFocused={state === "adoptionFocused"}
          isDecided={state === "decided"}
          vote={{
            ...args.vote,
            displayMode: state === "plain" ? "hidden" : "result",
          }}
          className="relative"
          style={{}}
        />
      ))}
    </div>
  );
}

export const AllColors: Story = {
  parameters: { layout: "padded" },
  render: renderColorGrid("plain"),
};

export const AllColorsSelected: Story = {
  ...AllColors,
  render: renderColorGrid("selected"),
};

export const AllColorsAdoptionFocused: Story = {
  ...AllColors,
  render: renderColorGrid("adoptionFocused"),
};

export const AllColorsDecided: Story = {
  ...AllColors,
  render: renderColorGrid("decided"),
};

// ふきだし型。本文の長さで幅が変わり、空でも書き込める幅を残す。
export const Bubble: Story = {
  name: "ふきだし型",
  args: {
    noteStyle: "bubble",
    note: buildNote({ content: "駅前でゴミ拾い" }),
    className: "relative",
    style: {},
  },
  decorators: [
    (Story, { args }) => (
      <div className="flex flex-col gap-10">
        <Story />
        <NoteCard
          {...args}
          note={buildNote({ id: "bubble-short", content: "はい" })}
        />
        <NoteCard
          {...args}
          note={buildNote({
            id: "bubble-long",
            content: "商店街の空き店舗を、放課後の勉強スペースとして開く",
            color: "blue",
          })}
        />
      </div>
    ),
  ],
};

// 決選投票の後の結果。前の投票の票は、今の票の手前に灰色の小さな札で残る。
export const ResultWithPreviousVotes: Story = {
  args: {
    ...ResultStep.args,
    note: buildNote({
      content: "決選投票で残った付箋",
      dotVotes: {
        subjective: { count: 2, votedByMe: false, ownCount: 0 },
        objective: { count: 1, votedByMe: false, ownCount: 0 },
      },
      previousVotes: { subjective: 3, objective: 4 },
    }),
  },
};

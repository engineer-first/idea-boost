import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { AutoGroupButton } from "./auto-group-button";
import { CanvasZoomControls } from "./canvas-zoom-controls";
import type { MoveHistoryControlsProps } from "./move-history-controls";
import { SharingReactionControls } from "./sharing-reaction-controls";

const meta = {
  title: "Room/CanvasZoomControls",
  component: CanvasZoomControls,
  args: {
    zoom: 1,
    onZoomOut: fn(),
    onResetZoom: fn(),
    onZoomIn: fn(),
    onFitToNotes: fn(),
  },
} satisfies Meta<typeof CanvasZoomControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Zoomed: Story = {
  args: { zoom: 2.5 },
};

export const WithSearch: Story = {
  name: "付箋を探す入口つき",
  args: { onSearchOpen: fn() },
};

export const Tools: Story = {
  args: { interactionTool: "select", onToolChange: fn() },
};

// フリーボードの道具の列。ペンと投票を足す。
export const FreeBoardTools: Story = {
  args: {
    ...Tools.args,
    showPenTool: true,
    showVoteTool: true,
    voteToolActive: false,
    onVoteToolToggle: fn(),
  },
};

// ペンの絵が、選んでいる種類と色を映す（赤のペン・黄の蛍光ペン）。
export const FreeBoardRedPen: Story = {
  name: "ペン：赤",
  args: {
    ...FreeBoardTools.args,
    interactionTool: "pen",
    penKind: "pen",
    penColor: "red",
  },
};
export const FreeBoardYellowHighlighter: Story = {
  name: "蛍光ペン：黄",
  args: {
    ...FreeBoardTools.args,
    interactionTool: "pen",
    penKind: "highlighter",
    penColor: "yellow",
  },
};

// 文字と図形の道具。図形の絵は最後に使った形（ここでは矢印）を映し、ペン・画像と同じ大きさに見える。
export const FreeBoardShapeTools: Story = {
  name: "文字と図形",
  args: {
    ...FreeBoardTools.args,
    showShapeTools: true,
    shapeKind: "arrow",
    interactionTool: "shape",
  },
};
// スマホ縦。道具の列が下で横 1 段になる。
export const FreeBoardShapeToolsCompact: Story = {
  name: "文字と図形：スマホ縦",
  args: {
    ...FreeBoardTools.args,
    showShapeTools: true,
    shapeKind: "ellipse",
    interactionTool: "text",
    compactTools: true,
  },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// 投票モードに入っているとき。投票の道具が押された見た目になる。
export const FreeBoardVoteToolActive: Story = {
  args: { ...FreeBoardTools.args, voteToolActive: true },
};

// フリーボードの道具欄の AI でグループ分け。投票の下に、ほかの道具と同じ形で並ぶ。
export const FreeBoardToolsWithAi: Story = {
  args: {
    ...FreeBoardTools.args,
    aiTool: (className, side) => (
      <AutoGroupButton
        variant="tool"
        triggerClassName={className}
        side={side}
        status="ready"
        reason={null}
        pending={false}
        connected
        open={false}
        previewing={false}
        proposal={null}
        proposalError={null}
        onPreview={fn()}
        onClose={fn()}
        onApply={fn()}
      />
    ),
  },
};

// スマホ縦の幅。道具欄が下に寄り、案のカードは上に開く。
export const FreeBoardToolsWithAiCompact: Story = {
  args: { ...FreeBoardToolsWithAi.args, compactTools: true },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

// 整理・投票・決定のステップの道具の列。選択・手のひらの下にコメントの道具が 1 つ足される。
export const CommentTool: Story = {
  name: "コメント",
  args: { ...Tools.args, showCommentTool: true, onCommentToolToggle: fn() },
};
// コメントを書くモードに入っているとき。選択の代わりにコメントの道具が押された見た目になる。
export const CommentToolActive: Story = {
  name: "コメント：書くモード",
  args: { ...CommentTool.args, commentToolActive: true },
};
// スマホ縦。道具の列は下で横 1 段になり、コメントの道具だけが出る。
export const CommentToolCompact: Story = {
  name: "コメント：スマホ縦",
  args: {
    ...CommentTool.args,
    compactTools: true,
    showNavigationControls: false,
  },
  parameters: { viewport: { defaultViewport: "mobile1" } },
};

export const DisabledTools: Story = {
  args: { ...Tools.args, toolDisabled: true },
};

const moveHistory: MoveHistoryControlsProps = {
  undo: { label: "2枚の付箋の移動", reason: null, disabled: false },
  redo: {
    label: "移動をやり直す",
    reason: "",
    disabled: true,
  },
  pending: false,
  onUndo: fn(),
  onRedo: fn(),
};
export const MoveHistory: Story = { args: { ...Tools.args, moveHistory } };
export const SharingReactions: Story = {
  args: {
    ...Tools.args,
    reactionControls: (disabled) => (
      <SharingReactionControls disabled={disabled} onSendReaction={fn()} />
    ),
  },
  render: (args) => (
    <div className="flex min-h-60 items-end p-6">
      <div className="w-fit max-w-full">
        <CanvasZoomControls {...args} />
      </div>
    </div>
  ),
};
export const SharingReactionsWithHistory: Story = {
  ...SharingReactions,
  args: { ...SharingReactions.args, moveHistory },
};
export const MoveHistoryPending: Story = {
  args: { ...Tools.args, moveHistory: { ...moveHistory, pending: true } },
};
export const MoveHistoryConflict: Story = {
  args: {
    ...Tools.args,
    moveHistory: {
      ...moveHistory,
      undo: {
        label: "2枚の付箋の移動",
        reason: "ほかの人の変更があるため、この移動は戻せません。",
        disabled: true,
      },
    },
  },
};

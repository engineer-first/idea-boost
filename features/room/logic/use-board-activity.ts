"use client";

import { useEffect, useState } from "react";
import { canCommentAt } from "@/contracts/note-comment";
import { isVotingStep, type RoomPhase } from "@/contracts/phase";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { type CanvasTool, isDrawingTool } from "./use-canvas-selection";

// 盤面で自分が今していること（自分の画面だけが持つ）。持っている道具、付箋のコメント、
// フリーボードの投票・決定するモードを、同時に持たないように切り替える。
export function useBoardActivity({
  phase,
  investing,
  drawingAvailable,
  isPhoneBoard,
  isBusy,
  onToolChange,
  onEnterComment,
  onDeselectNotes,
}: {
  phase: RoomPhase;
  // フリーボードで、発表ごとの投資（ADR 0049）をしている。
  investing: boolean;
  drawingAvailable: boolean;
  isPhoneBoard: boolean;
  // 付箋を動かす・書くなどの途中。道具を持ち替えない。
  isBusy: () => boolean;
  onToolChange: ((tool: CanvasTool) => void) | undefined;
  // コメントを書き始める。持っている投票のシールを手放す。
  onEnterComment: () => void;
  onDeselectNotes: () => void;
}) {
  const [chosenTool, setChosenTool] = useState<CanvasTool>("select");
  // フリーボードの投票モード。FigJam の投票のように、いつでも入って抜けられる（人ごとの切り替え）。
  const [freeVoteMode, setFreeVoteMode] = useState(false);
  // フリーボードの決定するモード。投票と同じく、右上の「タイマー・投票・決定」からいつでも入って抜ける。
  const [freeDecideMode, setFreeDecideMode] = useState(false);
  // 発表ごとの投資の間は投票モードに入らない。ほかの人が投資つきの発表を始めたら、投票モードを抜ける。
  const freeInvesting = phase.kind === "free" && investing;
  useEffect(() => {
    if (freeInvesting) setFreeVoteMode(false);
  }, [freeInvesting]);
  // 付箋のコメント（ADR 0070）。書く・共有のステップ以外で、道具の列から書くモードに入って付箋を押す。
  // 開いている付箋は 1 枚だけ。write は書くために開いた（欄にフォーカスを入れる）。
  const commentsEnabled = canCommentAt(phase);
  const [commentMode, setCommentMode] = useState(false);
  const [openComment, setOpenComment] = useState<{
    noteId: string;
    write: boolean;
  } | null>(null);
  // 書けないステップへ移ったら閉じる。
  if (!commentsEnabled && (commentMode || openComment !== null)) {
    setCommentMode(false);
    setOpenComment(null);
  }

  // スマホ縦には選択と手のひらの切り替えが無い（指は 1 本で盤面を動かせる）。広い幅で手のひらを
  // 選んだまま幅が狭まっても戻せなくならないよう、スマホ縦では選択として扱う。
  // ペン・文字・図形はフリーボードでいつも持てる。スマホ縦でも、道具の列から入ってやめられる。
  const tool: CanvasTool = isDrawingTool(chosenTool)
    ? drawingAvailable
      ? chosenTool
      : "select"
    : isPhoneBoard
      ? "select"
      : chosenTool;
  // フリーボードを出たら、ペンを使っていた人は選択に戻る。
  useEffect(() => {
    if (!drawingAvailable && isDrawingTool(chosenTool)) setChosenTool("select");
  }, [drawingAvailable, chosenTool]);

  const leaveComment = () => {
    setCommentMode(false);
    setOpenComment(null);
  };
  // 持ち替えられたかを返す。操作の途中などで持ち替えないときは false。
  const changeTool = (next: CanvasTool): boolean => {
    if (isBusy()) return false;
    setChosenTool(next);
    onToolChange?.(next);
    // 道具を持ち替えたら、コメントを書くモードから抜け、開いていたコメントも閉じる。
    leaveComment();
    // ペン・文字・図形に持ち替えたら投票・決定するモードから抜ける（シールや決定と同時に持たない）。
    if (isDrawingTool(next)) {
      setFreeVoteMode(false);
      setFreeDecideMode(false);
    }
    return true;
  };
  // ペンを置けないときは、投票・決定するモードに入らない（同時に持たない）。
  const canPutDownPen = () =>
    !isDrawingTool(chosenTool) || changeTool("select");

  return {
    tool,
    changeTool,
    commentsEnabled,
    /** コメントを書く付箋を選んでいる。 */
    isCommenting: commentsEnabled && commentMode,
    openComment,
    openNoteComment: (noteId: string, write: boolean) => {
      // スマホ縦は下のシートに出す。選んだ付箋・決定のシートと重ねない。
      if (isPhoneBoard) onDeselectNotes();
      // 開いた数を、読むためか書くためかだけで数える（本文・付箋は送らない）。同じ付箋の欄を開き直しても数えない。
      if (openComment?.noteId !== noteId)
        void captureAnalyticsEvent("note_comment_opened", {
          mode: write ? "write" : "read",
        });
      setOpenComment({ noteId, write });
    },
    closeComment: () => setOpenComment(null),
    /** コメントを書くモードだけを抜ける。開いているコメントは閉じない。 */
    stopCommenting: () => setCommentMode(false),
    leaveComment,
    // コメントを書くモード。選択ツールに持ち替え、シール・投票・決定するモードと同時に持たない。
    toggleComment: () => {
      const entering = !commentMode;
      if (entering && chosenTool !== "select" && !changeTool("select")) return;
      setCommentMode(entering);
      if (entering) {
        setFreeVoteMode(false);
        setFreeDecideMode(false);
        onEnterComment();
        onDeselectNotes();
      } else setOpenComment(null);
    },
    isFreeVoting: phase.kind === "free" && freeVoteMode,
    isVoting: isVotingStep(phase) || (phase.kind === "free" && freeVoteMode),
    toggleFreeVote: () => {
      const entering = !freeVoteMode;
      if (entering && !canPutDownPen()) return;
      setFreeVoteMode(entering);
      if (entering) {
        setFreeDecideMode(false);
        setCommentMode(false);
      }
      void captureAnalyticsEvent("free_board_vote_mode", {
        action: entering ? "enter" : "leave",
      });
    },
    isFreeDeciding: phase.kind === "free" && freeDecideMode,
    startFreeDecide: () => setFreeDecideMode(true),
    leaveFreeDecide: () => setFreeDecideMode(false),
    toggleFreeDecide: () => {
      const entering = !freeDecideMode;
      if (entering && !canPutDownPen()) return;
      setFreeDecideMode(entering);
      if (entering) {
        setFreeVoteMode(false);
        setCommentMode(false);
        onDeselectNotes();
      }
      void captureAnalyticsEvent("free_board_decide_mode", {
        action: entering ? "enter" : "leave",
      });
    },
  };
}

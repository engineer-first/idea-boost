"use client";

import { useState } from "react";
import { isResultStep, type RoomPhase } from "@/contracts/phase";
import type { Note } from "@/features/notes";
import type { BoardPermissions } from "./board-permissions";

// 決定のステップで自分が選んでいるモード。自分の画面だけが持ち、RoomDO にも載せない。
// ほかの人が切り替え・決定・取り消しをしても、自分が選んだモードは変えない。
// deciding は、自分が付箋を押してから決定が届く・断られる・切れるまでの間（モードの外に見せ、もう 1 枚を押させない）。
// exclude は「除外」のはんこを手に取っている間（押した付箋を除外し、除外した付箋は戻す）。
type DecisionChoice = "decide" | "normal" | "deciding" | "exclude";

// 付箋を決める・除外する・決選投票に使う付箋を選ぶ、のうち、いまどれをしているか。
//
// 決定のステップは、入った時点で決定するモードにしておく（2026-12-08 のオーナーの指摘：
// ステップに入ってから下でモードを選ぶのが手間）。途中から入った人・再読み込みした人も同じ。
// 候補にはんこのカーソル（room-board-canvas）を示し、マウスは 1 回のクリック、タブレットは
// 2 回目のタップで決める。スマホ縦は 1 回のタップで決める。
// モードは人ごと（2026-12-15 のオーナーの指摘）。人がキャンセル・Escape で普通のモードへ抜けたら、
// 同じステップのうちは、ほかの人が決定しても取り消しても戻さない（本人は下の入口から戻せる）。
export function useDecisionMode({
  phase,
  phaseKey,
  decidedNoteId,
  notes,
  permissions,
  commenting,
  freeDeciding,
  blocked,
  connected,
  candidatePending,
  controlsDisabled,
  refusalCount = 0,
  outcomePublished,
  hasActiveGesture,
  onLeaveFreeDecide,
  onStopCommenting,
  onDeselectNotes,
  onNoteDecide,
  onRunoff,
  onDecisionClear,
}: {
  phase: RoomPhase;
  phaseKey: string;
  decidedNoteId: string | null;
  notes: readonly Note[];
  permissions: Pick<BoardPermissions, "canDecide" | "canExcludeNote">;
  commenting: boolean;
  // フリーボードの決定するモード。
  freeDeciding: boolean;
  blocked: boolean;
  connected: boolean;
  // 除外・戻すの応答を待っている。
  candidatePending: boolean;
  // 進む予告が出ている間など、決選投票の入口と付箋選びを押せなくする（付箋を決めるのは止めない）。
  controlsDisabled: boolean;
  // どの操作にも結び付かない断りが届いた回数。決定への断りかは分からないので、増えたことだけを見る。
  refusalCount?: number;
  outcomePublished: boolean;
  hasActiveGesture: () => boolean;
  onLeaveFreeDecide: () => void;
  onStopCommenting: () => void;
  onDeselectNotes: () => void;
  // 送れなかったら false を返す。
  onNoteDecide: (noteId: string) => unknown;
  onRunoff: (noteIds: string[]) => void;
  onDecisionClear: (() => void) | undefined;
}) {
  const [choice, setChoice] = useState<DecisionChoice>("decide");
  // 決選投票に使う付箋を選んでいる間だけ、選んだ付箋の id を持つ（自分の画面だけ）。
  // 始めて予告が出ている間も持ち、「まって！」で止まったら選んでいた画面へ戻る。
  const [runoffPicks, setRunoffPicks] = useState<ReadonlySet<string> | null>(
    null,
  );
  // ステップが変わったら決定するモードに入り直す。決定がある間は決められないので、誰の画面もモードの外になる。
  const [seen, setSeen] = useState({ phaseKey, decidedNoteId });
  if (seen.phaseKey !== phaseKey || seen.decidedNoteId !== decidedNoteId) {
    setSeen({ phaseKey, decidedNoteId });
    // 自分が押した決定が届いたら、選んでいたモード（決定する）に戻しておく。取り消されたら、そのまま選び直せる。
    if (seen.phaseKey !== phaseKey || choice === "deciding")
      setChoice("decide");
    // ステップが変わった・決まった・取り消されたら、決選投票の付箋選びはやめる。
    setRunoffPicks(null);
    // フリーボードは、決まったら決定するモードを抜け、普通の板に戻す。
    if (decidedNoteId !== null) onLeaveFreeDecide();
  }
  // 返事を待つ間に断られた・切れたら、決定が届かないことがあるので、押せる状態に戻す。
  // 実は決まっていて 2 回目を送っても、決定のステップではサーバーが断る。
  // スマホ縦は下の台が無く、待ったままだと自分では抜けられない。
  const [seenRefusalCount, setSeenRefusalCount] = useState(refusalCount);
  const refused = seenRefusalCount !== refusalCount;
  if (refused) setSeenRefusalCount(refusalCount);
  if (choice === "deciding" && (refused || !connected)) setChoice("decide");

  const isResult = phase.kind === "step" && isResultStep(phase);
  // 決選投票に回せる付箋（今のフェーズの共有の付箋。除外したものも選び直せる）。
  const sharedNotes = notes.filter((note) => note.visibility === "shared");
  const candidates = sharedNotes.filter((note) => !note.excluded);
  // コメントの道具を持っている間は決定するモードの外に置く（道具を置けば、選んでいたモードに戻る）。
  const canPress = !commenting && !blocked && connected;
  const isAdopting =
    canPress &&
    (phase.kind === "free"
      ? freeDeciding
      : choice === "decide" && runoffPicks === null) &&
    permissions.canDecide &&
    candidates.length > 0;
  // 「除外」のはんこを手に取っている間。続けて押せる。
  const isExcluding =
    canPress &&
    isResult &&
    choice === "exclude" &&
    runoffPicks === null &&
    decidedNoteId === null &&
    permissions.canExcludeNote;
  const picked = sharedNotes.filter((note) => runoffPicks?.has(note.id));

  return {
    /** 付箋を押すと決める。 */
    isAdopting,
    /** 付箋を押すと除外する・戻す。 */
    isExcluding,
    /** 決定のステップで、普通のモードへ抜ける。フリーボードの決定するモードは useBoardActivity が持つ。 */
    leave: () => setChoice("normal"),
    adoptNote: (noteId: string) => {
      if (
        !isAdopting ||
        hasActiveGesture() ||
        candidatePending ||
        !notes.some((note) => note.id === noteId && !note.excluded)
      )
        return;
      if (onNoteDecide(noteId) !== false) setChoice("deciding");
    },
    // 自分で確定を取り消した人は、普通のモードを選んでいても決定するモードに入り、そのまま選び直せる。
    // ほかの参加者の画面のモードは変えない。
    // 決定の後に続くステップでは、決めた物を見せるだけで取り消せない（サーバーと同じ）。
    clear:
      onDecisionClear &&
      !outcomePublished &&
      (phase.kind === "free" || isResult)
        ? () => {
            setChoice("decide");
            onDecisionClear();
          }
        : undefined,
    /** 下の台（選択・決定・除外）に渡す。 */
    tray: {
      mode:
        choice === "exclude"
          ? ("exclude" as const)
          : choice === "normal" || candidates.length === 0
            ? ("normal" as const)
            : ("decide" as const),
      onModeChange: (mode: "decide" | "normal" | "exclude") => {
        if (mode !== "normal") {
          onDeselectNotes();
          onStopCommenting();
        }
        setChoice(mode);
      },
    },
    /** 決選投票の入口。決まる前の決定のステップで、選べる付箋が 2 枚以上あるときだけ出す。 */
    runoffEntry:
      isResult &&
      decidedNoteId === null &&
      runoffPicks === null &&
      permissions.canDecide &&
      sharedNotes.length >= 2
        ? {
            disabled: controlsDisabled || blocked,
            onStart: () => {
              onDeselectNotes();
              // 除外していない付箋を選んだ状態から始める。
              setRunoffPicks(new Set(candidates.map((note) => note.id)));
            },
          }
        : undefined,
    /** 決選投票の付箋を選んでいる間の、下の台。 */
    runoffPicking:
      runoffPicks === null
        ? null
        : {
            count: picked.length,
            onCancel: () => setRunoffPicks(null),
            onStart: () => {
              if (picked.length >= 2) onRunoff(picked.map((note) => note.id));
            },
          },
    /** 決選投票の付箋を選んでいる間の、盤面の付箋。 */
    runoffPicks:
      runoffPicks === null
        ? null
        : {
            picked: runoffPicks,
            disabled: controlsDisabled,
            onToggle: (noteId: string) =>
              setRunoffPicks((current) => {
                if (current === null) return current;
                const next = new Set(current);
                if (!next.delete(noteId)) next.add(noteId);
                return next;
              }),
          },
  };
}

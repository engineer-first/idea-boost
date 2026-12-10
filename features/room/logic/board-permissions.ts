import { defaultStepPositionOf } from "@/contracts/flow-steps";
import {
  isPersonalWritingStep,
  isResultStep,
  type RoomPhase,
} from "@/contracts/phase";

export type BoardPermissions = {
  // 付箋作成入口
  showPrivateToolbar: boolean;

  // 付箋操作
  canCreateNote: boolean;
  canEditNote: boolean;
  canDeleteNote: boolean;
  canMoveNote: boolean;
  canExcludeNote: boolean;
  canRestoreNote: boolean;

  // グループ
  canGroupNote: boolean;

  //投票
  canShowVote: boolean;
  canVote: boolean;

  // 結果確定
  canDecide: boolean;
};

type BaseBoardPermissions = Omit<
  BoardPermissions,
  "canExcludeNote" | "canRestoreNote"
>;

const ALL_DISABLED: BaseBoardPermissions = {
  showPrivateToolbar: false,

  canCreateNote: false,
  canEditNote: false,
  canDeleteNote: false,
  canMoveNote: false,

  canGroupNote: false,

  canShowVote: false,
  canVote: false,

  canDecide: false,
};

function getBaseBoardPermissions(current: RoomPhase): BaseBoardPermissions {
  if (current.kind === "lobby") {
    return ALL_DISABLED;
  }

  // フリーボードは白板として、付箋を書く・直す・動かす・消すだけができる。
  // 書いたらすぐ全員の板に出るので、マイ付箋の欄は使わない。
  if (current.kind === "free") {
    return {
      ...ALL_DISABLED,
      canCreateNote: true,
      canEditNote: true,
      canDeleteNote: true,
      canMoveNote: true,
      // 選んでまとめたグループの名前を直せる。
      canGroupNote: true,
    };
  }

  // 並べ替えたルームは位置でなく種類で操作を決める（ADR 0045）。足したステップや動かしたステップは、
  // 既定の並びで同じ種類のステップの位置に置き換えて引く。並べ替えていないルームは今の位置のまま。
  const phase = defaultStepPositionOf(current);

  // フェーズ1
  if (phase.phase === 1) {
    switch (phase.step) {
      case 1:
        return {
          showPrivateToolbar: true,

          canCreateNote: true,
          canEditNote: true,
          canDeleteNote: true,
          canMoveNote: false,

          canGroupNote: false,

          canShowVote: false,
          canVote: false,

          canDecide: false,
        };

      case 2:
        return {
          showPrivateToolbar: true,

          canCreateNote: false,
          canEditNote: true,
          canDeleteNote: false,
          canMoveNote: true,

          canGroupNote: false,

          canShowVote: false,
          canVote: false,

          canDecide: false,
        };

      case 3:
        return {
          showPrivateToolbar: false,

          canCreateNote: false,
          canEditNote: false,
          canDeleteNote: false,
          canMoveNote: true,

          canGroupNote: true,

          canShowVote: false,
          canVote: false,

          canDecide: false,
        };

      case 4:
        return {
          showPrivateToolbar: false,

          canCreateNote: false,
          canEditNote: false,
          canDeleteNote: false,
          canMoveNote: false,

          canGroupNote: false,

          canShowVote: true,
          canVote: true,

          canDecide: false,
        };

      case 5:
        return {
          showPrivateToolbar: false,

          canCreateNote: false,
          canEditNote: false,
          canDeleteNote: false,
          canMoveNote: false,

          canGroupNote: false,

          canShowVote: true,
          canVote: false,

          canDecide: true,
        };
    }
  }

  // フェーズ2 Step2-1の問いの個人執筆
  if (phase.phase === 2 && phase.step === 1) {
    return {
      showPrivateToolbar: true,

      canCreateNote: true,
      canEditNote: true,
      canDeleteNote: true,
      canMoveNote: false,

      canGroupNote: false,

      canShowVote: false,
      canVote: false,

      canDecide: false,
    };
  }

  // フェーズ2 Step2-2 問い共有
  if (phase.phase === 2 && phase.step === 2) {
    return {
      showPrivateToolbar: true,

      canCreateNote: false,
      canEditNote: true,
      canDeleteNote: false,
      canMoveNote: true,

      canGroupNote: false,

      canShowVote: false,
      canVote: false,

      canDecide: false,
    };
  }

  // フェーズ2 Step2-3 問いのステルス投票
  if (phase.phase === 2 && phase.step === 3) {
    return {
      showPrivateToolbar: false,

      canCreateNote: false,
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: true,

      canGroupNote: false,

      canShowVote: true,
      canVote: true,

      canDecide: false,
    };
  }

  if (phase.phase === 2 && phase.step === 4) {
    return {
      showPrivateToolbar: false,
      canCreateNote: false,
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,
      canGroupNote: false,
      canShowVote: true,
      canVote: false,
      canDecide: true,
    };
  }

  // フェーズ3 Step3-1 アイデア個人執筆
  if (phase.phase === 3 && phase.step === 1) {
    return {
      showPrivateToolbar: true,

      canCreateNote: true,
      canEditNote: true,
      canDeleteNote: true,
      canMoveNote: false,

      canGroupNote: false,

      canShowVote: false,
      canVote: false,

      canDecide: false,
    };
  }

  // フェーズ3は、2軸マップでのグループ化を除き、フェーズ1の後半と同じ
  // 操作の流れを暫定的に使う。
  if (phase.phase === 3 && phase.step === 2) {
    return {
      showPrivateToolbar: true,

      canCreateNote: false,
      canEditNote: true,
      canDeleteNote: false,
      canMoveNote: true,

      canGroupNote: false,

      canShowVote: false,
      canVote: false,

      canDecide: false,
    };
  }

  if (phase.phase === 3 && phase.step === 3) {
    return {
      showPrivateToolbar: false,

      canCreateNote: false,
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: true,

      canGroupNote: false,

      canShowVote: false,
      canVote: false,

      canDecide: false,
    };
  }

  if (phase.phase === 3 && phase.step === 4) {
    return {
      showPrivateToolbar: false,

      canCreateNote: false,
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,

      canGroupNote: false,

      canShowVote: true,
      canVote: true,

      canDecide: false,
    };
  }

  if (phase.phase === 3 && phase.step === 5) {
    return {
      showPrivateToolbar: false,

      canCreateNote: false,
      canEditNote: false,
      canDeleteNote: false,
      canMoveNote: false,

      canGroupNote: false,

      canShowVote: true,
      canVote: false,

      canDecide: true,
    };
  }

  return ALL_DISABLED;
}

export function getBoardPermissions(
  phase: RoomPhase,
  isDecided = false,
): BoardPermissions {
  const canManageExclusion = isResultStep(phase) && !isDecided;
  return {
    ...getBaseBoardPermissions(phase),
    ...(isResultStep(phase)
      ? { canMoveNote: true, canDecide: !isDecided }
      : {}),
    // フリーボードは工程を進めずに、決定するモードに入ればいつでも決められる。
    ...(phase.kind === "free" ? { canDecide: !isDecided } : {}),
    canExcludeNote: canManageExclusion,
    canRestoreNote: canManageExclusion,
  };
}

// 板の付箋の削除ボタンを出すか。権限（canDeleteNote）と合わせて使う。
// フリーボードは誰でも書き直せるが、消せるのは書いた本人だけにする（サーバーと同じ）。
export function canDeleteBoardNote(
  phase: RoomPhase,
  note: { authorId: string; excluded: boolean },
  currentUserId: string | undefined,
): boolean {
  if (phase.kind === "free") return note.authorId === currentUserId;
  return (
    phase.kind === "step" && !isPersonalWritingStep(phase) && !note.excluded
  );
}

/**
 * 板に出した付箋の中身を、この人が今直せるか（サーバーの note:update-content と同じ決まり）。
 * フリーボードは共同で編む板なので、板にいる人なら誰の付箋でも直せる。本流は書いた本人だけ
 * （AI が書いた付箋は人が直せる）。
 * 票と決定が指す本文を変えないため、フリーボードは投票モードの間・決めた付箋・票が入った付箋、
 * 本流はそのフェーズの評価が始まった付箋（contentLocked）を直さない。
 */
export function canRewriteBoardNote(
  phase: RoomPhase,
  note: {
    id: string;
    authorId: string;
    excluded: boolean;
    visibility: "private" | "shared";
    contentLocked?: true;
    aiAuthored?: true;
  },
  currentUserId: string | undefined,
  options: { voting?: boolean; decidedNoteId?: string | null } = {},
): boolean {
  if (note.excluded || note.contentLocked === true) return false;
  if (phase.kind === "free")
    return (
      note.visibility === "shared" &&
      options.voting !== true &&
      options.decidedNoteId !== note.id
    );
  return (
    getBaseBoardPermissions(phase).canEditNote &&
    !isPersonalWritingStep(phase) &&
    !isResultStep(phase) &&
    // AI が書いた付箋は人が直せる（ADR 0055）。
    (note.authorId === currentUserId || note.aiAuthored === true)
  );
}

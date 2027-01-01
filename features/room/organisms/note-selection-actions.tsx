"use client";

import type { BoardBranch } from "@/contracts/board-branch";
import type { Note } from "@/features/notes";
import { arrangeNotes, placementsToMove } from "../logic/free-board-arrange";
import {
  arrangeBranch,
  type BranchToolAction,
  branchActionsFor,
} from "../logic/free-board-branches";
import {
  SelectedActionsRow,
  type SelectedActionsRowProps,
} from "../molecules/selected-actions-row";
import {
  SelectionActions,
  type SelectionActionsProps,
} from "../molecules/selection-actions";

export type NoteSelectionActionsProps = Pick<
  SelectedActionsRowProps,
  "live" | "camera" | "boxes" | "avoid"
> &
  Pick<
    SelectionActionsProps,
    "disabled" | "addMode" | "onToggleAddMode" | "group" | "onDelete"
  > & {
    selected: readonly Note[];
    onDuplicate: (noteIds: string[]) => void;
    onPlace: (placements: { id: string; x: number; y: number }[]) => void;
    // フリーボードの枝。枝を切ったボードでは渡さない。
    branch?: {
      notes: readonly Note[];
      branches: readonly BoardBranch[];
      // 自動で並べる部屋では、並べ直す必要がない。
      autoLayout: boolean;
      onConnect: (parentId: string, childId: string) => void;
      onDisconnect: (childId: string) => void;
      onUsed: (action: BranchToolAction) => void;
    };
  };

// フリーボードで選んだ付箋の操作。付箋のすぐそばに出し、並べる・枝の操作を、送る位置へ直して渡す。
export function NoteSelectionActions({
  live,
  camera,
  boxes,
  avoid,
  selected,
  onDuplicate,
  onPlace,
  branch,
  ...actions
}: NoteSelectionActionsProps) {
  const branchActions = branch && branchActionsFor(selected, branch.branches);
  return (
    <SelectedActionsRow live={live} camera={camera} boxes={boxes} avoid={avoid}>
      {(placement) => (
        <SelectionActions
          {...actions}
          count={selected.length}
          placement={placement}
          onDuplicate={() => onDuplicate(selected.map((note) => note.id))}
          onArrange={(arrangement) =>
            onPlace(
              placementsToMove(arrangeNotes(selected, arrangement), selected),
            )
          }
          branch={
            branch && branchActions
              ? {
                  actions: {
                    ...branchActions,
                    ...(branch.autoLayout ? { arrange: null } : {}),
                  },
                  onConnect: () => {
                    const { connect } = branchActions;
                    if (!connect) return;
                    branch.onConnect(connect.parentId, connect.childId);
                    branch.onUsed("connect");
                  },
                  onDisconnect: () => {
                    const childId = selected[0]?.id;
                    if (!childId) return;
                    branch.onDisconnect(childId);
                    branch.onUsed("disconnect");
                  },
                  onArrange: () => {
                    const rootId = selected[0]?.id;
                    if (!rootId) return;
                    const shared = branch.notes.filter(
                      (note) => note.visibility === "shared",
                    );
                    onPlace(
                      placementsToMove(
                        arrangeBranch(rootId, shared, branch.branches),
                        shared,
                      ),
                    );
                    branch.onUsed("arrange");
                  },
                }
              : undefined
          }
        />
      )}
    </SelectedActionsRow>
  );
}

import { useRef } from "react";
import {
  isPersonalWritingStep,
  isResultStep,
  isVotingStep,
} from "@/contracts/phase";
import type { ClientMessage } from "@/contracts/room-protocol";
import type { Note } from "@/features/notes";
import { type DemoAction, nextDemoAction } from "./demo-step";
import { useDemoAnalyticsMark } from "./use-demo-analytics-mark";
import { useDemoSamplesWriting } from "./use-demo-samples-writing";
import type { useRoomState } from "./use-room-state";
import { useSoloDemo } from "./use-solo-demo";
import { useSoloDemoTurn } from "./use-solo-demo-turn";

type DemoState = Pick<
  ReturnType<typeof useRoomState>,
  | "demo"
  | "phase"
  | "phaseRevision"
  | "continuation"
  | "completedVoterIds"
  | "decision"
  | "outcomePublished"
  | "advanceNotice"
>;

/**
 * 展示のデモ。進行役は同じ位置のボタンを押していくだけで、最後まで進められる。
 * 1 人で見るデモでは見本が自動で入り、押すのは「次へ」だけにする。
 */
export function useBoardDemo({
  state: {
    demo,
    phase,
    phaseRevision,
    continuation,
    completedVoterIds,
    decision,
    outcomePublished,
    advanceNotice,
  },
  roomId,
  notes,
  currentUserId,
  blocked,
  send,
  onNext,
}: {
  state: DemoState;
  roomId: string;
  notes: readonly Note[];
  currentUserId: string;
  /** 切れている・返事を待っている・退出の途中で、進められないか。 */
  blocked: boolean;
  send: (message: ClientMessage) => void;
  onNext: () => void;
}) {
  // 成果から続くキャンバスは別のルームだが、デモの続きなので印を変えない。
  useDemoAnalyticsMark(continuation ? undefined : demo);
  const action = demo?.isFacilitator
    ? nextDemoAction(demo, {
        phase,
        ownContents: notes
          .filter((note) => note.authorId === currentUserId)
          .map((note) => note.content),
        hasVoted: completedVoterIds.includes(currentUserId),
        hasDecision: decision !== null,
      })
    : null;
  const showsBar = !!demo && !outcomePublished;
  const disabled = blocked || advanceNotice.notice !== null;
  const handleAction = (next: DemoAction) => {
    if (next === "fill")
      send({ type: "demo:fill", expectedPhaseRevision: phaseRevision });
    else if (next === "next") onNext();
    else send({ type: "outcome:publish" });
  };
  const solo = useSoloDemo(continuation?.originRoomId ?? roomId);
  const turn = useSoloDemoTurn({
    solo: solo && showsBar,
    // 課題と問いは今までどおり見本で進め、アイデアだけ自分で投票して決める。
    ownTurn:
      phase.kind === "step" &&
      phase.phase === 3 &&
      (isVotingStep(phase) || isResultStep(phase)),
    votes: notes.reduce(
      (sum, { dotVotes }) =>
        sum + dotVotes.subjective.ownCount + dotVotes.objective.ownCount,
      0,
    ),
    action,
    disabled,
    phaseRevision,
    onFill: () => handleAction("fill"),
  });
  const fills = turn.filling && !turn.ownTurn;
  const boardRef = useRef<HTMLDivElement>(null);
  const writingSamples = useDemoSamplesWriting({
    writing: solo && showsBar && isPersonalWritingStep(phase),
    filling: turn.filling,
    boardRef,
  });
  return {
    /** 1 人で見るデモか。 */
    solo,
    /** 盤面の上の帯。デモでないとき・成果を公開した後は null。 */
    bar: showsBar
      ? {
          action: fills ? ("next" as const) : action,
          disabled: disabled || fills,
          onAction: handleAction,
          quiet: turn.ownTurn,
        }
      : null,
    /** 盤面の中の部品へデモの決まりを配る枠。 */
    frame: {
      boardRef,
      leadsNext: showsBar && action !== null,
      autoHoldVote: solo && showsBar,
      writingSamples,
      onTouch: turn.touch,
    },
  };
}

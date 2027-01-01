import { useEffect, useRef, useState } from "react";
import { consumeCheckInReturn } from "@/lib/room-client/check-in-return-storage";
import type { RoomOutcome } from "./outcome-text";
import type { OutcomeBreakControls } from "./use-outcome-break";
import { useTrailGather } from "./use-trail-gather";

/**
 * 成果の盤面に重ねる欄（持って帰る・次の一歩と検証の道具・検討の経緯・「一区切り！」）の、どれを開いているか。
 */
export function useOutcomeBoardDialogs({
  originRoomId,
  outcome,
  outcomeSettled,
  outcomeBreak: { seen: breakSeen, markSeen: markBreakSeen },
  isFreeBoard,
  connected,
}: {
  /** 元の成果のルーム。成果から続けた盤面でなければ null。 */
  originRoomId: string | null;
  outcome: RoomOutcome | null;
  outcomeSettled: boolean;
  outcomeBreak: OutcomeBreakControls;
  isFreeBoard: boolean;
  connected: boolean;
}) {
  const [exportOpen, setExportOpen] = useState(false);
  // 元の成果の検討の経緯を全面に重ねて開く。
  const [historyOpen, setHistoryOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  // カレンダーの予定から成果へ戻ってきたら（成果の URL の印をこのタブが預かる）、次の一歩の欄を開いて迎える。
  const [checkInReturned, setCheckInReturned] = useState(false);
  const toolsAvailable = Boolean(originRoomId && outcome);
  useEffect(() => {
    if (!originRoomId || !toolsAvailable) return;
    if (!consumeCheckInReturn(originRoomId)) return;
    setCheckInReturned(true);
    setToolsOpen(true);
  }, [originRoomId, toolsAvailable]);

  const [breakOpen, setBreakOpen] = useState(false);
  const breakShownRef = useRef(false);
  // 成果の盤面に寄った後に出す（決定の直後には出さない）。出したら本人の分として覚えてもらう。
  // 切れていて送れなかったら、閉じた後でもつながり直したときに送り直す（出し直しはしない）。
  useEffect(() => {
    if (
      breakSeen !== false ||
      !connected ||
      !outcomeSettled ||
      !outcome ||
      !isFreeBoard
    )
      return;
    if (!breakShownRef.current) {
      breakShownRef.current = true;
      setBreakOpen(true);
    }
    markBreakSeen();
  }, [
    breakSeen,
    connected,
    outcomeSettled,
    outcome,
    isFreeBoard,
    markBreakSeen,
  ]);
  // 「一区切り！」が見えているか。次の一歩と検証の道具（チェックインの戻りなど）を開いている間は重ねず、閉じてから出す。
  const breakVisible = breakOpen && !toolsOpen && outcome !== null;
  // 課題と問いの札を、「一区切り！」が閉じるまでアイデアの後ろに集めておくか。
  const trailGathered = useTrailGather({
    expected:
      breakSeen === false &&
      connected &&
      !toolsOpen &&
      originRoomId !== null &&
      (!outcomeSettled || outcome !== null) &&
      isFreeBoard,
    open: breakVisible,
  });
  return {
    exportOpen,
    setExportOpen,
    historyOpen,
    setHistoryOpen,
    toolsOpen,
    setToolsOpen,
    checkInReturned,
    breakVisible,
    closeBreak: () => setBreakOpen(false),
    trailGathered,
  };
}

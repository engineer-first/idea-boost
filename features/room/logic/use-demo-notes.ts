"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DEMO_NOTES_QUERY_PARAM,
  type DemoNoteSetId,
} from "@/contracts/demo-notes";
import { isPhaseStep, type RoomPhase } from "@/contracts/phase";
import type { ClientMessage } from "@/contracts/room-protocol";

// 発表・レビュー用の「デモの付箋を入れる」入口。ルームの URL に ?demo を付けたときだけ、
// 整理のステップ（1-3）に出す。ふつうの利用者には出さない。入れるのは RoomDO が持つ作り物の付箋。
export function useDemoNotes({
  send,
  requested,
  phase,
}: {
  send: (message: ClientMessage) => boolean | undefined | unknown;
  // URL で入口を頼まれているか。
  requested: boolean;
  phase: RoomPhase;
}) {
  const [added, setAdded] = useState<DemoNoteSetId[]>([]);
  const visible = requested && isPhaseStep(phase, 1, 3);
  const add = useCallback(
    (set: DemoNoteSetId) => {
      if (added.includes(set)) return;
      if (send({ type: "demo:notes:add", set }) === false) return;
      // 同じセットを二度入れて付箋が重ならないよう、送ったセットは選べなくする。
      setAdded((current) => [...current, set]);
    },
    [added, send],
  );
  return { visible, added, add };
}

// URL に ?demo が付いているか。サーバーの描画と食い違わないよう、画面が開いてから読む。
export function useDemoNotesRequested(): boolean {
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    setRequested(
      new URLSearchParams(window.location.search).has(DEMO_NOTES_QUERY_PARAM),
    );
  }, []);
  return requested;
}

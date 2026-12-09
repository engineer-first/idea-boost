"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEMO_NOTE_SET_IDS,
  DEMO_NOTE_SETS,
  DEMO_NOTES_QUERY_PARAM,
  type DemoNoteSetId,
} from "@/contracts/demo-notes";
import { isPhaseStep, type RoomPhase } from "@/contracts/phase";
import type { ClientMessage, ProtocolNote } from "@/contracts/room-protocol";

// 発表・レビュー用の「デモの付箋を入れる」入口。ルームの URL に ?demo を付けたときだけ、
// 整理のステップ（1-3）に出す。ふつうの利用者には出さない。入れるのは RoomDO が持つ作り物の付箋。
export function useDemoNotes({
  send,
  requested,
  phase,
  notes,
}: {
  send: (message: ClientMessage) => boolean | undefined;
  // URL で入口を頼まれているか。
  requested: boolean;
  phase: RoomPhase;
  notes: readonly ProtocolNote[];
}) {
  const visible = requested && isPhaseStep(phase, 1, 3);
  // 入れ終わりは、サーバーと同じく盤面の共有付箋にセットの本文があるかで決める。
  // 断られたとき（ほかのメンバーがいる・上限など）は付箋が届かないので、選び直せるまま残る。
  const added = useMemo(() => {
    const present = new Set(
      notes
        .filter((note) => note.visibility === "shared")
        .map((note) => note.content),
    );
    return DEMO_NOTE_SET_IDS.filter((set) =>
      DEMO_NOTE_SETS[set].some((text) => present.has(text)),
    );
  }, [notes]);
  const add = useCallback(
    (set: DemoNoteSetId) => {
      if (added.includes(set)) return;
      send({ type: "demo:notes:add", set });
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

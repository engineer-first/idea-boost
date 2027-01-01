import { useCallback, useEffect, useRef, useState } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { Note, useNoteGroups } from "@/features/notes";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import type { RoomBoardInteractions } from "./use-room-board-interactions";

// フリーボードでグループが使われているかを数える（本文は送らない）。
const reportFreeBoardGroup = (action: "group" | "ungroup") => {
  void captureAnalyticsEvent("free_board_group", { action });
};

/** 選んだ付箋をグループにする・解く。フリーボードで寄せたまとまりが画面の外に出たら、押した人の視点を動かす。 */
export function useGroupEdits({
  isFreeBoard,
  groups: { createGroup, deleteGroup },
  notes,
  onRevealBounds,
  send,
}: {
  isFreeBoard: boolean;
  groups: Pick<ReturnType<typeof useNoteGroups>, "createGroup" | "deleteGroup">;
  notes: readonly Note[];
  onRevealBounds: RoomBoardInteractions["onRevealBounds"];
  send: (message: ClientMessage) => unknown;
}) {
  const create = useCallback(
    (name: string, noteIds: string[]) => {
      createGroup(name, noteIds, { exclusive: isFreeBoard });
      if (isFreeBoard) reportFreeBoardGroup("group");
    },
    [createGroup, isFreeBoard],
  );
  const remove = useCallback(
    (groupId: string) => {
      deleteGroup(groupId);
      reportFreeBoardGroup("ungroup");
    },
    [deleteGroup],
  );

  // フリーボードで寄せてグループにするよう頼んだ操作と、その付箋。通ったら見える所へ視点を動かす。
  const gatherRequestsRef = useRef(new Map<string, string[]>());
  const [gatheredIds, setGatheredIds] = useState<string[] | null>(null);
  // 本流の整理で、選んだ付箋をグループにする（寄せる）・解く（離す）。フリーボードでは名前を付けて
  // グループにし、重心のあたりへ寄せる。位置は RoomDO が決め、移動として記録するので
  // 「移動を元に戻す」で戻る（workers/room/group-arrange.ts）。
  const arrange = useCallback(
    (mode: "group" | "ungroup", noteIds: string[], name?: string) => {
      const operationId = crypto.randomUUID();
      if (isFreeBoard) gatherRequestsRef.current.set(operationId, noteIds);
      send({
        type: "group:arrange",
        operationId,
        mode,
        noteIds,
        ...(name === undefined ? {} : { name }),
      });
      if (isFreeBoard) reportFreeBoardGroup("group");
    },
    [send, isFreeBoard],
  );
  const applyMessage = (message: ServerMessage) => {
    if (message.type !== "note:move:result") return;
    const gathered = gatherRequestsRef.current.get(message.operationId);
    if (!gathered) return;
    gatherRequestsRef.current.delete(message.operationId);
    if (message.status === "accepted") setGatheredIds(gathered);
  };
  // 押した人の視点だけを、倍率を変えずに動かす。
  useEffect(() => {
    if (!gatheredIds) return;
    setGatheredIds(null);
    const gathered = notes.filter((note) => gatheredIds.includes(note.id));
    if (gathered.length === 0 || !onRevealBounds) return;
    const left = Math.min(...gathered.map((note) => note.x));
    const top = Math.min(...gathered.map((note) => note.y));
    const right = Math.max(...gathered.map((note) => note.x + NOTE_WIDTH));
    const bottom = Math.max(
      ...gathered.map(
        (note) => note.y + getNoteHeight(note.content, note.fontSize),
      ),
    );
    onRevealBounds({
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    });
  }, [gatheredIds, notes, onRevealBounds]);

  return { create, remove, arrange, applyMessage };
}

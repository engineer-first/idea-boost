"use client";

import { useTranslations } from "next-intl";
import type { NoteStyle } from "@/contracts/note-style";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useLobbySetting } from "./use-lobby-setting";

export type NoteStyleControls = {
  // サーバーの値に、まだ返事の来ていない自分の変更を重ねたもの。
  noteStyle: NoteStyle;
  disabled: boolean;
  change: (noteStyle: NoteStyle) => void;
};

type Options = {
  // RoomDO から届いた値（useRoomState が持つ）。
  noteStyle: NoteStyle;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

// 盤面の付箋の形（付箋型・ふきだし型）。開始待ちの間、中の参加者なら誰でも変えられ、結果は全員へ届く（ADR 0025）。
export function useNoteStyle({
  noteStyle,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): NoteStyleControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.freeBoard.noteStyle");
  const { value, ...controls } = useLobbySetting({
    value: noteStyle,
    connected,
    blocked,
    send,
    onFailure,
    onRecovered,
    toMessage: (next, operationId) => ({
      type: "room:note-style",
      noteStyle: next,
      operationId,
    }),
    isSupported: (snapshot) => snapshot.noteStyle !== undefined,
    changedOperationId: (message) =>
      message.type === "room:note-style-changed" ? message.operationId : null,
    failedMessage: t("failed"),
  });
  return { noteStyle: value, ...controls };
}

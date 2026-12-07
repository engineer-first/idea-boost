import type { PrdSectionKey } from "./outcome-prd";

/**
 * 成果の PRD を文字単位で同時に書くための WebSocket の取り決め（Yjs・y-websocket と同じ形）。
 * 接続先は `/api/completed-rooms/:id/prd/ws`。1 つの文書に節ごとの Y.Text を置く。
 * 文書の真実は RoomDO が持ち、節の版（REST・MCP が読む）へ写す。
 */

/** 節の本文を置く Y.Text の名前。これ以外の場所への書き込みは受けない。 */
export function prdDocTextKey(section: PrdSectionKey | string): string {
  return `prd:${section}`;
}

/** y-websocket のメッセージの種類。先頭の varUint で区別する。 */
export const PRD_DOC_MESSAGE_SYNC = 0;
export const PRD_DOC_MESSAGE_AWARENESS = 1;
export const PRD_DOC_MESSAGE_QUERY_AWARENESS = 3;

/**
 * カーソル（awareness）の状態の `user` に、サーバーが上書きして入れるもの。本人の申告は使わない。
 * - name: ルームの参加者名
 * - colorId: ボードの付箋の色 ID（`NoteColor`）。割り当てが無ければ null
 */
export type PrdCursorUser = { name: string; colorId: string | null };

/** 1 つの接続が出せるカーソル（awareness の clientID）の数。y-websocket は通常 1 つ。 */
export const PRD_DOC_CURSORS_PER_SOCKET = 4;
/** 1 つのカーソルの状態（JSON）の上限（文字）。 */
export const PRD_DOC_CURSOR_STATE_MAX = 2048;

/** 1 つのメッセージの上限（バイト）。節の上限を貼り付けても収まる大きさ。 */
export const PRD_DOC_MESSAGE_MAX = 256 * 1024;

/**
 * サーバーが閉じるときの理由。4400〜4499 は y-websocket が再接続しない（直すまで同じ結果）範囲。
 * - SESSION: ログインの期限が切れた。ログインし直してからつなぐ。
 * - FORBIDDEN: 閲覧者でなくなった、または成果の期限が過ぎた。
 * - INVALID: 節でない場所への書き込みなど、受け取れない形のメッセージ。
 */
export const PRD_DOC_CLOSE_SESSION = 4401;
export const PRD_DOC_CLOSE_FORBIDDEN = 4404;
export const PRD_DOC_CLOSE_INVALID = 4400;

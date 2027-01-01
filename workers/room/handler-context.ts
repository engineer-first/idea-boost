// WS メッセージ 1 件を処理する間だけ生きる使い捨てコンテキスト。
// RoomDO はハイバネーションでメモリから消える（次のイベントで constructor から
// 再構築される）ため、ここに状態を持たせず、必要な値は毎イベント SQL から導出する。
import type {
  ClientMessage,
  ServerMessage,
} from "../../contracts/room-protocol";
import type { AiRequestService } from "./ai-requests";
import type { AutoGroupingService } from "./auto-grouping";
import type { RoomBroadcaster } from "./broadcast";
import type { NearNoteSearchService } from "./near-note-search";
import type { RecipeConsultService } from "./recipe-consult";
import type { StitchPromptService } from "./stitch-prompt";
import type { WordSwapService } from "./word-swaps";

export type HandlerCtx = {
  sql: SqlStorage;
  // transactionSync（groups の一括保存）用。sql は storage.sql と同一。
  storage: DurableObjectStorage;
  userId: string;
  // 送信元ソケット。note:drag の送信者エコー除外（except）に使う。
  ws: WebSocket;
  // 送信元ソケットへの返信。
  reply: (message: ServerMessage) => void;
  // 楽観操作が持つ操作ID。RoomDO の reply が error に自動付与するため、
  // 深いハンドラでも失敗応答とクライアント表示を確実に対応付けられる。
  operationId?: string;
  broadcaster: RoomBroadcaster;
  // クライアント要求の非同期待機後・確定前に期限と在籍を再検査する。
  // 既に確定済みの予約を実行するalarm等の内部contextには設定しない。
  authorizeMutation?: () => boolean;
  // 受理した共有付箋のドラッグ終了を、成果の保全へ接続する。
  onSharedDragEnd?: () => void;
  // 結果ステップ遷移時に、接続を維持した各参加者へ受信者別の完全な状態を
  // 再送する。snapshot は room-snapshot.ts が組み立てる。
  refreshSnapshots: () => void;
  // 整理のステップの「AI でグループ分け」。計算の重複を防ぐため RoomDO に1つだけ持つ。
  autoGrouping?: AutoGroupingService;
  // 言葉で当たらない検索の、意味の近い付箋。結果の控えを使い回すため RoomDO に1つだけ持つ。
  nearNoteSearch?: NearNoteSearchService;
  // 2-1 の「言葉をつまむ」。同じ課題で AI を重ねて呼ばないよう RoomDO に1つだけ持つ。
  wordSwaps?: WordSwapService;
  // 開始待ちの「AI に流れを相談」。返事待ちの重複を防ぐため RoomDO に1つだけ持つ。
  recipeConsult?: RecipeConsultService;
  // 続きのルームの「依頼文の雛形」の下書きと例。例の返事待ちの重複を防ぐため RoomDO に1つだけ持つ。
  stitchPrompt?: StitchPromptService;
  // 続きのルームから自分の AI に頼む依頼（ADR 0057）。待ち受けを起こすため RoomDO に1つだけ持つ。
  aiRequests?: AiRequestService;
  // メンバー除外と通常退出が同じ同期処理を共有する。
  // 外した人（removedByUserId）は残った参加者と外された本人への案内に使う。
  leaveMember?: (userId: string, removedByUserId: string) => void;
};

// 各ドメインモジュールが担当メッセージのハンドラ表を export し、
// message-handling.ts が全ドメイン分を合成する。網羅性は合成先の型注釈
// MessageHandlers<ClientMessage["type"]> で強制される
// （メッセージ型を追加するとハンドラ漏れがコンパイルエラーになる）。
export type MessageHandlers<T extends ClientMessage["type"]> = {
  [K in T]: (
    ctx: HandlerCtx,
    message: Extract<ClientMessage, { type: K }>,
  ) => void | Promise<void>;
};

export function replyNotFound(ctx: HandlerCtx): void {
  ctx.reply({
    type: "error",
    code: "not-found",
    message: "付箋が見つかりませんでした。",
  });
}

export function replyForbidden(ctx: HandlerCtx): void {
  ctx.reply({
    type: "error",
    code: "forbidden",
    message: "この操作を行う権限がありません。",
  });
}

class UnauthorizedMutationTransaction extends Error {}

// SQLとalarmの原子性を保ち、非同期待機中の失効は未確定の変更をrollbackする。
// closeの一時所有権cleanupはrollback対象へ混ぜず、transactionの外で行う。
export async function runAuthorizedMutationTransaction(
  ctx: HandlerCtx,
  mutate: () => Promise<boolean>,
): Promise<boolean> {
  let unauthorized = false;
  try {
    return await ctx.storage.transaction(async () => {
      if (ctx.authorizeMutation?.() === false) {
        unauthorized = true;
        return false;
      }
      const committed = await mutate();
      if (committed && ctx.authorizeMutation?.() === false) {
        unauthorized = true;
        throw new UnauthorizedMutationTransaction();
      }
      return committed;
    });
  } catch (error) {
    if (!(error instanceof UnauthorizedMutationTransaction)) throw error;
    return false;
  } finally {
    if (unauthorized) ctx.broadcaster.authorize(ctx.ws);
  }
}

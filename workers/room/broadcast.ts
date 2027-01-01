// ルーム内の全 WS 接続への配信を一手に引き受ける。
// - ノートに紐づく情報は必ず visibleTo（workers/visibility.ts）を通す（選択的送信）
// - メンバー参加・進行状態・タイマーのように参加者全員が受け取る情報は
//   broadcastToAll / broadcastToAllExcept という別経路で送る
// RoomDO はハイバネーションでメモリから消えるため、接続一覧を自前で保持せず、
// 送信のたびに getWebSockets() から取得する。
import type {
  PresenterView,
  ProtocolNote,
  ServerMessage,
} from "../../contracts/room-protocol";
import {
  WS_CLOSE_AUTH_REQUIRED,
  WS_CLOSE_AUTH_REQUIRED_REASON,
} from "../../contracts/room-protocol";
import { SessionExpiresAtSchema } from "../../contracts/session";
import {
  SHARING_REACTION_BURST,
  SHARING_REACTION_DURATION_MS,
  SHARING_REACTION_MIN_GAP_MS,
} from "../../contracts/sharing-reactions";
import {
  TOUCH_WRITINGS_MAX,
  type TouchWriting,
} from "../../contracts/touch-screen-ops";
import { visibleTo } from "../visibility";

// WS 接続ごとに serializeAttachment で永続化する状態。
// ハイバネーション復帰後も deserializeAttachment で取り出せる。
export type SocketAttachment = {
  userId: string;
  sessionExpiresAt?: number;
  moveConnectionId?: string;
  activeMoveOperationId?: string;
  /** カーソルを見せないステップで始めた移動。終えるまで、だれが動かしているかを配らない。 */
  moverHidden?: true;
  movePreviewSequence?: number;
  hasCursor?: boolean;
  // ハイバネーション後も排他ドラッグ権を復元できるよう接続へ保存する。
  activeDrag?: { noteId: string; dragId: string; leaseUntil?: number };
  followingPresenterUserId?: string;
  // この接続の画面で、進め方の案内を読んでいる共有の番（revision）。接続と一緒に消える。
  sharingGuideRevision?: string;
  // 触れる画面案（ADR 0074）で今書いている文。接続と一緒に消え、更新が途切れたら until で切れる。
  touchWriting?: TouchWriting & { until: number };
};

export type ActiveDragOwner = {
  socket: WebSocket;
  attachment: SocketAttachment;
  noteId: string;
  dragId: string;
};

export class RoomBroadcaster {
  // 再接続や別のタブで制限が消えないよう、接続ではなく本人に紐づける。
  // freeAt は、受け付けた分を MIN_GAP ずつ並べたときに空く時刻。
  private readonly reactionUsageByUser = new Map<
    string,
    { freeAt: number; presses: { at: number; count: number }[] }
  >();

  // 最後に中継した発表者の視点。入り直した接続へ、発表者が動かすのを待たずに渡す。
  // ハイバネーションで消えてもよい（その時は発表者が次に動かしたときに届く）。
  private lastPresenterView: { userId: string; view: PresenterView } | null =
    null;

  rememberPresenterView(userId: string, view: PresenterView): void {
    this.lastPresenterView = { userId, view };
  }

  presenterViewOf(userId: string): PresenterView | null {
    return this.lastPresenterView?.userId === userId
      ? this.lastPresenterView.view
      : null;
  }

  constructor(
    private readonly connections: Pick<DurableObjectState, "getWebSockets">,
    private readonly onExpired?: (socket: WebSocket) => void,
    private readonly cursorsHidden: () => boolean = () => false,
  ) {}

  // カーソルを見せないステップ（投票など）では、カーソルが消えた・ドラッグを終えた知らせも配らない。
  // 画面はそのステップに入るときカーソルを空にしているので、表示は変わらない。
  private hidesCursor(message: ServerMessage): boolean {
    return (
      (message.type === "cursor:left" ||
        message.type === "cursor:drag-ended") &&
      this.cursorsHidden()
    );
  }

  // transactionの確定前検査は副作用を起こさず、rollback後にauthorizeで閉じる。
  isAuthorized(socket: WebSocket): boolean {
    if (socket.readyState !== WebSocket.OPEN) return false;
    const attachment =
      socket.deserializeAttachment() as SocketAttachment | null;
    const expiry = SessionExpiresAtSchema.safeParse(
      attachment?.sessionExpiresAt,
    );
    return expiry.success && expiry.data > Math.floor(Date.now() / 1000);
  }

  // HTTPのJWT判定と同じ秒単位で、等値も拒否する。旧attachmentも拒否する。
  authorize(socket: WebSocket): boolean {
    if (socket.readyState !== WebSocket.OPEN) return false;
    if (this.isAuthorized(socket)) return true;
    socket.close(WS_CLOSE_AUTH_REQUIRED, WS_CLOSE_AUTH_REQUIRED_REASON);
    this.onExpired?.(socket);
    return false;
  }

  retireMovePresence(
    isActive: (attachment: SocketAttachment) => boolean,
    isMember: (viewerId: string) => boolean,
  ): number {
    let retired = 0;
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment?.activeMoveOperationId || isActive(attachment)) continue;
      const {
        activeMoveOperationId: _operationId,
        moverHidden,
        ...next
      } = attachment;
      socket.serializeAttachment(next);
      this.broadcastMoveEnded(_operationId, isMember);
      if (!moverHidden && !this.hasOtherDragForUser(attachment.userId, socket))
        this.broadcastToAll({
          type: "cursor:drag-ended",
          userId: attachment.userId,
        });
      retired++;
    }
    return retired;
  }

  isConnected(userId: string): boolean {
    return this.connections
      .getWebSockets()
      .some(
        (socket) =>
          this.authorize(socket) &&
          (socket.deserializeAttachment() as SocketAttachment | null)
            ?.userId === userId,
      );
  }

  // 進め方の案内を読んでいる参加者がいるか。closing は閉じている途中の接続で、数えない。
  isReadingSharingGuide(
    revision: string,
    isMember: (userId: string) => boolean,
    closing?: WebSocket,
  ): boolean {
    return this.connections.getWebSockets().some((socket) => {
      if (socket === closing || !this.isAuthorized(socket)) return false;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      return (
        attachment?.sharingGuideRevision === revision &&
        isMember(attachment.userId)
      );
    });
  }

  connectedUserIds(isMember: (userId: string) => boolean): string[] {
    const userIds = new Set<string>();
    for (const socket of this.connections.getWebSockets()) {
      if (!this.isAuthorized(socket)) continue;
      const userId = (socket.deserializeAttachment() as SocketAttachment | null)
        ?.userId;
      if (userId && isMember(userId)) userIds.add(userId);
    }
    return [...userIds].sort();
  }

  sendTo(ws: WebSocket, message: ServerMessage): void {
    this.trySend(ws, JSON.stringify(message));
  }

  // 受信者ごとに内容が変わるノートメッセージを、可視な相手にだけ送る。
  broadcastNote(
    buildMessage: (
      viewerId: string,
    ) => Extract<ServerMessage, { type: "note:inserted" | "note:updated" }>,
  ): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment) continue;
      const message = buildMessage(attachment.userId);
      if (!visibleTo({ viewerId: attachment.userId }, message.note)) continue;
      this.trySend(socket, JSON.stringify(message));
    }
  }

  broadcastGroup(
    message: Extract<
      ServerMessage,
      {
        type:
          | "group:updated"
          | "group:deleted"
          | "group:revision"
          | "group:auto:state"
          | "room:recipe-consulted"
          | "stitch-prompt:examples-updated"
          | "writing-interview:ready"
          | "stroke:added"
          | "stroke:deleted"
          | "shape:added"
          | "shape:updated"
          | "shape:deleted"
          | "image:added"
          | "image:placed"
          | "image:deleted"
          | "prd-card:updated"
          | "prd-card:resized"
          | "graph-card:moved"
          | "outcome-item:moved"
          | "touch-screen:updated"
          | "outcome-graph:changed"
          | "branch:added"
          | "branch:reordered"
          | "branch:sided"
          | "branch:deleted";
      }
    >,
    canView: (viewerId: string) => boolean,
  ): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment && canView(attachment.userId))
        this.trySend(socket, JSON.stringify(message));
    }
  }

  /** ほかの人が今書いている、触れる画面案の文。だれが書いているかは返さない。 */
  touchWritingsOfOthers(userId: string): TouchWriting[] {
    return this.touchWritings(userId);
  }

  /** 今だれかが書いている文。except の人の分は除く。 */
  touchWritings(except?: string): TouchWriting[] {
    const now = Date.now();
    const found = new Map<string, TouchWriting>();
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      const writing = attachment?.touchWriting;
      if (!writing || writing.until <= now || attachment.userId === except)
        continue;
      const { cardId, key } = writing;
      found.set(`${cardId}:${key}`, { cardId, key });
    }
    return [...found.values()];
  }

  /** この接続が書いている文を覚えて、配り直す。 */
  setTouchWriting(
    socket: WebSocket,
    writing: SocketAttachment["touchWriting"] | null,
    isMember: (viewerId: string) => boolean,
  ): void {
    const attachment =
      socket.deserializeAttachment() as SocketAttachment | null;
    if (!attachment) return;
    const { touchWriting: _before, ...rest } = attachment;
    socket.serializeAttachment(
      writing ? { ...rest, touchWriting: writing } : rest,
    );
    this.broadcastTouchWritings(isMember);
  }

  /** 受け取る人ごとに、自分の分を除いた「書いている文」の一覧を配る。 */
  broadcastTouchWritings(isMember: (viewerId: string) => boolean): void {
    for (const viewer of this.connections.getWebSockets()) {
      const viewerId = (
        viewer.deserializeAttachment() as SocketAttachment | null
      )?.userId;
      if (viewerId && isMember(viewerId))
        this.sendTo(viewer, {
          type: "touch-screen:writings",
          // 上限を超えて配ると、受け取る画面が知らせごと読めなくなる。
          writings: this.touchWritingsOfOthers(viewerId).slice(
            0,
            TOUCH_WRITINGS_MAX,
          ),
        });
    }
  }

  // 終了には対象IDを含めない。非memberの旧接続へ新しい操作情報を送らない。
  broadcastMoveEnded(
    operationId: string,
    isMember: (viewerId: string) => boolean,
  ): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment && isMember(attachment.userId))
        this.trySend(
          socket,
          JSON.stringify({
            type: "notes:move-ended",
            operationId,
          } satisfies ServerMessage),
        );
    }
  }

  broadcastMovePreview(
    message: Extract<ServerMessage, { type: "notes:move-preview" }>,
    subjects: ProtocolNote[],
    isMember: (viewerId: string) => boolean,
    except: WebSocket,
  ): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (socket === except || !attachment || !isMember(attachment.userId))
        continue;
      if (
        !subjects.every((note) =>
          visibleTo({ viewerId: attachment.userId }, note),
        )
      )
        continue;
      this.trySend(socket, JSON.stringify(message));
    }
  }

  broadcastMoveBatch(
    buildMessage: (
      viewerId: string,
    ) => Extract<ServerMessage, { type: "notes:moved" }>,
  ): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment) continue;
      const message = buildMessage(attachment.userId);
      if (
        !message.notes.every((note) =>
          visibleTo({ viewerId: attachment.userId }, note),
        )
      )
        continue;
      this.trySend(socket, JSON.stringify(message));
    }
  }

  // 投票のように、特定ユーザーの状態だけを同期したい場合の配信。
  // 同一ユーザーの複数タブには反映しつつ、他者にはイベント自体を送らない。
  broadcastNoteToUser(
    userId: string,
    buildMessage: (
      viewerId: string,
    ) => Extract<ServerMessage, { type: "note:inserted" | "note:updated" }>,
  ): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment || attachment.userId !== userId) continue;
      const message = buildMessage(attachment.userId);
      if (!visibleTo({ viewerId: attachment.userId }, message.note)) continue;
      this.trySend(socket, JSON.stringify(message));
    }
  }

  // subject（ノート）が可視な相手にだけ同一メッセージを送る。
  broadcast(
    message: ServerMessage,
    subject: ProtocolNote,
    except?: WebSocket,
  ): void {
    const payload = JSON.stringify(message);
    for (const socket of this.connections.getWebSockets()) {
      if (socket === except) continue;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment) continue;
      if (!visibleTo({ viewerId: attachment.userId }, subject)) continue;
      this.trySend(socket, payload);
    }
  }

  // ノート以外の共有情報（member / phase / timer / decision）を全員に送る。
  broadcastToAll(message: ServerMessage): void {
    if (this.hidesCursor(message)) return;
    const payload = JSON.stringify(message);
    for (const socket of this.connections.getWebSockets()) {
      this.trySend(socket, payload);
    }
  }

  // 接続に紐づくフォロー先を設定する。
  // 戻り値は変更前のフォロー先。
  setPresenterFollow(
    socket: WebSocket,
    presenterUserId: string | null,
  ): string | null {
    const attachment =
      socket.deserializeAttachment() as SocketAttachment | null;

    if (!attachment) return null;

    const previousPresenterUserId = attachment.followingPresenterUserId ?? null;

    const nextAttachment = { ...attachment };

    if (presenterUserId === null) {
      delete nextAttachment.followingPresenterUserId;
    } else {
      nextAttachment.followingPresenterUserId = presenterUserId;
    }

    socket.serializeAttachment(nextAttachment satisfies SocketAttachment);

    return previousPresenterUserId;
  }

  // 指定した発表者をフォローしている有効な接続があるか。
  // 人数は数えず、最初の1件で true を返す。
  isPresenterFollowed(presenterUserId: string): boolean {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;

      if (attachment?.followingPresenterUserId !== presenterUserId) {
        continue;
      }

      if (this.isAuthorized(socket)) return true;
    }

    return false;
  }

  // 発表者本人へフォロー状態を配信する。
  // 配信先は全員だが、クライアント側では本人宛ての状態だけを使う。
  broadcastPresenterFollowStatus(presenterUserId: string): void {
    this.broadcastToAll({
      type: "presenter-follow:status",
      presenterUserId,
      isFollowed: this.isPresenterFollowed(presenterUserId),
    });
  }

  /**
   * 1人の送りすぎを止める。受け付けたら、その人が直近3秒に押していた回数を返す。
   * ならすと MIN_GAP ごとに1通。通信が詰まってまとめて届いた分は BURST まで受け付ける。
   */
  reserveReaction(socket: WebSocket, count: number): { recent: number } | null {
    const now = Date.now();
    const { userId } = socket.deserializeAttachment() as SocketAttachment;
    for (const [id, usage] of this.reactionUsageByUser) {
      usage.presses = usage.presses.filter(
        ({ at }) => now - at < SHARING_REACTION_DURATION_MS,
      );
      if (usage.presses.length === 0 && usage.freeAt <= now)
        this.reactionUsageByUser.delete(id);
    }
    const usage = this.reactionUsageByUser.get(userId) ?? {
      freeAt: now,
      presses: [],
    };
    const freeAt = Math.max(usage.freeAt, now) + SHARING_REACTION_MIN_GAP_MS;
    if (freeAt - now > SHARING_REACTION_BURST * SHARING_REACTION_MIN_GAP_MS)
      return null;
    const recent = usage.presses.reduce((sum, press) => sum + press.count, 0);
    this.reactionUsageByUser.set(userId, {
      freeAt,
      presses: [...usage.presses, { at: now, count }],
    });
    return { recent };
  }

  // リアクションは共有工程の全員共有情報。失効した在籍者には配信しない。
  broadcastReaction(
    message: Extract<ServerMessage, { type: "reaction:received" }>,
    isMember: (userId: string) => boolean,
  ): void {
    const payload = JSON.stringify(message);
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment && isMember(attachment.userId))
        this.trySend(socket, payload);
    }
  }

  broadcastToAllExceptSocket(message: ServerMessage, except: WebSocket): void {
    const payload = JSON.stringify(message);
    for (const socket of this.connections.getWebSockets()) {
      if (socket === except) continue;
      this.trySend(socket, payload);
    }
  }

  // 本人の接続（ほかのタブを含む）にだけ送る。本人にしか見せない値（投資の額など）に使う。
  sendToUser(userId: string, message: ServerMessage): void {
    const payload = JSON.stringify(message);
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment?.userId !== userId || !this.isAuthorized(socket)) continue;
      this.trySend(socket, payload);
    }
  }

  broadcastToAllExcept(message: ServerMessage, exceptUserId: string): void {
    if (this.hidesCursor(message)) return;
    const payload = JSON.stringify(message);
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (!attachment || attachment.userId === exceptUserId) continue;
      this.trySend(socket, payload);
    }
  }

  /** 選んだ人のカーソルを、ほかの人の画面から消す。付箋を動かしている間は消さない。 */
  hideCursor(userId: string): void {
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (
        !attachment?.hasCursor ||
        attachment.activeDrag ||
        attachment.activeMoveOperationId ||
        attachment.userId !== userId
      )
        continue;
      socket.serializeAttachment({
        ...attachment,
        hasCursor: false,
      } satisfies SocketAttachment);
      if (!this.hasOtherPresenceForUser(attachment.userId, socket))
        this.broadcastToAllExcept(
          { type: "cursor:left", userId: attachment.userId },
          attachment.userId,
        );
    }
  }

  hasOtherPresenceForUser(userId: string, except: WebSocket): boolean {
    for (const socket of this.connections.getWebSockets()) {
      if (!this.authorize(socket)) continue;
      if (socket === except) continue;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (
        attachment?.userId === userId &&
        (attachment.hasCursor || attachment.activeDrag)
      ) {
        return true;
      }
    }
    return false;
  }

  // cursorは本人単位で表示するため、別の有効接続のdragを旧接続の終了で消さない。
  hasOtherDragForUser(userId: string, except: WebSocket): boolean {
    return this.connections.getWebSockets().some((socket) => {
      if (socket === except || !this.authorize(socket)) return false;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      return (
        attachment?.userId === userId &&
        Boolean(attachment.activeMoveOperationId || this.activeDragFor(socket))
      );
    });
  }

  findActiveDrag(noteId: string): ActiveDragOwner | null {
    for (const socket of this.connections.getWebSockets()) {
      if (!this.authorize(socket)) continue;
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      if (
        attachment?.activeDrag?.noteId !== noteId ||
        !this.activeDragFor(socket)
      )
        continue;
      return {
        socket,
        attachment,
        noteId,
        dragId: attachment.activeDrag.dragId,
      };
    }
    return null;
  }

  activeDragFor(socket: WebSocket): ActiveDragOwner | null {
    if (!this.authorize(socket)) return null;
    const attachment =
      socket.deserializeAttachment() as SocketAttachment | null;
    if (!attachment?.activeDrag) return null;
    if (attachment.activeDrag.leaseUntil === undefined) {
      attachment.activeDrag.leaseUntil = Date.now() + 15_000;
      socket.serializeAttachment(attachment);
    }
    if (attachment.activeDrag.leaseUntil <= Date.now()) {
      return null;
    }
    return {
      socket,
      attachment,
      ...attachment.activeDrag,
    };
  }

  expireActiveDrags(now = Date.now()): ActiveDragOwner[] {
    const expired: ActiveDragOwner[] = [];
    for (const socket of this.connections.getWebSockets()) {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      const active = attachment?.activeDrag;
      if (
        !attachment ||
        !active ||
        active.leaseUntil === undefined ||
        active.leaseUntil > now
      )
        continue;
      expired.push({
        socket,
        attachment,
        noteId: active.noteId,
        dragId: active.dragId,
      });
      socket.serializeAttachment({ ...attachment, activeDrag: undefined });
    }
    return expired;
  }

  hasActiveDrag(): boolean {
    return this.connections.getWebSockets().some((socket) => {
      const attachment =
        socket.deserializeAttachment() as SocketAttachment | null;
      return Boolean(attachment?.activeDrag && this.activeDragFor(socket));
    });
  }

  retireActiveDrag(socket: WebSocket): ActiveDragOwner | null {
    const active = this.activeDragFor(socket);
    if (!active) return null;
    socket.serializeAttachment({
      ...active.attachment,
      activeDrag: undefined,
    } satisfies SocketAttachment);
    return active;
  }

  retireAllActiveDrags(): ActiveDragOwner[] {
    const retired: ActiveDragOwner[] = [];
    for (const socket of this.connections.getWebSockets()) {
      const active = this.retireActiveDrag(socket);
      if (active) retired.push(active);
    }
    return retired;
  }

  // 閉じかけのソケットで send が throw しても、他接続への配信を止めない。
  private trySend(ws: WebSocket, payload: string): void {
    if (!this.authorize(ws)) return;
    try {
      ws.send(payload);
    } catch {
      // 切断済み等はスキップ
    }
  }
}

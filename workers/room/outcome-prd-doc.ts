import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import {
  PRD_SECTION_BODY_MAX,
  PRD_SECTION_KEYS,
  type PrdAuthor,
  type PrdResponse,
  type PrdUpdate,
} from "../../contracts/outcome-prd";
import {
  PRD_DOC_CLOSE_FORBIDDEN,
  PRD_DOC_CLOSE_INVALID,
  PRD_DOC_CLOSE_SESSION,
  PRD_DOC_CURSOR_STATE_MAX,
  PRD_DOC_CURSORS_PER_SOCKET,
  PRD_DOC_MESSAGE_AWARENESS,
  PRD_DOC_MESSAGE_MAX,
  PRD_DOC_MESSAGE_QUERY_AWARENESS,
  PRD_DOC_MESSAGE_SYNC,
  type PrdCursorUser,
  prdDocTextKey,
} from "../../contracts/outcome-prd-doc";
import type { CompletedRoomStorage } from "./completed-rooms";
import type { OutcomePrdStorage, PrdUpdateResult } from "./outcome-prd";

/** PRD の同時編集の接続に付ける印。部屋の WebSocket と分けて数える。 */
export const PRD_SOCKET_TAG = "prd";
/** 更新の行がこの数を超えたら、文書全体の 1 行にまとめる。 */
const COMPACT_AFTER_ROWS = 200;
/** 打っている間に節の版へ写す間隔。 */
const RECORD_INTERVAL_MS = 30_000;
const ALLOWED_KEYS = new Set<string>(PRD_SECTION_KEYS.map(prdDocTextKey));
/** サーバー自身（REST・MCP の書き込み、上限で切る）が文書を変えたときの印。 */
const SERVER = Symbol("server");

export type PrdSocketAttachment = {
  kind: "prd";
  userId: string;
  sessionExpiresAt: number;
  /** この接続が出したカーソル（awareness）の clientID。抜けたときに消す。 */
  clients: number[];
};

type AwarenessEntry = { clientId: number; clock: number; state: string };

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

/** この位置で切ると、絵文字のように 2 つの単位でできた 1 文字が割れるか。割れた字は Yjs が別の字に替える。 */
function splitsCharacter(text: string, index: number): boolean {
  return index > 0 && (text.codePointAt(index - 1) ?? 0) > 0xffff;
}

/** 節の Y.Text に文字を足し引きするだけの更新か。節でない場所・入れ子の型・地図の書き込みは受けない。 */
function isSectionTextUpdate(update: Uint8Array): boolean {
  try {
    for (const struct of Y.decodeUpdate(update).structs) {
      if (!(struct instanceof Y.Item)) continue;
      if (struct.parentSub !== null) return false;
      if (
        !(struct.content instanceof Y.ContentString) &&
        !(struct.content instanceof Y.ContentDeleted)
      )
        return false;
      if (
        struct.parent !== null &&
        (typeof struct.parent !== "string" || !ALLOWED_KEYS.has(struct.parent))
      )
        return false;
    }
    return true;
  } catch {
    return false;
  }
}

function readAwareness(update: Uint8Array): AwarenessEntry[] {
  const decoder = decoding.createDecoder(update);
  const count = decoding.readVarUint(decoder);
  const entries: AwarenessEntry[] = [];
  for (let i = 0; i < count; i++)
    entries.push({
      clientId: decoding.readVarUint(decoder),
      clock: decoding.readVarUint(decoder),
      state: decoding.readVarString(decoder),
    });
  return entries;
}

function awarenessMessage(entries: AwarenessEntry[]): Uint8Array {
  const update = encoding.createEncoder();
  encoding.writeVarUint(update, entries.length);
  for (const entry of entries) {
    encoding.writeVarUint(update, entry.clientId);
    encoding.writeVarUint(update, entry.clock);
    encoding.writeVarString(update, entry.state);
  }
  const message = encoding.createEncoder();
  encoding.writeVarUint(message, PRD_DOC_MESSAGE_AWARENESS);
  encoding.writeVarUint8Array(message, encoding.toUint8Array(update));
  return encoding.toUint8Array(message);
}

/** カーソルに出す名前と色は本人の申告でなく、ルームの記録で上書きする。 */
function stampIdentity(state: string, identity: PrdCursorUser): string | null {
  try {
    const parsed: unknown = JSON.parse(state);
    if (parsed === null) return "null";
    if (typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    // user は名前と色だけにし、本人の申告（color など）は配らない。
    return JSON.stringify({ ...record, user: { ...identity } });
  } catch {
    return null;
  }
}

/**
 * 成果の PRD を文字単位で同時に書く文書（Yjs）。閲覧者の WebSocket（印 prd）だけが読み書きする。
 * 文書は RoomDO の SQLite に更新を足して残し、ハイバネーションから戻ったら読み直す。
 * 打たれた本文は節の版（outcome_prd_versions）へ写し、REST・MCP はその版を読む。
 * REST・MCP が書いた節は文書へも入れ、打っている人へ届ける。
 */
export class OutcomePrdDoc {
  private doc: Y.Doc | null = null;
  private rows = 0;
  private recordedAt = 0;
  // カーソルは残さない。ハイバネーションで消えても、各クライアントが 15 秒ごとに送り直す。
  private readonly awareness = new Map<
    number,
    AwarenessEntry & { owner: WebSocket }
  >();

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly completed: Pick<
      CompletedRoomStorage,
      "viewer" | "liveViewers"
    >,
    private readonly prd: OutcomePrdStorage,
    private readonly identityOf: (userId: string) => PrdCursorUser,
  ) {}

  private get sql(): SqlStorage {
    return this.ctx.storage.sql;
  }

  /**
   * 送り先の接続。送るたびに受け手の閲覧者とセッションの期限を確かめ、だめな接続は閉じて外す。
   * 自分で何も送らない接続にも、権限を失った後の文字とカーソルを届けない。
   */
  private sockets(except?: WebSocket): WebSocket[] {
    return this.ctx
      .getWebSockets(PRD_SOCKET_TAG)
      .filter(
        (socket) =>
          socket !== except &&
          socket.readyState === WebSocket.OPEN &&
          this.permitted(socket),
      );
  }

  /** 接続の本人が今も閲覧者で、セッションも切れていないか。だめなら閉じる。 */
  private permitted(ws: WebSocket): boolean {
    const attachment = ws.deserializeAttachment() as PrdSocketAttachment | null;
    if (!attachment) return false;
    if (attachment.sessionExpiresAt <= Math.floor(Date.now() / 1000)) {
      this.drop(ws, PRD_DOC_CLOSE_SESSION, "session expired");
      return false;
    }
    if (!this.alive() || !this.completed.viewer(attachment.userId)) {
      this.drop(ws, PRD_DOC_CLOSE_FORBIDDEN, "not found");
      return false;
    }
    return true;
  }

  /** 成果が消えた・期限を過ぎたら、手元の文書も捨てる。 */
  private alive(): boolean {
    if (this.completed.liveViewers()) return true;
    this.doc?.destroy();
    this.doc = null;
    this.awareness.clear();
    return false;
  }

  private stored(): boolean {
    return (
      this.doc !== null ||
      this.sql.exec("SELECT 1 FROM outcome_prd_doc_updates LIMIT 1").toArray()
        .length > 0
    );
  }

  private load(): Y.Doc {
    if (this.doc) return this.doc;
    const doc = new Y.Doc();
    const rows = this.sql
      .exec<{ data: ArrayBuffer }>(
        "SELECT data FROM outcome_prd_doc_updates ORDER BY seq",
      )
      .toArray();
    for (const row of rows) Y.applyUpdate(doc, new Uint8Array(row.data));
    this.rows = rows.length;
    doc.on("update", (update: Uint8Array, origin: unknown) =>
      this.persist(doc, update, origin),
    );
    this.doc = doc;
    if (rows.length === 0) {
      // 同時編集より前に書いた節を、最初の文として入れる。
      const bodies = this.prd.bodies();
      doc.transact(() => {
        for (const key of PRD_SECTION_KEYS) {
          const body = bodies.get(key);
          if (body) doc.getText(prdDocTextKey(key)).insert(0, body);
        }
      }, SERVER);
    }
    return doc;
  }

  private persist(doc: Y.Doc, update: Uint8Array, origin: unknown): void {
    if (this.rows >= COMPACT_AFTER_ROWS) {
      this.ctx.storage.transactionSync(() => {
        this.sql.exec("DELETE FROM outcome_prd_doc_updates");
        this.sql.exec(
          "INSERT INTO outcome_prd_doc_updates(data,created_at) VALUES(?,?)",
          toBuffer(Y.encodeStateAsUpdate(doc)),
          Date.now(),
        );
      });
      this.rows = 1;
    } else {
      this.sql.exec(
        "INSERT INTO outcome_prd_doc_updates(data,created_at) VALUES(?,?)",
        toBuffer(update),
        Date.now(),
      );
      this.rows += 1;
    }
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);
    for (const socket of this.sockets(
      origin instanceof WebSocket ? origin : undefined,
    ))
      socket.send(message);
  }

  /** 打たれた本文を節の版へ写す。文書がまだなければ何もしない。 */
  private record(): void {
    if (!this.stored()) return;
    const doc = this.load();
    for (const key of PRD_SECTION_KEYS)
      this.prd.record(
        key,
        doc.getText(prdDocTextKey(key)).toString(),
        "person",
      );
    this.recordedAt = Date.now();
  }

  /** api-worker で閲覧者とセッションを確かめた後に呼ぶ。ここでも閲覧者を確かめ直す。 */
  accept(userId: string, sessionExpiresAt: number): Response {
    if (!this.alive() || !this.completed.viewer(userId))
      return new Response("not found", { status: 404 });
    const pair = new WebSocketPair();
    const server = pair[1];
    this.ctx.acceptWebSocket(server, [PRD_SOCKET_TAG]);
    server.serializeAttachment({
      kind: "prd",
      userId,
      sessionExpiresAt,
      clients: [],
    } satisfies PrdSocketAttachment);
    const doc = this.load();
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, doc);
    server.send(encoding.toUint8Array(encoder));
    if (this.awareness.size > 0)
      server.send(awarenessMessage([...this.awareness.values()]));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private drop(ws: WebSocket, code: number, reason: string): void {
    this.forget(ws);
    try {
      ws.close(code, reason);
    } catch {
      /* 切断済み */
    }
  }

  /** 抜けた接続のカーソルを消し、ほかの人へ消えたことを伝える。 */
  private forget(ws: WebSocket): void {
    const attachment = ws.deserializeAttachment() as PrdSocketAttachment | null;
    const removed: AwarenessEntry[] = [];
    for (const clientId of attachment?.clients ?? []) {
      const entry = this.awareness.get(clientId);
      if (entry && entry.owner !== ws) continue;
      this.awareness.delete(clientId);
      removed.push({
        clientId,
        clock: (entry?.clock ?? 0) + 1,
        state: "null",
      });
    }
    if (attachment) ws.serializeAttachment({ ...attachment, clients: [] });
    if (removed.length === 0) return;
    const message = awarenessMessage(removed);
    for (const socket of this.sockets(ws)) socket.send(message);
  }

  message(ws: WebSocket, raw: ArrayBuffer | string): void {
    if (!this.permitted(ws)) return;
    const attachment = ws.deserializeAttachment() as PrdSocketAttachment;
    if (typeof raw === "string" || raw.byteLength > PRD_DOC_MESSAGE_MAX) {
      this.drop(ws, PRD_DOC_CLOSE_INVALID, "invalid message");
      return;
    }
    try {
      const decoder = decoding.createDecoder(new Uint8Array(raw));
      const type = decoding.readVarUint(decoder);
      if (type === PRD_DOC_MESSAGE_SYNC) this.sync(ws, decoder);
      else if (type === PRD_DOC_MESSAGE_AWARENESS)
        this.cursor(ws, attachment, decoding.readVarUint8Array(decoder));
      else if (type === PRD_DOC_MESSAGE_QUERY_AWARENESS) {
        if (this.awareness.size > 0)
          ws.send(awarenessMessage([...this.awareness.values()]));
      }
    } catch {
      this.drop(ws, PRD_DOC_CLOSE_INVALID, "invalid message");
    }
  }

  private sync(ws: WebSocket, decoder: decoding.Decoder): void {
    const doc = this.load();
    const kind = decoding.readVarUint(decoder);
    if (kind === syncProtocol.messageYjsSyncStep1) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, PRD_DOC_MESSAGE_SYNC);
      syncProtocol.writeSyncStep2(
        encoder,
        doc,
        decoding.readVarUint8Array(decoder),
      );
      ws.send(encoding.toUint8Array(encoder));
      return;
    }
    if (
      kind !== syncProtocol.messageYjsSyncStep2 &&
      kind !== syncProtocol.messageYjsUpdate
    )
      throw new Error("unknown sync message");
    const update = decoding.readVarUint8Array(decoder);
    if (!isSectionTextUpdate(update)) {
      this.drop(ws, PRD_DOC_CLOSE_INVALID, "invalid update");
      return;
    }
    Y.applyUpdate(doc, update, ws);
    // 節の上限を超えた分は、届いた後に切る。切ったことは全員へ届く。
    doc.transact(() => {
      for (const key of PRD_SECTION_KEYS) {
        const text = doc.getText(prdDocTextKey(key));
        if (text.length <= PRD_SECTION_BODY_MAX) continue;
        const kept = splitsCharacter(text.toString(), PRD_SECTION_BODY_MAX)
          ? PRD_SECTION_BODY_MAX - 1
          : PRD_SECTION_BODY_MAX;
        text.delete(kept, text.length - kept);
      }
    }, SERVER);
    if (Date.now() - this.recordedAt >= RECORD_INTERVAL_MS) this.record();
  }

  private cursor(
    ws: WebSocket,
    attachment: PrdSocketAttachment,
    update: Uint8Array,
  ): void {
    const identity = this.identityOf(attachment.userId);
    const accepted: AwarenessEntry[] = [];
    const clients = new Set(attachment.clients);
    // 他の接続が出したカーソルは動かせない。ハイバネーションで手元の記憶が消えても、
    // 各接続の attachment に残した clientID で持ち主を確かめる。
    const others = new Set<number>();
    for (const socket of this.ctx.getWebSockets(PRD_SOCKET_TAG)) {
      if (socket === ws) continue;
      const other =
        socket.deserializeAttachment() as PrdSocketAttachment | null;
      for (const clientId of other?.clients ?? []) others.add(clientId);
    }
    for (const entry of readAwareness(update)) {
      const current = this.awareness.get(entry.clientId);
      if (others.has(entry.clientId) || (current && current.owner !== ws))
        continue;
      if (entry.state.length > PRD_DOC_CURSOR_STATE_MAX) continue;
      const state = stampIdentity(entry.state, identity);
      if (state === null) continue;
      if (
        state !== "null" &&
        !clients.has(entry.clientId) &&
        clients.size >= PRD_DOC_CURSORS_PER_SOCKET
      )
        continue;
      if (state === "null") {
        this.awareness.delete(entry.clientId);
        clients.delete(entry.clientId);
      } else {
        this.awareness.set(entry.clientId, { ...entry, state, owner: ws });
        clients.add(entry.clientId);
      }
      accepted.push({ ...entry, state });
    }
    ws.serializeAttachment({ ...attachment, clients: [...clients] });
    if (accepted.length === 0) return;
    const message = awarenessMessage(accepted);
    for (const socket of this.sockets(ws)) socket.send(message);
  }

  close(ws: WebSocket): void {
    this.forget(ws);
    // 最後の人が抜けたら、打った分を節の版へ写す。
    if (this.sockets(ws).length === 0 && this.alive()) this.record();
  }

  /** 節の版を読む前に、打たれた分を写す。 */
  get(userId: string): PrdResponse | null {
    if (!this.completed.viewer(userId)) return null;
    if (this.alive()) this.record();
    return this.prd.get(userId);
  }

  /**
   * 節を REST・MCP から書く。打たれた分を先に写すので、読んだ後に人が打っていれば版が違い conflict になる。
   * 書けたら文書の同じ節も同じ本文にし、打っている人へ届ける。
   */
  update(
    userId: string,
    input: PrdUpdate,
    author: PrdAuthor,
  ): PrdUpdateResult | null {
    if (!this.completed.viewer(userId)) return null;
    // 半分だけの文字は、Yjs と SQLite が別々の字に替えて食い違うので、書く前に 1 つの字にそろえる。
    const update = { ...input, body: input.body.toWellFormed() };
    if (this.alive()) this.record();
    const result = this.prd.update(userId, update, author);
    if (result?.kind !== "saved") return result;
    // 文書の行がまだなくても、開いている人がいれば作って届ける。
    if (!this.stored() && this.sockets().length === 0) return result;
    const doc = this.load();
    const text = doc.getText(prdDocTextKey(update.section));
    const current = text.toString();
    if (current === update.body) return result;
    // 変わった所だけ入れ替え、打っている人のカーソルが飛ばないようにする。
    let start = 0;
    while (
      start < current.length &&
      start < update.body.length &&
      current[start] === update.body[start]
    )
      start += 1;
    if (splitsCharacter(current, start) || splitsCharacter(update.body, start))
      start -= 1;
    let end = 0;
    while (
      end < current.length - start &&
      end < update.body.length - start &&
      current[current.length - 1 - end] ===
        update.body[update.body.length - 1 - end]
    )
      end += 1;
    if (
      splitsCharacter(current, current.length - end) ||
      splitsCharacter(update.body, update.body.length - end)
    )
      end -= 1;
    doc.transact(() => {
      text.delete(start, current.length - start - end);
      text.insert(start, update.body.slice(start, update.body.length - end));
    }, SERVER);
    return result;
  }
}

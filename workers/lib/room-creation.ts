import { generateInviteCode } from "../../contracts/invite-code";
import {
  type CreationIdentity,
  type CreationStatus,
  creationIssuedAt,
  ROOM_CREATION_FUTURE_MS,
  ROOM_CREATION_WINDOW_MS,
} from "../../contracts/room-creation";
import { SHARED_OUTCOME_RETENTION_MS } from "../../contracts/shared-outcomes";

export type CreationRequest = {
  user_id: string;
  request_id: string;
  name: string;
  room_id: string;
  invite_code: string;
  status: "pending" | "ready" | "closed";
  expires_at: number;
};
export type CreationControl = Omit<CreationRequest, "name" | "invite_code"> & {
  retry_at: number;
  attempts: number;
  legacy: number;
};
export class CreationConflict extends Error {}
export class CreationGone extends Error {}
export class CreationExpired extends Error {}
export class CreationUpdateRequired extends Error {}
// D1の秒精度は切上げて期限後予約を防ぐ（最大1秒早く閉じる）。
const DB_NOW = "((unixepoch()+1)*1000)";
const READ_POLICY = `SELECT retired_before,${DB_NOW} AS now FROM room_creation_policy WHERE id=1`;
// 大小の旧二重行は勝者を勝手に選ばない。
function onlyRow<T>(rows: T[]): T | null {
  if (rows.length > 1) throw new CreationConflict();
  return rows[0] ?? null;
}
export async function readCreationControl(
  db: D1Database,
  userId: string,
  requestId: string,
): Promise<CreationControl | null> {
  const rows = await db
    .prepare(
      "SELECT * FROM room_creation_control WHERE user_id=? AND lower(request_id)=?",
    )
    .bind(userId, requestId.toLowerCase())
    .all<CreationControl>();
  return onlyRow(rows.results);
}
/** 詳細（ルーム名・招待コード）は期限後に先に消えるので、無ければ null。 */
type CreationControlWithDetail = CreationControl & {
  name: string | null;
  invite_code: string | null;
};
function selectCreation(db: D1Database, userId: string, requestId: string) {
  return db
    .prepare(
      "SELECT c.*,d.name,d.invite_code FROM room_creation_control c LEFT JOIN room_creation_requests d ON d.user_id=c.user_id AND d.request_id=c.request_id WHERE c.user_id=? AND lower(c.request_id)=?",
    )
    .bind(userId, requestId.toLowerCase());
}
function withDetail(
  control: CreationControlWithDetail | null,
): CreationRequest | null {
  if (!control) return null;
  const { name, invite_code } = control;
  return name === null || invite_code === null
    ? null
    : { ...control, name, invite_code };
}
export async function readCreationRequest(
  db: D1Database,
  userId: string,
  requestId: string,
): Promise<CreationRequest | null> {
  const rows = await selectCreation(
    db,
    userId,
    requestId,
  ).all<CreationControlWithDetail>();
  return withDetail(onlyRow(rows.results));
}
export function creationIdentity(
  c: CreationControl | CreationRequest,
): CreationIdentity {
  return {
    creator: c.user_id,
    requestId: c.request_id.toLowerCase(),
    roomId: c.room_id,
    expiresAt: c.expires_at,
    legacy: "legacy" in c && c.legacy === 1,
  };
}
// 新しく作るルームの ID を、作る人と作成要求から決める。
// 名前から作る Durable Object は、最初の呼び出しで世界中に同じ名前が無いかを確かめる
// （数百 ms）。ID が先に分かれば、作成の受付の時点で RoomDO を起こし始め、その確認と
// テーブル作りを D1 の予約・前のルームからの退出と並べて済ませられる（api-worker の作成）。
// 作成要求の ID は作る本人のブラウザと本人の照会にしか出ず、他人には分からない。
export async function creationRoomId(
  userId: string,
  requestId: string,
): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        `idea-boost:room:${userId}:${requestId.toLowerCase()}`,
      ),
    ),
  );
  const bytes = digest.slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
// 作成の前に起こすルーム ID。予約が受け付けない作成要求（旧い形・受付の期限切れ・
// 未来すぎる）では null を返し、使われない RoomDO を起こさない。
export async function creationRoomIdToPrepare(
  userId: string,
  requestId: string,
  now = Date.now(),
): Promise<string | null> {
  const issuedAt = creationIssuedAt(requestId.toLowerCase());
  if (
    issuedAt === null ||
    issuedAt > now + ROOM_CREATION_FUTURE_MS ||
    now >= issuedAt + ROOM_CREATION_WINDOW_MS
  )
    return null;
  return creationRoomId(userId, requestId);
}
export async function reserveRoomCreation(
  db: D1Database,
  userId: string,
  requestId: string,
  name?: string,
  generateCode = generateInviteCode,
): Promise<CreationRequest> {
  requestId = requestId.toLowerCase();
  const normalizedName = name?.trim() || "";
  const issuedAt = creationIssuedAt(requestId);
  const deadline =
    issuedAt === null ? null : issuedAt + ROOM_CREATION_WINDOW_MS;

  for (let attempt = 0; attempt < 10; attempt++) {
    // 作成 1 回の中で何度も確かめ直すので、受付の決まり・予約・D1 の時計を 1 往復で読む。
    const [policies, creations] = await db.batch([
      db.prepare(READ_POLICY),
      selectCreation(db, userId, requestId),
    ]);
    const policy = policies.results[0] as
      | { retired_before: number; now: number }
      | undefined;
    if (!policy) throw new Error("作成受付policyを読み取れません。");
    const control = onlyRow(creations.results as CreationControlWithDetail[]);
    if (control) {
      if (
        Date.now() >= control.expires_at ||
        control.expires_at <= policy.retired_before + ROOM_CREATION_WINDOW_MS
      )
        throw new CreationExpired();
      if (control.status === "closed") throw new CreationGone();
      const existing = withDetail(control);
      if (!existing) throw new CreationExpired();
      if (existing.name !== normalizedName) throw new CreationConflict();
      if (policy.now >= control.expires_at) throw new CreationExpired();
      return existing;
    }
    if (issuedAt !== null && issuedAt > Date.now() + ROOM_CREATION_FUTURE_MS)
      throw new CreationUpdateRequired();
    if (deadline === null) throw new CreationUpdateRequired();
    if (Date.now() >= deadline) throw new CreationExpired();
    // 最初は先に起こした RoomDO の ID。重なったときだけ、ほかの ID で試し直す。
    const roomId =
        attempt === 0
          ? await creationRoomId(userId, requestId)
          : crypto.randomUUID(),
      inviteCode = generateCode(),
      now = Date.now();
    try {
      const results = await db.batch([
        db
          .prepare(
            `INSERT INTO room_creation_control(user_id,request_id,room_id,expires_at,status) SELECT ?,?,?,?,'pending' FROM room_creation_policy WHERE id=1 AND retired_before<? AND ${DB_NOW}<? AND ?<=${DB_NOW}+?`,
          )
          .bind(
            userId,
            requestId,
            roomId,
            deadline,
            issuedAt,
            deadline,
            issuedAt,
            ROOM_CREATION_FUTURE_MS,
          ),
        db
          .prepare(
            "INSERT INTO room_creation_requests(user_id,request_id,name,room_id,invite_code,status) SELECT user_id,request_id,?,room_id,?,'pending' FROM room_creation_control WHERE room_id=?",
          )
          .bind(normalizedName, inviteCode, roomId),
        db
          .prepare(
            "INSERT INTO rooms(id,invite_code,host_id,creation_visibility) SELECT room_id,?,user_id,'hidden' FROM room_creation_control WHERE room_id=?",
          )
          .bind(inviteCode, roomId),
        db
          .prepare(
            "INSERT INTO shared_outcomes(room_id,last_used_at,expires_at,creation_visibility) SELECT room_id,?,?,'hidden' FROM room_creation_control WHERE room_id=?",
          )
          .bind(now, now + SHARED_OUTCOME_RETENTION_MS, roomId),
      ]);
      if (results[0].meta.changes !== 1) throw new CreationExpired();
      return {
        user_id: userId,
        request_id: requestId,
        name: normalizedName,
        room_id: roomId,
        invite_code: inviteCode,
        status: "pending",
        expires_at: deadline,
      };
    } catch (error) {
      if (
        !(
          error instanceof Error &&
          error.message.includes("UNIQUE constraint failed")
        )
      )
        throw error;
    }
  }
  throw new Error("ルーム作成の予約に失敗しました。");
}
export async function publishRoomCreation(
  db: D1Database,
  c: CreationControl | CreationRequest,
): Promise<void> {
  const result = await db.batch([
    db
      .prepare(
        "UPDATE shared_outcomes SET creation_visibility='published' WHERE room_id=? AND creation_visibility='hidden' AND EXISTS(SELECT 1 FROM rooms r JOIN room_creation_control c ON c.room_id=r.id WHERE r.id=? AND r.creation_visibility='hidden' AND c.user_id=? AND c.request_id=? AND c.status='pending')",
      )
      .bind(c.room_id, c.room_id, c.user_id, c.request_id),
    db
      .prepare(
        "UPDATE rooms SET creation_visibility='published' WHERE id=? AND creation_visibility='hidden' AND EXISTS(SELECT 1 FROM shared_outcomes s JOIN room_creation_control c ON c.room_id=s.room_id WHERE s.room_id=? AND s.creation_visibility='published' AND c.user_id=? AND c.request_id=? AND c.status='pending')",
      )
      .bind(c.room_id, c.room_id, c.user_id, c.request_id),
    db
      .prepare(
        "UPDATE room_creation_control SET status='ready' WHERE user_id=? AND request_id=? AND status='pending' AND EXISTS(SELECT 1 FROM rooms WHERE id=? AND creation_visibility='published')",
      )
      .bind(c.user_id, c.request_id, c.room_id),
    db
      .prepare(
        "UPDATE room_creation_requests SET status='ready' WHERE user_id=? AND request_id=? AND EXISTS(SELECT 1 FROM room_creation_control WHERE user_id=? AND request_id=? AND status='ready')",
      )
      .bind(c.user_id, c.request_id, c.user_id, c.request_id),
  ]);
  if (result[2].meta.changes !== 1) {
    const current = await readCreationControl(db, c.user_id, c.request_id);
    const visible = await db
      .prepare(
        "SELECT 1 FROM rooms WHERE id=? AND creation_visibility IN ('published','legacy')",
      )
      .bind(c.room_id)
      .first();
    if (current?.status !== "ready" || !visible) throw new CreationGone();
  }
}
export async function completeRoomCreation(
  db: D1Database,
  c: CreationRequest,
  initialize: () => Promise<void>,
): Promise<void> {
  if (
    !(await db
      .prepare("SELECT id FROM rooms WHERE id=?")
      .bind(c.room_id)
      .first())
  )
    throw new CreationGone();
  if (c.status === "ready") return;
  await initialize();
  await publishRoomCreation(db, c);
}
export async function getCreationStatus(
  db: D1Database,
  userId: string,
  requestId: string,
): Promise<CreationStatus> {
  const [controls, policies, rooms] = await db.batch([
    db
      .prepare(
        "SELECT * FROM room_creation_control WHERE user_id=? AND lower(request_id)=?",
      )
      .bind(userId, requestId.toLowerCase()),
    db.prepare(READ_POLICY),
    db
      .prepare(
        "SELECT r.invite_code,r.creation_visibility FROM rooms r JOIN room_creation_control c ON c.room_id=r.id WHERE c.user_id=? AND lower(c.request_id)=?",
      )
      .bind(userId, requestId.toLowerCase()),
  ]);
  const c = onlyRow(controls.results as CreationControl[]);
  const issued = creationIssuedAt(requestId);
  const policy = policies.results[0] as { retired_before: number } | undefined;
  if (!policy) throw new Error("作成受付policyを読み取れません。");
  const expiresAt =
    c?.expires_at ?? (issued === null ? 0 : issued + ROOM_CREATION_WINDOW_MS);
  const acceptance =
    Date.now() >= expiresAt ||
    expiresAt <= policy.retired_before + ROOM_CREATION_WINDOW_MS
      ? "expired"
      : "open";
  if (!c) return { kind: "unknown", acceptance };
  if (c.status === "closed") return { kind: "closed", acceptance };
  const room = rooms.results[0] as
    | { invite_code: string; creation_visibility: string }
    | undefined;
  if (c.status === "ready")
    return room && room.creation_visibility !== "hidden"
      ? {
          kind: "ready",
          roomId: c.room_id,
          inviteCode: room.invite_code,
          acceptance,
        }
      : { kind: "closed", acceptance };
  return { kind: "unknown", acceptance };
}
export async function isCreationPublished(
  db: D1Database,
  roomId: string,
): Promise<boolean> {
  return Boolean(
    await db
      .prepare(
        "SELECT 1 FROM shared_outcomes WHERE room_id=?1 AND creation_visibility IN ('published','legacy') UNION ALL SELECT 1 FROM rooms WHERE id=?1 AND creation_visibility='legacy'",
      )
      .bind(roomId)
      .first(),
  );
}

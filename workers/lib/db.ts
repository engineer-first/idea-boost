// D1（ロビー層）へのクエリ。ルームの中身（メンバー・付箋）の真実は RoomDO が
// 持つため、ここにあるのは「ユーザー」と「招待コード → ルーム解決」だけ。

import type { LinkGoogleResponse } from "../../contracts/account-link";
import { generateInviteCode } from "../../contracts/invite-code";
import type { LoginAssertion } from "../../contracts/session";
import { SHARED_OUTCOME_RETENTION_MS } from "../../contracts/shared-outcomes";

export type RoomRecord = {
  roomId: string;
  inviteCode: string;
  hostId: string;
  createdAt?: number;
};

export async function findUserIdentityById(
  db: D1Database,
  userId: string,
): Promise<{ email: string | null; google_sub: string | null } | null> {
  return db
    .prepare("SELECT email, google_sub FROM users WHERE id = ?1")
    .bind(userId)
    .first<{ email: string | null; google_sub: string | null }>();
}

export async function findUserDisplayNameById(
  db: D1Database,
  userId: string,
): Promise<string | null> {
  const row = await db
    .prepare(
      "SELECT COALESCE(display_name, NULLIF(TRIM(name), '')) AS name FROM users WHERE id = ?1",
    )
    .bind(userId)
    .first<{ name: string | null }>();
  return row?.name ?? null;
}

// セッションが指すユーザー行が存在することを保証する。
// 通常はログイン時の /api/auth/sync が行を作るが、ローカルで D1 をリセットした後も
// ブラウザの Cookie は生き残るため、その組み合わせで FK 違反にならないよう防御する。
// 既に同じ id の行があれば何もしない（email の更新は sync の責務）。
export async function ensureUser(
  db: D1Database,
  user: { id: string; email: string | null; name?: string },
): Promise<void> {
  await db
    .prepare(
      "INSERT OR IGNORE INTO users (id, email, name) VALUES (?1, ?2, ?3)",
    )
    .bind(user.id, user.email, user.name ?? null)
    .run();
}

// メールの今の持ち主が別の Google アカウントに替わったとき、前の行からメールを外す。
// 運営の権限はメールを指定して付けるので、一緒に外し、要るなら付け直してもらう。
// 前の人の成果やルームは残り、同じ Google アカウントで戻れる。
// 今の持ち主（googleSub）の行には触らない。並行したログインが先にメールを付けていることがある。
// 大文字と小文字だけ違うメールは同じ持ち主の物なので、UNIQUE の違反を待たずログインのたびに外す。
function releaseEmail(
  db: D1Database,
  email: string,
  googleSub: string,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        "DELETE FROM user_permissions WHERE user_id IN (SELECT id FROM users WHERE lower(email) = lower(?1) AND google_sub <> ?2)",
      )
      .bind(email, googleSub),
    db
      .prepare(
        "UPDATE users SET email = NULL WHERE lower(email) = lower(?1) AND google_sub <> ?2",
      )
      .bind(email, googleSub),
  ];
}

// ログイン主張からユーザーを upsert し、内部ユーザーIDを返す。
// - guest: 本人が選んだ表示名を初回だけ保存し、アカウントとのID衝突を拒否する
// - dev: 主張が持つ固定IDで冪等に upsert する
// - google: 本人は googleSub で決める。googleSub がまだない行だけ email で結び付け、なければ新規作成する
export async function upsertUserFromAssertion(
  db: D1Database,
  assertion: LoginAssertion,
): Promise<string | { ok: false; reason: "identity_conflict" }> {
  if (assertion.kind === "guest") {
    // revision=1 は本人による初回設定。入室時の名前同期で適用し、再送では更新しない。
    await db
      .prepare(
        `INSERT INTO users(id,email,name,display_name,display_name_revision,session_issued_at)
       VALUES(?1,NULL,NULL,?2,1,?3) ON CONFLICT(id) DO NOTHING`,
      )
      .bind(assertion.userId, assertion.displayName, Date.now())
      .run();
    // 退会・自動削除したゲストの ID には戻さない。
    const guest = await db
      .prepare(
        "UPDATE users SET session_issued_at = ?2 WHERE id = ?1 AND email IS NULL AND google_sub IS NULL AND deleted_at IS NULL RETURNING id",
      )
      .bind(assertion.userId, Date.now())
      .first<{ id: string }>();
    return guest ? guest.id : { ok: false, reason: "identity_conflict" };
  }
  if (assertion.kind === "dev") {
    await db
      .prepare(
        `INSERT INTO users (id, email, name) VALUES (?1, ?2, ?3)
         ON CONFLICT (id) DO UPDATE SET email = ?2, name = ?3, deleted_at = NULL`,
      )
      .bind(assertion.userId, assertion.email, assertion.name ?? null)
      .run();
    return assertion.userId;
  }

  // 同一ユーザーの初回ログインが並行すると、両方が SELECT で未登録と判断して
  // から INSERT に至り、片方が UNIQUE 違反（email / google_sub）になる。
  // その時点で相手の INSERT は成功しているので、再解決すれば既存行に合流できる。
  for (let attempt = 0; attempt < 2; attempt++) {
    const bySub = await db
      .prepare("SELECT id FROM users WHERE google_sub = ?1")
      .bind(assertion.googleSub)
      .first<{ id: string }>();
    if (bySub) {
      const results = await db.batch([
        ...releaseEmail(db, assertion.email, assertion.googleSub),
        db
          .prepare(
            "UPDATE users SET email = ?2, name = ?3 WHERE id = ?1 AND deleted_at IS NULL",
          )
          .bind(bySub.id, assertion.email, assertion.name ?? null),
      ]);
      if (results.at(-1)?.meta.changes) return bySub.id;
      // 見つけた直後に退会が終わった。消した行には戻さず、もう一度解決する。
      continue;
    }

    const byEmail = await db
      .prepare("SELECT id, google_sub FROM users WHERE email = ?1")
      .bind(assertion.email)
      .first<{ id: string; google_sub: string | null }>();
    if (byEmail && byEmail.google_sub === null) {
      const results = await db.batch([
        ...releaseEmail(db, assertion.email, assertion.googleSub),
        db
          .prepare(
            "UPDATE users SET google_sub = ?2, name = ?3 WHERE id = ?1 AND google_sub IS NULL AND deleted_at IS NULL",
          )
          .bind(byEmail.id, assertion.googleSub, assertion.name ?? null),
      ]);
      if (results.at(-1)?.meta.changes) return byEmail.id;
      // 並行したログインが先に結び付けたか、退会が終わった。もう一度解決する。
      continue;
    }

    const userId = crypto.randomUUID();
    const insert = db
      .prepare(
        "INSERT INTO users (id, email, name, google_sub) VALUES (?1, ?2, ?3, ?4)",
      )
      .bind(
        userId,
        assertion.email,
        assertion.name ?? null,
        assertion.googleSub,
      );
    try {
      await db.batch([
        ...releaseEmail(db, assertion.email, assertion.googleSub),
        insert,
      ]);
      return userId;
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
    }
  }
  throw new Error("ユーザーの作成に失敗しました。もう一度お試しください。");
}

// ルーム行を作成する。招待コードの一意制約に衝突した場合は再生成してリトライする。
export async function insertRoom(
  db: D1Database,
  hostId: string,
  options?: { generateCode?: () => string; maxAttempts?: number },
): Promise<RoomRecord> {
  const generateCode = options?.generateCode ?? generateInviteCode;
  const maxAttempts = options?.maxAttempts ?? 10;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const roomId = crypto.randomUUID();
    const inviteCode = generateCode();
    try {
      const now = Date.now();
      await db.batch([
        db
          .prepare(
            "INSERT INTO rooms (id, invite_code, host_id,creation_visibility) VALUES (?1, ?2, ?3,'legacy')",
          )
          .bind(roomId, inviteCode, hostId),
        db
          .prepare(
            "INSERT INTO shared_outcomes(room_id,last_used_at,expires_at,creation_visibility) VALUES(?,?,?,'legacy')",
          )
          .bind(roomId, now, now + SHARED_OUTCOME_RETENTION_MS),
      ]);
      return { roomId, inviteCode, hostId };
    } catch (error) {
      if (isUniqueViolation(error)) {
        continue;
      }
      throw error;
    }
  }
  throw new Error("ルームの作成に失敗しました。もう一度お試しください。");
}

// D1 の datetime('now')（UTC の "YYYY-MM-DD HH:MM:SS"）をミリ秒にする。
function parseD1Timestamp(value: string): number {
  return Date.parse(`${value.replace(" ", "T")}Z`);
}

export async function findRoomByCode(
  db: D1Database,
  inviteCode: string,
): Promise<RoomRecord | null> {
  const row = await db
    .prepare(
      "SELECT id, invite_code, host_id, created_at FROM rooms WHERE invite_code = ?1 AND creation_visibility IN ('published','legacy')",
    )
    .bind(inviteCode)
    .first<{
      id: string;
      invite_code: string;
      host_id: string;
      created_at: string;
    }>();
  if (!row) return null;
  return {
    roomId: row.id,
    inviteCode: row.invite_code,
    hostId: row.host_id,
    createdAt: parseD1Timestamp(row.created_at),
  };
}

export async function findRoomById(
  db: D1Database,
  roomId: string,
): Promise<RoomRecord | null> {
  const row = await db
    .prepare(
      "SELECT id, invite_code, host_id, created_at FROM rooms WHERE id = ?1 AND creation_visibility IN ('published','legacy')",
    )
    .bind(roomId)
    .first<{
      id: string;
      invite_code: string;
      host_id: string;
      created_at: string;
    }>();
  if (!row) return null;
  return {
    roomId: row.id,
    inviteCode: row.invite_code,
    hostId: row.host_id,
    createdAt: parseD1Timestamp(row.created_at),
  };
}

// ルーム行を削除する（ホストによる解散）。冪等: 無い id でも no-op。
export async function deleteRoom(
  db: D1Database,
  roomId: string,
): Promise<void> {
  await db.prepare("DELETE FROM rooms WHERE id = ?1").bind(roomId).run();
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("UNIQUE constraint failed")
  );
}

// 本人の行だけを原子的に更新し、表示名とルーム内の本人性を保つ。
export async function linkGoogleToGuest(
  db: D1Database,
  input: { userId: string; googleSub: string; email: string },
): Promise<LinkGoogleResponse> {
  // 大文字と小文字だけ違うメールは UNIQUE に当たらないので、先に確かめる。
  const owner = await db
    .prepare(
      "SELECT 1 FROM users WHERE lower(email) = lower(?1) AND id <> ?2 LIMIT 1",
    )
    .bind(input.email, input.userId)
    .first();
  if (owner) return { ok: false, reason: "google_account_in_use" };
  try {
    const result = await db
      .prepare(
        "UPDATE users SET google_sub=?2, email=?3 WHERE id=?1 AND deleted_at IS NULL AND ((google_sub IS NULL AND email IS NULL) OR google_sub=?2)",
      )
      .bind(input.userId, input.googleSub, input.email)
      .run();
    return result.meta.changes > 0
      ? { ok: true, userId: input.userId }
      : { ok: false, reason: "already_linked" };
  } catch (error) {
    if (isUniqueViolation(error))
      return { ok: false, reason: "google_account_in_use" };
    throw error;
  }
}

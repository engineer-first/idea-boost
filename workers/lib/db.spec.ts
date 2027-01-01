// upsertUserFromAssertion の同時実行競合のテスト。
// Google 初回ログインが並行すると、両方の SELECT が「未登録」を見てから
// INSERT に至り、片方が UNIQUE 違反（email / google_sub）で落ちる。
// 実 D1 ではこの瞬間を再現できないため、スクリプト化したフェイク D1 で
// 「INSERT が UNIQUE 違反 → 再解決して既存行の id を返す」ことを検証する。
import { describe, expect, it } from "vitest";
import type { LoginAssertion } from "../../contracts/session";
import { upsertUserFromAssertion } from "./db";

const GOOGLE_ASSERTION: LoginAssertion = {
  kind: "google",
  googleSub: "google-sub-1",
  email: "user@example.com",
  name: "User",
};

type FirstResult = { id: string } | null;

// SELECT google_sub → SELECT email → INSERT → (再解決) の呼び出し列を台本にする。
function fakeD1(script: {
  firstResults: FirstResult[];
  insertError?: Error;
}): D1Database {
  const firstQueue = [...script.firstResults];
  let insertAttempted = false;
  return {
    prepare(sql: string) {
      return {
        bind() {
          return {
            async first() {
              if (firstQueue.length === 0) {
                throw new Error(`予定外の SELECT: ${sql}`);
              }
              return firstQueue.shift() ?? null;
            },
            async run() {
              if (sql.startsWith("INSERT") && !insertAttempted) {
                insertAttempted = true;
                if (script.insertError) {
                  throw script.insertError;
                }
              }
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
    async batch(statements: { run(): Promise<unknown> }[]) {
      const results: unknown[] = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  } as unknown as D1Database;
}

describe("upsertUserFromAssertion（Google 分岐の UNIQUE 競合）", () => {
  it("INSERT が UNIQUE 違反なら再解決して既存行の id を返す", async () => {
    const db = fakeD1({
      firstResults: [
        null, // 1回目: google_sub 未登録
        null, // 1回目: email 未登録 → INSERT へ（並行リクエストが先に INSERT 済み）
        { id: "existing-user-id" }, // 再解決: google_sub で既存行が見つかる
      ],
      insertError: new Error("D1_ERROR: UNIQUE constraint failed: users.email"),
    });

    await expect(upsertUserFromAssertion(db, GOOGLE_ASSERTION)).resolves.toBe(
      "existing-user-id",
    );
  });

  it("UNIQUE 以外の INSERT 失敗はそのまま伝播する", async () => {
    const db = fakeD1({
      firstResults: [null, null],
      insertError: new Error("D1_ERROR: database is locked"),
    });

    await expect(upsertUserFromAssertion(db, GOOGLE_ASSERTION)).rejects.toThrow(
      "database is locked",
    );
  });
});

describe("upsertUserFromAssertion（本人は Google の識別子で決める）", () => {
  function google(email = `${crypto.randomUUID()}@example.test`) {
    return {
      kind: "google",
      googleSub: `google-${crypto.randomUUID()}`,
      email,
      name: "User",
    } as const;
  }
  async function setup() {
    const { env } = await import("cloudflare:workers");
    return {
      db: env.DB,
      login: (assertion: LoginAssertion) =>
        upsertUserFromAssertion(env.DB, assertion) as Promise<string>,
      emailOf: async (userId: string) =>
        (
          await env.DB.prepare("SELECT email FROM users WHERE id=?")
            .bind(userId)
            .first<{ email: string | null }>()
        )?.email,
    };
  }

  it("同じメールでも別の Google アカウントなら別の利用者にし、メールに付けた運営の権限は渡さない", async () => {
    const { db, login, emailOf } = await setup();
    const before = google();
    const first = await login(before);
    await db
      .prepare(
        "INSERT INTO user_permissions(user_id,permission) VALUES(?,'shared_outcomes:read')",
      )
      .bind(first)
      .run();

    const next = google(before.email);
    const second = await login(next);
    expect(second).not.toBe(first);
    expect(await login(next)).toBe(second);
    expect(await emailOf(second)).toBe(before.email);
    expect(await emailOf(first)).toBeNull();
    const permissions = await db
      .prepare("SELECT 1 FROM user_permissions WHERE user_id IN (?,?)")
      .bind(first, second)
      .all();
    expect(permissions.results).toEqual([]);

    // 前の人は、今のメールで同じ Google から自分の利用者に戻れる。
    const moved = `${crypto.randomUUID()}@example.test`;
    expect(await login({ ...before, email: moved })).toBe(first);
    expect(await emailOf(first)).toBe(moved);
  });

  it("メールが、前に別の Google アカウントが使っていたものへ変わっても、本人のまま入れる", async () => {
    const { login, emailOf } = await setup();
    const person = google();
    const previous = google();
    const id = await login(person);
    const previousId = await login(previous);
    expect(await login({ ...person, email: previous.email })).toBe(id);
    expect(await emailOf(id)).toBe(previous.email);
    expect(await emailOf(previousId)).toBeNull();
  });

  it.each([
    "はじめて入る人",
    "前から使っている人",
    "Google の識別子がまだない人",
  ])(
    "%sのメールが、前の持ち主と大文字と小文字だけ違っても、前の人からメールと運営の権限を外す",
    async (who) => {
      const { db, login, emailOf } = await setup();
      const name = crypto.randomUUID();
      const previousId = await login(google(`Person-${name}@example.test`));
      await db
        .prepare(
          "INSERT INTO user_permissions(user_id,permission) VALUES(?,'shared_outcomes:read')",
        )
        .bind(previousId)
        .run();
      const person = google();
      const email = `person-${name}@example.test`;
      if (who === "前から使っている人") await login(person);
      if (who === "Google の識別子がまだない人")
        await db
          .prepare("INSERT INTO users(id,email) VALUES(?,?)")
          .bind(crypto.randomUUID(), email)
          .run();
      const id = await login({ ...person, email });
      expect(await emailOf(id)).toBe(email);
      expect(await emailOf(previousId)).toBeNull();
      const permissions = await db
        .prepare("SELECT 1 FROM user_permissions WHERE user_id IN (?,?)")
        .bind(id, previousId)
        .all();
      expect(permissions.results).toEqual([]);
    },
  );

  it("メールが変わった人のログインが重なっても、本人の運営の権限は残る", async () => {
    const { db, login } = await setup();
    const person = google();
    const previous = google();
    const id = await login(person);
    await login(previous);
    await db
      .prepare(
        "INSERT INTO user_permissions(user_id,permission) VALUES(?,'shared_outcomes:read')",
      )
      .bind(id)
      .run();
    const changed = { ...person, email: previous.email };
    expect(
      await Promise.all([login(changed), login(changed), login(changed)]),
    ).toEqual([id, id, id]);
    const kept = await db
      .prepare("SELECT permission FROM user_permissions WHERE user_id=?")
      .bind(id)
      .all();
    expect(kept.results).toHaveLength(1);
  });

  it("Google の識別子がまだない行には、メールで結び付ける", async () => {
    const { db, login } = await setup();
    const person = google();
    const id = crypto.randomUUID();
    await db
      .prepare("INSERT INTO users(id,email) VALUES(?,?)")
      .bind(id, person.email)
      .run();
    expect(await login(person)).toBe(id);
    expect(await login(person)).toBe(id);
  });
});

describe("ゲスト行へのGoogle連携", () => {
  it("同じusers行へGoogleを追加してもname・表示名・revisionを上書きしない", async () => {
    const { env } = await import("cloudflare:workers");
    const { linkGoogleToGuest } = await import("./db");
    const userId = crypto.randomUUID();
    await upsertUserFromAssertion(env.DB, {
      kind: "guest",
      userId,
      displayName: "自分で選んだ名前",
    });
    const read = () =>
      env.DB.prepare("SELECT * FROM users WHERE id=?").bind(userId).first();
    const before = await read();
    const googleSub = `google-${crypto.randomUUID()}`;
    const email = `${crypto.randomUUID()}@example.test`;
    await linkGoogleToGuest(env.DB, { userId, googleSub, email });
    expect(await read()).toEqual({ ...before, google_sub: googleSub, email });
  });

  it("ほかの利用者のメールと大文字と小文字だけ違うときも、使われているとして連携しない", async () => {
    const { env } = await import("cloudflare:workers");
    const { linkGoogleToGuest } = await import("./db");
    const name = crypto.randomUUID();
    await upsertUserFromAssertion(env.DB, {
      ...GOOGLE_ASSERTION,
      googleSub: `google-${crypto.randomUUID()}`,
      email: `Person-${name}@example.test`,
    });
    const userId = crypto.randomUUID();
    await upsertUserFromAssertion(env.DB, {
      kind: "guest",
      userId,
      displayName: "自分で選んだ名前",
    });
    expect(
      await linkGoogleToGuest(env.DB, {
        userId,
        googleSub: `google-${crypto.randomUUID()}`,
        email: `person-${name}@example.test`,
      }),
    ).toEqual({ ok: false, reason: "google_account_in_use" });
  });
});

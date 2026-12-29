import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  VOICE_BYTES_PER_SECOND,
  VOICE_CLIP_MAX_BYTES,
} from "../contracts/voice-input";
import worker from "./api-worker";
import { createRoomAs, sessionCookieFor } from "./test-helpers";
import {
  deleteExpiredVoiceInputUsage,
  handleVoiceInput,
  VOICE_DAILY_SECONDS,
  VOICE_DAILY_SECONDS_PER_USER,
  VOICE_DAILY_SENT_SECONDS_PER_USER,
  VOICE_RECORDING_SECONDS,
  VOICE_STOP_TOTAL_NEURONS,
} from "./voice-input-api";

const member = {
  sub: "61111111-1111-4111-8111-111111111111",
  name: "Member",
  email: "voice-member@example.test",
};
const outsider = {
  sub: "62222222-2222-4222-8222-222222222222",
  name: "Outsider",
  email: "voice-outsider@example.test",
};

let roomId: string;
const run = vi.fn();

function voiceEnv(vars: Record<string, unknown> = {}): typeof env {
  return { ...env, AI: { run } as unknown as Ai, ...vars };
}

async function send(
  options: {
    user?: typeof member | null;
    body?: Uint8Array;
    query?: string;
    env?: typeof env;
    room?: string;
  } = {},
): Promise<Response> {
  const user = options.user === undefined ? member : options.user;
  return worker.fetch(
    new Request(
      `https://api.test/api/rooms/${options.room ?? roomId}/voice${options.query ?? "?lang=ja"}`,
      {
        method: "POST",
        headers: user ? { Cookie: await sessionCookieFor(user) } : {},
        body: options.body ?? new Uint8Array(VOICE_BYTES_PER_SECOND * 3),
      },
    ),
    options.env ?? voiceEnv(),
  );
}

/** 聞き始める前の確認。 */
async function check(
  user: typeof member | null = member,
  vars: Record<string, unknown> = {},
): Promise<Response> {
  return worker.fetch(
    new Request(`https://api.test/api/rooms/${roomId}/voice`, {
      headers: user ? { Cookie: await sessionCookieFor(user) } : {},
    }),
    voiceEnv(vars),
  );
}

const today = () => new Date().toISOString().slice(0, 10);

async function used(scope: string): Promise<number> {
  const row = await env.DB.prepare(
    "SELECT seconds FROM voice_input_usage WHERE day=? AND scope=?",
  )
    .bind(today(), scope)
    .first<{ seconds: number }>();
  return row?.seconds ?? 0;
}

async function setUsed(scope: string, seconds: number, day = today()) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO voice_input_usage(day,scope,seconds) VALUES(?,?,?)",
  )
    .bind(day, scope, seconds)
    .run();
}

async function setOthers(neurons: number, day = today()) {
  await env.DB.prepare(
    "INSERT OR REPLACE INTO ai_neuron_usage(day,neurons) VALUES(?,?)",
  )
    .bind(day, neurons)
    .run();
}

describe("POST /api/rooms/:id/voice", () => {
  beforeEach(async () => {
    run.mockReset().mockResolvedValue({ text: "空いている席を探す。" });
    await env.DB.prepare("DELETE FROM voice_input_usage").run();
    await env.DB.prepare("DELETE FROM ai_neuron_usage").run();
    roomId = (await createRoomAs(member)).roomId;
  });
  afterEach(() => vi.restoreAllMocks());

  it("ログインしていない人の声は文字にしない", async () => {
    expect((await send({ user: null })).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("ルームにいない人には、ルームが無いときと同じ 404 を返し、文字にしない", async () => {
    expect((await send({ user: outsider })).status).toBe(404);
    expect((await send({ room: crypto.randomUUID() })).status).toBe(404);
    expect(run).not.toHaveBeenCalled();
    expect(await used("all")).toBe(0);
  });

  it.each(["AI_FEATURES", "VOICE_INPUT"])(
    "%s=disabled の環境では、声を AI に渡さない",
    async (name) => {
      const response = await send({ env: voiceEnv({ [name]: "disabled" }) });
      expect(response.status).toBe(404);
      expect(run).not.toHaveBeenCalled();
    },
  );

  it("在籍者の声を日本語で文字にし、使った秒数だけを残す", async () => {
    const response = await send();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      ok: true,
      text: "空いている席を探す。",
    });
    const [, input] = run.mock.calls[0] as [string, Record<string, unknown>];
    expect(input.language).toBe("ja");
    expect(input.vad_filter).toBe(true);
    // 聞き取れない声では、指示の言葉がそのまま文になって出る。言葉は渡さない。
    expect(input.initial_prompt).not.toMatch(/[\p{L}\p{N}]/u);
    // 長さの分かる WAV にして渡す。
    expect(atob(String(input.audio)).slice(0, 4)).toBe("RIFF");
    expect(await used("all")).toBe(3);
    expect(await used(member.sub)).toBe(3);
  });

  it("声が届くまでの間に退会した人の記録は作らず、文字にもしない", async () => {
    const leaving = { ...member, sub: crypto.randomUUID() };
    await env.DB.prepare(
      "INSERT INTO users(id,created_at,deleted_at) VALUES(?,?,?)",
    )
      .bind(leaving.sub, Date.now(), Date.now())
      .run();
    const response = await handleVoiceInput(
      new Request("https://api.test/voice?lang=ja", { method: "POST" }),
      voiceEnv(),
      leaving.sub,
      async () => true,
      async () => new ArrayBuffer(VOICE_BYTES_PER_SECOND),
    );
    expect(await response.json()).toEqual({ ok: false, reason: "limit" });
    expect(run).not.toHaveBeenCalled();
    expect(await used(leaving.sub)).toBe(0);
    expect(await used("all")).toBe(0);
  });

  it("知らない言語・空・奇数バイト・長すぎる声は受け付けない", async () => {
    expect((await send({ query: "?lang=xx" })).status).toBe(400);
    expect((await send({ body: new Uint8Array(0) })).status).toBe(400);
    expect((await send({ body: new Uint8Array(3) })).status).toBe(400);
    expect(
      (await send({ body: new Uint8Array(VOICE_CLIP_MAX_BYTES + 2) })).status,
    ).toBe(413);
    expect(run).not.toHaveBeenCalled();
  });

  it("全員の 1 日の上限を超える声は AI に渡さず、上限と返す", async () => {
    await setUsed("all", VOICE_DAILY_SECONDS - 2);
    expect(await (await send()).json()).toEqual({ ok: false, reason: "limit" });
    expect(run).not.toHaveBeenCalled();
    // 断った分は数えない。残りに収まる短い声は通る。
    expect(await used("all")).toBe(VOICE_DAILY_SECONDS - 2);
    expect(await used(member.sub)).toBe(0);
    const short = await send({
      body: new Uint8Array(VOICE_BYTES_PER_SECOND * 2),
    });
    expect(await short.json()).toMatchObject({ ok: true });
  });

  it("ほかの AI 機能との合計が無料枠に近づいたら、声を AI に渡さず上限と返す", async () => {
    // 3 秒の声は 2.33 neurons。
    await setOthers(VOICE_STOP_TOTAL_NEURONS - 2);
    expect(await (await send()).json()).toEqual({ ok: false, reason: "limit" });
    expect(run).not.toHaveBeenCalled();
    expect(await used("all")).toBe(0);
    await setOthers(VOICE_STOP_TOTAL_NEURONS - 3);
    expect(await (await send()).json()).toMatchObject({ ok: true });
    // 声の分も合計に入る。
    expect(await (await send()).json()).toEqual({ ok: false, reason: "limit" });
  });

  it("使った量を読めなければ、声を AI に渡さず、上限ではなく busy と返して送り直せるようにする", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = {
      prepare: (sql: string) =>
        env.DB.prepare(sql.replaceAll("ai_neuron_usage", "missing_table")),
    } as unknown as D1Database;
    const response = await handleVoiceInput(
      new Request("https://api.test/voice?lang=ja", { method: "POST" }),
      voiceEnv({ DB: db }),
      member.sub,
      async () => true,
      async () => new ArrayBuffer(VOICE_BYTES_PER_SECOND),
    );
    expect(await response.json()).toEqual({ ok: false, reason: "busy" });
    expect(run).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    // 聞き始める前の確認でも、上限とは言わない。
    const checked = await handleVoiceInput(
      new Request("https://api.test/voice"),
      voiceEnv({ DB: db }),
      member.sub,
      async () => true,
      async () => null,
    );
    expect(checked.status).toBe(503);
  });

  it("やり直しの分も使った長さに数え、上限を超えるならやり直さない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const query = `?lang=ja&clip=${crypto.randomUUID()}`;
    run.mockRejectedValueOnce(new Error("3040"));
    await send({ query });
    await send({ query });
    expect(await used("all")).toBe(6);
    run.mockClear();
    await setUsed("all", VOICE_DAILY_SECONDS - 2);
    expect(await (await send({ query })).json()).toEqual({
      ok: false,
      reason: "limit",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("1 人の上限を超えたら、その人だけ止め、全員の分は減らさない", async () => {
    await setUsed(
      member.sub,
      VOICE_DAILY_SECONDS_PER_USER + VOICE_RECORDING_SECONDS,
    );
    expect(await (await send()).json()).toEqual({ ok: false, reason: "limit" });
    expect(run).not.toHaveBeenCalled();
    expect(await used("all")).toBe(0);
  });

  it("同時に送っても、合計が 1 日の上限を超えない", async () => {
    await setUsed("all", VOICE_DAILY_SECONDS - 7);
    await Promise.all(Array.from({ length: 5 }, () => send()));
    expect(run).toHaveBeenCalledTimes(2);
    expect(await used("all")).toBe(VOICE_DAILY_SECONDS - 1);
  });

  it("同じ声を何度送り直しても、1 人の分は 1 回だけ数え、全員の分は送った回数だけ数える", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const query = `?lang=ja&clip=${crypto.randomUUID()}`;
    run.mockRejectedValueOnce(new Error("3040"));
    for (let i = 0; i < 3; i += 1) await send({ query });
    expect(run).toHaveBeenCalledTimes(3);
    expect(await used(member.sub)).toBe(3);
    expect(await used("all")).toBe(9);
    // 同時に届いても 1 回だけ。
    const other = `?lang=ja&clip=${crypto.randomUUID()}`;
    await Promise.all([send({ query: other }), send({ query: other })]);
    expect(await used(member.sub)).toBe(6);
    expect(await used("all")).toBe(15);
  });

  it("番号の無い声は、送るたびに 1 人の分も数える", async () => {
    await send();
    await send();
    expect(await used(member.sub)).toBe(6);
  });

  it("番号の形が違う声は受け付けない", async () => {
    expect((await send({ query: "?lang=ja&clip=all" })).status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it("同じ番号を使い回しても、1 人が実際に送れる長さには上限がある", async () => {
    const query = `?lang=ja&clip=${crypto.randomUUID()}`;
    await send({ query });
    await env.DB.prepare(
      "UPDATE voice_input_usage SET seconds=? WHERE scope LIKE ?",
    )
      .bind(VOICE_DAILY_SENT_SECONDS_PER_USER - 2, `${member.sub}:%`)
      .run();
    run.mockClear();
    expect(await (await send({ query })).json()).toEqual({
      ok: false,
      reason: "limit",
    });
    expect(run).not.toHaveBeenCalled();
    expect(await (await check()).json()).toEqual({
      ok: false,
      reason: "limit",
    });
    // ほかの人の分には数えない。
    expect(await used(member.sub)).toBe(3);
  });

  it("1 人の上限の直前に聞き始めた声は最後まで文字にし、次は聞き始める前に上限と返す", async () => {
    await setUsed(member.sub, VOICE_DAILY_SECONDS_PER_USER - 1);
    expect(await (await check()).json()).toEqual({ ok: true });
    expect(await (await send()).json()).toMatchObject({ ok: true });
    expect(await (await send()).json()).toMatchObject({ ok: true });
    run.mockClear();
    expect(await (await check()).json()).toEqual({
      ok: false,
      reason: "limit",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("全員の残りが 1 回の録音に足りなければ、聞き始める前に上限と返す", async () => {
    await setUsed("all", VOICE_DAILY_SECONDS - VOICE_RECORDING_SECONDS);
    expect(await (await check()).json()).toEqual({ ok: true });
    await setUsed("all", VOICE_DAILY_SECONDS - VOICE_RECORDING_SECONDS + 1);
    expect(await (await check()).json()).toEqual({
      ok: false,
      reason: "limit",
    });
    await setUsed("all", 0);
    // 1 回の録音（120 秒）は 93.26 neurons。
    await setOthers(VOICE_STOP_TOTAL_NEURONS - 94);
    expect(await (await check()).json()).toEqual({ ok: true });
    await setOthers(VOICE_STOP_TOTAL_NEURONS - 93);
    expect(await (await check()).json()).toEqual({
      ok: false,
      reason: "limit",
    });
  });

  it("聞き始める前の確認も、在籍者だけに答え、何も数えない", async () => {
    expect((await check(null)).status).toBe(401);
    expect((await check(outsider)).status).toBe(404);
    expect((await check(member, { VOICE_INPUT: "disabled" })).status).toBe(404);
    expect((await check()).status).toBe(200);
    const { results } = await env.DB.prepare(
      "SELECT scope FROM voice_input_usage",
    ).all();
    expect(results).toEqual([]);
  });

  it("短い間に送りすぎたら、AI に渡さず busy と返す", async () => {
    const limit = vi.fn().mockResolvedValue({ success: false });
    const response = await send({
      env: voiceEnv({ VOICE_INPUT_RATE_LIMITER: { limit } }),
    });
    expect(await response.json()).toEqual({ ok: false, reason: "busy" });
    expect(limit).toHaveBeenCalledWith({ key: member.sub });
    expect(run).not.toHaveBeenCalled();
  });

  it("AI が混んでいたら、やり直しは画面に任せて busy と返す。声と文字はログに出さない", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    run.mockRejectedValue(new Error("3040: 空いている席"));
    expect(await (await send()).json()).toEqual({ ok: false, reason: "busy" });
    expect(run).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("空いている席");
  });

  it("無音のときに Whisper が作る決まり文句は、話した文として返さない", async () => {
    run.mockResolvedValue({ text: "ご視聴ありがとうございました。" });
    expect(await (await send()).json()).toEqual({ ok: true, text: "" });
  });

  it("前の日の記録は消し、今日の分は残す", async () => {
    await setUsed("all", 10, "2020-01-01");
    await setUsed("all", 5);
    await setOthers(10, "2020-01-01");
    await setOthers(5);
    await deleteExpiredVoiceInputUsage(env.DB);
    const rows = await env.DB.prepare("SELECT day FROM voice_input_usage").all<{
      day: string;
    }>();
    expect(rows.results).toEqual([{ day: today() }]);
    const others = await env.DB.prepare(
      "SELECT day FROM ai_neuron_usage",
    ).all();
    expect(others.results).toEqual([{ day: today() }]);
  });
});

// POST /api/rooms/:id/voice — 声で書く。在籍者の声を文字にして、本人にだけ返す。
// GET は、聞き始める前に、今日はまだ文字にできるかだけを返す。
// 声も文字も保存せず、ログにも出さない。残すのは、無料枠を守るための秒数と、
// 同じ声を 1 人の分に二重に数えないための番号だけ。
import { readDeploymentSettings } from "../contracts/deployment-settings";
import {
  VOICE_BYTES_PER_SECOND,
  VOICE_CLIP_MAX_BYTES,
  VOICE_SAMPLE_RATE,
  VoiceClipQuerySchema,
  type VoiceReady,
  type VoiceTranscript,
} from "../contracts/voice-input";
import { usageDay } from "./ai-usage";
import { transcribeVoice, VOICE_NEURONS_PER_MINUTE } from "./voice-input-model";

// Workers AI の無料枠は、アカウント全体で 1 日 10,000 neurons。ほかの AI 機能（1 日の最大は
// 2026-12 の実績で約 4,100）を枯らさないよう、声で使うのは 3,000 までにする。
const VOICE_DAILY_NEURONS = 3_000;
/** 全員で 1 日（UTC）に文字にする長さの上限（秒）。約 64 分。 */
export const VOICE_DAILY_SECONDS = Math.floor(
  (VOICE_DAILY_NEURONS / VOICE_NEURONS_PER_MINUTE) * 60,
);
/** 1 人で使い切らないための、1 人 1 日の上限（秒）。達したら、新しく聞き始めない。同じ声は 1 度だけ数える。 */
export const VOICE_DAILY_SECONDS_PER_USER = 10 * 60;
/**
 * 1 回の録音（60 秒まで）を最後まで文字にするために空けておく長さ（秒）。
 * 声ごとに秒へ切り上げて数えるので、短い声が続くと録音より長くなる。その分を足して 2 倍にする。
 */
export const VOICE_RECORDING_SECONDS = 2 * 60;
/** 送り直しも含めて、1 人が 1 日に実際に送れる長さ（秒）。同じ番号を使い回して全員の分を使い切らせない。 */
export const VOICE_DAILY_SENT_SECONDS_PER_USER = 20 * 60;

/**
 * 声とほかの AI 機能の合計がここに達したら、声を送らない。無料枠の残り 3,000 は、
 * 声が止まった後のほかの AI 機能と、ここで数えられない分（Preview・手元の開発）に空けておく。
 */
export const VOICE_STOP_TOTAL_NEURONS = 7_000;

const TOTAL = "all";

function reply(
  body: VoiceTranscript | VoiceReady | { error: string },
  status = 200,
) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

// 1 人が送った声ごとの行（scope は「利用者の id:声の番号」）の合計。
const SENT_BY_USER = `COALESCE((SELECT SUM(seconds) FROM voice_input_usage
  WHERE day=?1 AND scope>=?2||':' AND scope<?2||';'),0)`;

/** 今から 1 回録音しても、最後まで文字にできるか。数えはしない。 */
async function canStartRecording(
  db: D1Database,
  userId: string,
): Promise<boolean> {
  const used = await db
    .prepare(
      `SELECT COALESCE((SELECT seconds FROM voice_input_usage WHERE day=?1 AND scope=?3),0) AS everyone,
              COALESCE((SELECT seconds FROM voice_input_usage WHERE day=?1 AND scope=?2),0) AS mine,
              ${SENT_BY_USER} AS sent,
              COALESCE((SELECT neurons FROM ai_neuron_usage WHERE day=?1),0) AS others`,
    )
    .bind(usageDay(), userId, TOTAL)
    .first<{ everyone: number; mine: number; sent: number; others: number }>();
  if (!used) return false;
  const everyone = used.everyone + VOICE_RECORDING_SECONDS;
  return (
    used.mine < VOICE_DAILY_SECONDS_PER_USER &&
    used.sent + VOICE_RECORDING_SECONDS <= VOICE_DAILY_SENT_SECONDS_PER_USER &&
    everyone <= VOICE_DAILY_SECONDS &&
    (everyone * VOICE_NEURONS_PER_MINUTE) / 60 + used.others <=
      VOICE_STOP_TOTAL_NEURONS
  );
}

/**
 * 使う分を先に数える。全員・1 人・ほかの AI との合計のどれかの上限を超えるなら、増やさず false。
 * 送り直した声も AI の枠は使うので、全員の分には毎回足す。1 人の分には、その声が初めてのときだけ足す。
 */
async function reserveSeconds(
  db: D1Database,
  userId: string,
  clip: string,
  seconds: number,
): Promise<boolean> {
  // 確かめるのと増やすのを 1 文で行い、同時に来ても上限を超えないようにする。
  // 声が届くまでの間に退会した人の行は、作り直さない。
  const { results } = await db
    .prepare(
      `INSERT INTO voice_input_usage(day,scope,seconds)
       SELECT ?1,scopes.scope,?3 FROM (
         SELECT ?4 AS scope UNION ALL SELECT ?9 UNION ALL
         SELECT ?2 WHERE NOT EXISTS (SELECT 1 FROM voice_input_usage WHERE day=?1 AND scope=?9)
       ) AS scopes
       WHERE ?3+COALESCE((SELECT seconds FROM voice_input_usage WHERE day=?1 AND scope=?4),0)<=?5
         AND (EXISTS (SELECT 1 FROM voice_input_usage WHERE day=?1 AND scope=?9)
              OR ?3+COALESCE((SELECT seconds FROM voice_input_usage WHERE day=?1 AND scope=?2),0)<=?6)
         AND ?3+${SENT_BY_USER}<=?10
         AND (?3+COALESCE((SELECT seconds FROM voice_input_usage WHERE day=?1 AND scope=?4),0))*?7
             +COALESCE((SELECT neurons FROM ai_neuron_usage WHERE day=?1),0)<=?8
         AND NOT EXISTS (SELECT 1 FROM users WHERE id=?2 AND deleted_at IS NOT NULL)
       ON CONFLICT(day,scope) DO UPDATE SET seconds=seconds+excluded.seconds
       RETURNING scope`,
    )
    .bind(
      usageDay(),
      userId,
      seconds,
      TOTAL,
      VOICE_DAILY_SECONDS,
      // 上限の直前に聞き始めた声も、最後まで文字にする。
      VOICE_DAILY_SECONDS_PER_USER + VOICE_RECORDING_SECONDS,
      VOICE_NEURONS_PER_MINUTE / 60,
      VOICE_STOP_TOTAL_NEURONS,
      `${userId}:${clip}`,
      VOICE_DAILY_SENT_SECONDS_PER_USER,
    )
    .all();
  return results.length > 0;
}

/** 前の日までの記録を消す（毎時の処理から呼ぶ）。 */
export async function deleteExpiredVoiceInputUsage(
  db: D1Database,
): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM voice_input_usage WHERE day<?").bind(usageDay()),
    db.prepare("DELETE FROM ai_neuron_usage WHERE day<?").bind(usageDay()),
  ]);
}

/** 16kHz・モノラル・16bit の PCM に WAV のヘッダーを付ける。 */
function toWav(pcm: ArrayBuffer): Uint8Array {
  const wav = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  const ascii = (offset: number, value: string) =>
    wav.set(new TextEncoder().encode(value), offset);
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, VOICE_SAMPLE_RATE, true);
  view.setUint32(28, VOICE_BYTES_PER_SECOND, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  wav.set(new Uint8Array(pcm), 44);
  return wav;
}

export async function handleVoiceInput(
  request: Request,
  env: Env & { VOICE_INPUT_RATE_LIMITER?: RateLimit },
  userId: string,
  isMember: () => Promise<boolean>,
  readBody: (request: Request, limit: number) => Promise<ArrayBuffer | null>,
): Promise<Response> {
  const settings = readDeploymentSettings(env);
  // 声を AI に渡さない環境では、存在しない API として扱う。ルームの有無も教えない。
  if (!settings.voiceInput || !settings.aiFeatures || !(await isMember()))
    return reply({ error: "ルームが見つかりませんでした。" }, 404);
  const readUsage = (usage: Promise<boolean>) =>
    usage.catch(() => {
      console.error("voice_input_usage_failed");
      return null;
    });
  if (request.method === "GET") {
    const ready = await readUsage(canStartRecording(env.DB, userId));
    if (ready === null) return reply({ error: "unavailable" }, 503);
    return reply(ready ? { ok: true } : { ok: false, reason: "limit" });
  }
  const query = VoiceClipQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success)
    return reply({ error: "リクエスト形式が不正です。" }, 400);
  const pcm = await readBody(request, VOICE_CLIP_MAX_BYTES);
  if (!pcm) return reply({ error: "声が長すぎます。" }, 413);
  if (pcm.byteLength === 0 || pcm.byteLength % 2 !== 0)
    return reply({ error: "リクエスト形式が不正です。" }, 400);

  const limiter = env.VOICE_INPUT_RATE_LIMITER;
  if (limiter && !(await limiter.limit({ key: userId })).success)
    return reply({ ok: false, reason: "busy" });
  const seconds = Math.ceil(pcm.byteLength / VOICE_BYTES_PER_SECOND);
  // 番号の無い声（公開前に開いた画面）は、毎回別の声として数える。
  const clip = query.data.clip ?? crypto.randomUUID();
  const reserved = await readUsage(
    reserveSeconds(env.DB, userId, clip, seconds),
  );
  // 使った量を読めないときは、超えているかもしれないので AI に渡さない。画面が後で送り直せるよう、上限とは言わない。
  if (!reserved)
    return reply({ ok: false, reason: reserved === null ? "busy" : "limit" });
  try {
    const text = await transcribeVoice(env.AI, toWav(pcm), query.data.lang);
    return reply({ ok: true, text });
  } catch {
    // 混雑で断られることがある（計測で約 2%）。やり直しは画面が待ってから行い、ここでは重ねない。
    // 例外の文には入力が混ざりうるので、起きたことだけを残す。
    console.error("voice_input_transcribe_failed");
    return reply({ ok: false, reason: "busy" });
  }
}

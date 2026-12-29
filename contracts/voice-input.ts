import { z } from "zod";

// 声で書く（マイ付箋の入力欄のマイク）の境界。ブラウザは声のある所だけを
// 16kHz・モノラル・16bit の PCM（ヘッダー無し）で送る。長さをバイト数から数えられ、
// 圧縮した音の「長さの申告」を信じなくてよいので、無料枠の上限をサーバーだけで守れる。

export const VOICE_SAMPLE_RATE = 16_000;
export const VOICE_BYTES_PER_SECOND = VOICE_SAMPLE_RATE * 2;
/** 1 回に送れる長さ（秒）。Whisper が一度に聞く長さに合わせる。 */
export const VOICE_CLIP_MAX_SECONDS = 30;
export const VOICE_CLIP_MAX_BYTES =
  VOICE_CLIP_MAX_SECONDS * VOICE_BYTES_PER_SECOND;

export const VOICE_LANGUAGES = ["ja", "en"] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];
export const VoiceClipQuerySchema = z.object({
  lang: z.enum(VOICE_LANGUAGES),
  /** 1 つの声に付けるでたらめな番号。送り直しでも変えず、1 人の上限に同じ声を 2 度数えないために使う。 */
  clip: z.uuid().optional(),
});

/** 聞き始める前の確認（GET）の返事。limit なら、話しても文字にできない。 */
export const VoiceReadySchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.literal("limit") }),
]);
export type VoiceReady = z.infer<typeof VoiceReadySchema>;

/** limit は今日の無料枠を使い切った（端末内の認識へ切り替える）。busy は短い間に送りすぎ・混雑。 */
export const VoiceTranscriptSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), text: z.string() }),
  z.object({ ok: z.literal(false), reason: z.enum(["limit", "busy"]) }),
]);
export type VoiceTranscript = z.infer<typeof VoiceTranscriptSchema>;

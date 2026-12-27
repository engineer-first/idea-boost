// 声を文字にするモデル。別のモデルへ替えるときは、このファイルだけを直す
// （受け取るのは WAV と言語、返すのは文字だけ。呼び出し側はモデルを知らない）。
import type { VoiceLanguage } from "../contracts/voice-input";

const MODEL = "@cf/openai/whisper-large-v3-turbo";
/** 1 分の音声で使う無料枠（neurons）。https://developers.cloudflare.com/workers-ai/platform/pricing/ */
export const VOICE_NEURONS_PER_MINUTE = 46.63;

// 句読点の有無が録音ごとにばらつくので、手本として記号だけを渡す（計測で、付く割合が 2 割から 10 割になった）。
// 言葉は入れない。聞き取れない声のとき、手本の言葉が話した文として出てしまう。
const PUNCTUATION: Record<VoiceLanguage, string> = {
  ja: "、。、。",
  en: ", . , .",
};

// 無音や雑音だけのとき、Whisper が学習した動画の決まり文句を作ることがある。全体がこれだけなら捨てる。
const SILENCE_PHRASES =
  /^(?:(?:最後まで)?ご(?:視|清)聴(?:いただき)?(?:、)?(?:誠に)?ありがとうございま(?:した|す)|チャンネル登録(?:を)?(?:よろしく)?お願い(?:いた)?します|thanks? (?:you )?for watching)[。.!！]*$/i;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // 引数の数の上限を超えないよう、分けて文字にする。
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function transcribeVoice(
  ai: Ai,
  wav: Uint8Array,
  language: VoiceLanguage,
): Promise<string> {
  const result = await ai.run(MODEL, {
    audio: toBase64(wav),
    language,
    // 声のある所だけを聞かせる。無音で文を作るのを防ぐ。
    vad_filter: true,
    condition_on_previous_text: false,
    initial_prompt: PUNCTUATION[language],
  });
  const text = result.text.trim();
  const hasWords = /[\p{L}\p{N}]/u.test(text);
  return hasWords && !SILENCE_PHRASES.test(text) ? text : "";
}

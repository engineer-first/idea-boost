import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";

// 画面の言語ごとに、聞く言語（BCP 47）。無い言語は日本語で聞く。
const SPEECH_LANG: Record<string, string> = { ja: "ja-JP", en: "en-US" };

export function speechLangFor(locale: string): string {
  return SPEECH_LANG[locale] ?? "ja-JP";
}

/** 声で書いた文を入力欄の末尾に足す。日本語は詰めて、ほかの言語は空白 1 つでつなぐ。 */
export function appendVoiceText(
  value: string,
  text: string,
  speechLang: string,
): string {
  const separator =
    speechLang.startsWith("ja") || value === "" || /\s$/.test(value) ? "" : " ";
  return `${value}${separator}${text}`.slice(0, NOTE_CONTENT_MAX_LENGTH);
}

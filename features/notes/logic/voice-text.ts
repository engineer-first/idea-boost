import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";

// 画面の言語ごとに、聞く言語（BCP 47）。無い言語は日本語で聞く。
const SPEECH_LANG: Record<string, string> = { ja: "ja-JP", en: "en-US" };

export function speechLangFor(locale: string): string {
  return SPEECH_LANG[locale] ?? "ja-JP";
}

// 日本語の字（かな・漢字・長音・句読点・全角の記号と英数字）。
const JAPANESE =
  "[\\p{scx=Hiragana}\\p{scx=Katakana}\\p{scx=Han}\\uFF01-\\uFF60]";
const SPACE_BESIDE_JAPANESE = new RegExp(
  `(?<=${JAPANESE})\\s+|\\s+(?=${JAPANESE})`,
  "gu",
);
const ENDS_WITH_LATIN = /[\p{Script=Latin}\p{Nd}]$/u;
const STARTS_WITH_LATIN = /^[\p{Script=Latin}\p{Nd}]/u;

/**
 * 認識が日本語の語の間に入れる空白を取る。英数字どうしの空白（Google Maps）は残す。
 * 言葉は足しも消しもしない。
 */
function removeJapaneseSpaces(text: string): string {
  return text.trim().replace(SPACE_BESIDE_JAPANESE, "").replace(/\s+/g, " ");
}

/** 声で書いた文を入力欄の末尾に足す。日本語は詰めて、英単語どうしとほかの言語は空白 1 つでつなぐ。 */
export function appendVoiceText(
  value: string,
  text: string,
  speechLang: string,
): string {
  const japanese = speechLang.startsWith("ja");
  const spoken = japanese ? removeJapaneseSpaces(text) : text;
  const spaced = japanese
    ? ENDS_WITH_LATIN.test(value) && STARTS_WITH_LATIN.test(spoken)
    : value !== "" && !/\s$/.test(value);
  return `${value}${spaced ? " " : ""}${spoken}`.slice(
    0,
    NOTE_CONTENT_MAX_LENGTH,
  );
}

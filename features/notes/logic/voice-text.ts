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

// 言いよどみ。伸ばした音や「えっと」のように、ほかの意味にならない物だけ。文や句の頭にあるときに取る。
// 「あの」「その」「まあ」「なんか」は、「あの店」のような意味のある語と見分けられないので残す。
// 「ええとこ取り」「うーんと悩む」のような語があるので、紛れる物は読点が続くときだけ取る。
// 「えーという反応」「えーと言われた」のような引用も、後ろに続く語で見分けて残す。
const FILLER =
  /(^|[、。！？!?,.]\s*)(?:(?:えー+っ?と|えっと)ー*(?:[、,]|(?!ー|い[うっわ]|な[るっり]|[言思聞書答返叫驚感かも]))|(?:えー+|ええっ?と|あのー+|そのー+|うー+ん|んー+)[、,])\s*/gu;
// 文の途中で息をついただけの終わり方。次の文との間に句点を入れない。
const UNFINISHED = /[、。！？!?,.\sがをにはのでとてもへや]$/u;

/** 言いよどみと、認識が日本語の語の間に入れる空白を取る。言葉は足さず、言い回しも変えない。 */
function tidyJapanese(text: string): string {
  let tidied = text.trim().replace(SPACE_BESIDE_JAPANESE, "");
  // 「えーと、あのー、」のように続くことがあるので、無くなるまで取る。
  for (let before = ""; before !== tidied; ) {
    before = tidied;
    tidied = tidied.replace(FILLER, "$1");
  }
  // 付箋は短い文が多いので、終わりの句点は付けない。
  return tidied.replace(/\s+/g, " ").replace(/。$/u, "");
}

/** 上限の字数で切る。2 つ分の長さを持つ字（絵文字など）は、途中で切らずに落とす。 */
function clip(text: string): string {
  const clipped = text.slice(0, NOTE_CONTENT_MAX_LENGTH);
  return /[\uD800-\uDBFF]$/.test(clipped) ? clipped.slice(0, -1) : clipped;
}

function separatorFor(
  value: string,
  spoken: string,
  japanese: boolean,
  afterSentence: boolean,
): string {
  if (value === "" || spoken === "" || /\s$/.test(value)) return "";
  if (!japanese) return " ";
  if (afterSentence && !UNFINISHED.test(value)) return "。";
  return ENDS_WITH_LATIN.test(value) && STARTS_WITH_LATIN.test(spoken)
    ? " "
    : "";
}

/**
 * 声で書いた文を入力欄の末尾に足す。日本語は詰めて、英単語どうしとほかの言語は空白 1 つでつなぐ。
 * afterSentence は、欄の終わりが「句点で終わった声の文」のままのとき。
 */
export function appendVoiceText(
  value: string,
  text: string,
  speechLang: string,
  afterSentence = false,
): string {
  const japanese = speechLang.startsWith("ja");
  const spoken = japanese ? tidyJapanese(text) : text;
  return clip(
    `${value}${separatorFor(value, spoken, japanese, afterSentence)}${spoken}`,
  );
}

/** 欄に足す言葉がある声か。言いよどみだけなら false。 */
export function hasVoiceWords(text: string, speechLang: string): boolean {
  return appendVoiceText("", text, speechLang).trim() !== "";
}

/** 認識が文の終わりとした声か（次の声との間に句点を入れるかを決める）。 */
export function endsSentence(text: string): boolean {
  return /。\s*$/u.test(text);
}

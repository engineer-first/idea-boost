import { describe, expect, it } from "vitest";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { appendVoiceText, speechLangFor } from "./voice-text";

describe("speechLangFor", () => {
  it("画面の言語に合う聞く言語を返し、無い言語は日本語で聞く", () => {
    expect(speechLangFor("ja")).toBe("ja-JP");
    expect(speechLangFor("en")).toBe("en-US");
    expect(speechLangFor("ko")).toBe("ja-JP");
  });
});

describe("appendVoiceText", () => {
  it("日本語は前の文に詰めてつなぐ", () => {
    expect(appendVoiceText("地図で", "空いている席", "ja-JP")).toBe(
      "地図で空いている席",
    );
  });

  it.each([
    // ブラウザの認識は、日本語でも語ごとに半角スペースを入れて返す。
    ["空い て いる 席 を 探す", "空いている席を探す"],
    ["忘れ物 を 知らせる アプリ 。", "忘れ物を知らせるアプリ"],
    ["サーバー ー の 、 話", "サーバーーの、話"],
    ["席　を　探す", "席を探す"],
    ["Google Maps で 席 を 探す", "Google Mapsで席を探す"],
    ["朝 9 時 に iPhone 17 で 見る", "朝9時にiPhone 17で見る"],
    ["本当 ？ Yes !", "本当？Yes !"],
    ["Google  Maps", "Google Maps"],
  ])(
    "日本語の字のとなりの空白は取り、英数字どうしの空白は残す：%s",
    (text, expected) => {
      expect(appendVoiceText("", text, "ja-JP")).toBe(expected);
    },
  );

  it("日本語の画面でも、英単語が続けて確定したら空白 1 つでつなぐ", () => {
    expect(appendVoiceText("Google", "Maps で 探す", "ja-JP")).toBe(
      "Google Mapsで探す",
    );
  });

  it("手で入れた空白と改行は変えない", () => {
    expect(appendVoiceText("案 1 \n", "空い て いる 席", "ja-JP")).toBe(
      "案 1 \n空いている席",
    );
  });

  it("英語は、語の間の空白を変えない", () => {
    expect(appendVoiceText("", "find a seat", "en-US")).toBe("find a seat");
  });

  it("日本語以外は、前の文が空白で終わっていなければ空白 1 つでつなぐ", () => {
    expect(appendVoiceText("Map", "find a seat", "en-US")).toBe(
      "Map find a seat",
    );
    expect(appendVoiceText("Map ", "find a seat", "en-US")).toBe(
      "Map find a seat",
    );
    expect(appendVoiceText("", "find a seat", "en-US")).toBe("find a seat");
  });

  it.each([
    // 伸ばした音・「えっと」のように、ほかの意味にならない言いよどみだけを取る。
    ["えーと、空いている席がほしい", "空いている席がほしい"],
    ["えーと空いている席がほしい", "空いている席がほしい"],
    ["その人に、あのー、声をかける", "その人に、声をかける"],
    ["うーん、なんか面倒", "なんか面倒"],
    ["まあまあ使える。えっと、傘の貸し出し", "まあまあ使える。傘の貸し出し"],
    // 意味のある語と見分けられない物は残す。
    ["あの店の行列を外から見たい", "あの店の行列を外から見たい"],
    ["その人にあの声をかける", "その人にあの声をかける"],
    ["まあまあ使える傘", "まあまあ使える傘"],
    ["え、本当に無料？", "え、本当に無料？"],
    ["考えっとこう", "考えっとこう"],
    ["えーとこの席がいい", "この席がいい"],
    ["ええとこ取り", "ええとこ取り"],
    ["うーんと悩む", "うーんと悩む"],
    ["えーという反応", "えーという反応"],
    ["えーとか言う人", "えーとか言う人"],
    ["えーと言われた", "えーと言われた"],
    ["えっと思った", "えっと思った"],
    ["使った人が、えっと驚くサービス", "使った人が、えっと驚くサービス"],
    ["えーと感じる場面を減らす", "えーと感じる場面を減らす"],
    ["えーとなる瞬間", "えーとなる瞬間"],
    ["えーとー、言い忘れた", "言い忘れた"],
  ])("言いよどみだけを取り、意味のある語は残す：%s", (text, expected) => {
    expect(appendVoiceText("", text, "ja-JP")).toBe(expected);
  });

  it("文の終わりの句点は付けず、続けて話した次の文が来たら間に入れる", () => {
    const first = appendVoiceText("", "朝の電車が混んでいる。", "ja-JP");
    expect(first).toBe("朝の電車が混んでいる");
    expect(appendVoiceText(first, "座れない。", "ja-JP", true)).toBe(
      "朝の電車が混んでいる。座れない",
    );
    // 助詞で間が空いただけなら、文は終わっていない。
    expect(appendVoiceText("学食の列が", "長い。", "ja-JP", true)).toBe(
      "学食の列が長い",
    );
    expect(appendVoiceText("本当に？", "すごい。", "ja-JP", true)).toBe(
      "本当に？すごい",
    );
  });

  it("絵文字や一部の漢字を、字数の上限で半分に切らない", () => {
    const value = "あ".repeat(NOTE_CONTENT_MAX_LENGTH - 1);
    expect(appendVoiceText(value, "𠮷野家", "ja-JP")).toBe(value);
  });

  it("付箋の字数の上限で切る", () => {
    const value = "あ".repeat(NOTE_CONTENT_MAX_LENGTH - 2);
    expect(appendVoiceText(value, "いうえ", "ja-JP")).toHaveLength(
      NOTE_CONTENT_MAX_LENGTH,
    );
  });
});

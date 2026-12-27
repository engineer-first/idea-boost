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
    ["忘れ物 を 知らせる アプリ 。", "忘れ物を知らせるアプリ。"],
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

  it("付箋の字数の上限で切る", () => {
    const value = "あ".repeat(NOTE_CONTENT_MAX_LENGTH - 2);
    expect(appendVoiceText(value, "いうえ", "ja-JP")).toHaveLength(
      NOTE_CONTENT_MAX_LENGTH,
    );
  });
});

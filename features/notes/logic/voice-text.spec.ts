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

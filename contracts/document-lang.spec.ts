// 公開ページの <html lang> を、閲覧者のブラウザの言語でなく URL の言語に揃える。
// 検索エンジン（Bing など）は lang で言語を判定するため、/en 配下を日本語と取り違えないようにする。
import { describe, expect, it } from "vitest";
import {
  DOCUMENT_LANG_HEADER,
  documentLangForPath,
  readDocumentLang,
} from "./document-lang";

describe("documentLangForPath", () => {
  it.each([
    ["/en", "en"],
    ["/en/", "en"],
    ["/en/guides", "en"],
    ["/en/guides/hackathon-idea", "en"],
    ["/en/about", "en"],
  ])("英語の公開ページ %s は en", (path, expected) => {
    expect(documentLangForPath(path)).toBe(expected);
  });

  it.each([
    "/",
    "/about",
    "/guides",
    "/guides/hackathon-idea",
    "/terms",
    "/privacy",
    "/security",
    "/yt",
  ])("日本語だけの公開ページ %s は ja", (path) => {
    expect(documentLangForPath(path)).toBe("ja");
  });

  it.each(["/home", "/rooms/abc", "/login", "/english", "/guidesx", "/enx"])(
    "画面の言語をブラウザに合わせる %s は決めない",
    (path) => {
      expect(documentLangForPath(path)).toBeNull();
    },
  );
});

describe("readDocumentLang", () => {
  it("対応する言語だけを受け取る", () => {
    expect(readDocumentLang("en")).toBe("en");
    expect(readDocumentLang("ja")).toBe("ja");
    expect(readDocumentLang("fr")).toBeNull();
    expect(readDocumentLang(null)).toBeNull();
  });

  it("ヘッダー名は小文字の独自名", () => {
    expect(DOCUMENT_LANG_HEADER).toBe("x-ideaboost-document-lang");
  });
});

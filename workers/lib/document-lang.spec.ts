// アプリの Worker が、URL から決まる文書の言語を Next.js へ渡す。
import { describe, expect, it } from "vitest";
import { DOCUMENT_LANG_HEADER } from "../../contracts/document-lang";
import { withDocumentLang } from "./document-lang";

describe("withDocumentLang", () => {
  it("/en 配下の GET に en を付ける", () => {
    const request = withDocumentLang(
      new Request("https://ideaboost.dev/en/guides", {
        headers: { "accept-language": "ja" },
      }),
    );
    expect(request.headers.get(DOCUMENT_LANG_HEADER)).toBe("en");
    expect(request.headers.get("accept-language")).toBe("ja");
  });

  it("日本語だけの公開ページに ja を付ける", () => {
    const request = withDocumentLang(
      new Request("https://ideaboost.dev/guides", {
        headers: { "accept-language": "en-US" },
      }),
    );
    expect(request.headers.get(DOCUMENT_LANG_HEADER)).toBe("ja");
  });

  it("利用者が送ってきた同名のヘッダーは捨てる", () => {
    const request = withDocumentLang(
      new Request("https://ideaboost.dev/home", {
        headers: { [DOCUMENT_LANG_HEADER]: "en" },
      }),
    );
    expect(request.headers.has(DOCUMENT_LANG_HEADER)).toBe(false);
  });

  it("公開ページに偽の値を送っても、パスから決めた値で置き換える", () => {
    const request = withDocumentLang(
      new Request("https://ideaboost.dev/en", {
        headers: { [DOCUMENT_LANG_HEADER]: "ja" },
      }),
    );
    expect(request.headers.get(DOCUMENT_LANG_HEADER)).toBe("en");
  });

  it("HEAD にも付ける", () => {
    const request = withDocumentLang(
      new Request("https://ideaboost.dev/guides", { method: "HEAD" }),
    );
    expect(request.headers.get(DOCUMENT_LANG_HEADER)).toBe("ja");
  });

  it("GET・HEAD 以外は本文ごとそのまま渡す", async () => {
    const original = new Request("https://ideaboost.dev/en", {
      method: "POST",
      body: "x",
    });
    expect(withDocumentLang(original)).toBe(original);
  });
});

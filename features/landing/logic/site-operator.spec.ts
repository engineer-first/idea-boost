// @vitest-environment node
// 専用環境では導入企業が運営者になるため、運営者名と窓口を環境の設定で差し替える。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  OPERATOR_NAME_EN,
  OPERATOR_NAME_JA,
  readSiteOperator,
  SITE_OPERATOR,
} from "./site-operator";

it("運営者の名義は、LICENSE の著作権者と日本語・英語とも同じ", () => {
  const license = readFileSync(
    new URL("../../../LICENSE", import.meta.url),
    "utf8",
  );
  expect(license).toContain(OPERATOR_NAME_JA);
  expect(license).toContain(OPERATOR_NAME_EN);
  expect(SITE_OPERATOR.name).toBe(OPERATOR_NAME_JA);
});

describe("readSiteOperator", () => {
  it("設定が無い環境は、ideaboost.dev の運営者と Google フォームのまま", () => {
    expect(readSiteOperator({})).toEqual(SITE_OPERATOR);
    expect(
      readSiteOperator({ OPERATOR_NAME: " ", OPERATOR_CONTACT_URL: "" }),
    ).toEqual(SITE_OPERATOR);
  });

  it("運営者名と https の窓口を設定すると、その名前と窓口に差し替える", () => {
    expect(
      readSiteOperator({
        OPERATOR_NAME: "株式会社アクメ 情報システム部",
        OPERATOR_CONTACT_URL: "https://intra.acme.co.jp/help",
      }),
    ).toEqual({
      name: "株式会社アクメ 情報システム部",
      contactUrl: "https://intra.acme.co.jp/help",
      contactLabel: "お問い合わせ窓口",
    });
  });

  it("窓口の表示名を設定すると、その名前でリンクを出す", () => {
    expect(
      readSiteOperator({
        OPERATOR_CONTACT_URL: "mailto:it@acme.co.jp",
        OPERATOR_CONTACT_LABEL: "情報システム部（メール）",
      }),
    ).toMatchObject({
      contactUrl: "mailto:it@acme.co.jp",
      contactLabel: "情報システム部（メール）",
    });
  });

  it("https・mailto 以外の窓口は使わず、既定の窓口に戻す", () => {
    for (const url of ["javascript:alert(1)", "http://acme.co.jp", "壊れた"])
      expect(readSiteOperator({ OPERATOR_CONTACT_URL: url })).toMatchObject({
        contactUrl: SITE_OPERATOR.contactUrl,
        contactLabel: SITE_OPERATOR.contactLabel,
      });
  });
});

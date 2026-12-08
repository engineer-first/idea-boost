import { describe, expect, it } from "vitest";
import {
  isEmailDomainAllowed,
  readDeploymentSettings,
} from "@/contracts/deployment-settings";

describe("readDeploymentSettings", () => {
  it("設定が無い環境では、運営の閲覧・AI・ゲストをすべて許可する", () => {
    expect(readDeploymentSettings({})).toEqual({
      operatorOutcomeAccess: true,
      aiFeatures: true,
      voiceInput: true,
      allowedEmailDomains: null,
    });
  });

  it("VOICE_INPUT が enabled 以外なら、マイク入力のボタンを出さない設定にする", () => {
    expect(readDeploymentSettings({ VOICE_INPUT: "disabled" }).voiceInput).toBe(
      false,
    );
    expect(readDeploymentSettings({ VOICE_INPUT: "enabled" }).voiceInput).toBe(
      true,
    );
  });

  it("enabled 以外の値は、運営の閲覧と AI を止める側に倒す", () => {
    for (const value of ["disabled", "off", "false", "Disabled "]) {
      const settings = readDeploymentSettings({
        OPERATOR_OUTCOME_ACCESS: value,
        AI_FEATURES: value,
      });
      expect(settings.operatorOutcomeAccess, value).toBe(false);
      expect(settings.aiFeatures, value).toBe(false);
    }
    expect(
      readDeploymentSettings({
        OPERATOR_OUTCOME_ACCESS: " enabled",
        AI_FEATURES: "",
      }),
    ).toMatchObject({ operatorOutcomeAccess: true, aiFeatures: true });
  });

  it("許可ドメインは小文字にそろえ、空白と空の項目を除く", () => {
    expect(
      readDeploymentSettings({
        ALLOWED_EMAIL_DOMAINS: " Example.co.jp, ,sub.example.com ",
      }).allowedEmailDomains,
    ).toEqual(["example.co.jp", "sub.example.com"]);
  });

  it("許可ドメインに値があるのに有効なドメインが無いときは、誰も入れない制限にする", () => {
    expect(
      readDeploymentSettings({ ALLOWED_EMAIL_DOMAINS: "@,not a domain" })
        .allowedEmailDomains,
    ).toEqual([]);
  });
});

describe("isEmailDomainAllowed", () => {
  const domains = ["example.co.jp"];

  it("制限が無ければ、どのメールも許可する", () => {
    expect(isEmailDomainAllowed(null, "a@other.com")).toBe(true);
  });

  it("許可ドメインと完全一致するメールだけを許可する（大文字小文字は区別しない）", () => {
    expect(isEmailDomainAllowed(domains, "a@Example.CO.JP")).toBe(true);
    expect(isEmailDomainAllowed(domains, "a@sub.example.co.jp")).toBe(false);
    expect(isEmailDomainAllowed(domains, "a@example.co.jp.evil.com")).toBe(
      false,
    );
    expect(isEmailDomainAllowed(domains, "a@evilexample.co.jp")).toBe(false);
  });

  it("メールが無い（ゲスト）・形が不正なら拒否する", () => {
    expect(isEmailDomainAllowed(domains, null)).toBe(false);
    expect(isEmailDomainAllowed(domains, "example.co.jp")).toBe(false);
    expect(isEmailDomainAllowed(domains, "a@b@example.co.jp")).toBe(false);
    expect(isEmailDomainAllowed([], "a@example.co.jp")).toBe(false);
  });
});

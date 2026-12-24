import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_THEME_IDS } from "@/contracts/demo-theme-id";
import { PRD_SECTION_KEYS } from "@/contracts/outcome-prd";
import {
  DEMO_MOCKUP_IDS,
  demoMockupUrls,
  demoPrdOf,
  showsDemoPrd,
} from "./demo-outcome";

describe("展示のデモの成果の見本", () => {
  it.each(DEMO_THEME_IDS)(
    "%s は画面の絵と、企画書の全部の節を持ち、人の呼び名を含まない",
    (theme) => {
      const urls = demoMockupUrls(theme);
      expect(urls).toHaveLength(DEMO_MOCKUP_IDS.length);
      for (const url of urls)
        expect(existsSync(join(process.cwd(), "public", url)), url).toBe(true);
      const prd = demoPrdOf(theme);
      for (const key of PRD_SECTION_KEYS) {
        expect(prd?.[key].trim(), key).toBeTruthy();
        expect(prd?.[key]).not.toMatch(/さん|くん|ちゃん/);
      }
    },
  );

  it("用意した文のままの節がある間だけ見本とみなし、ふつうのルームでは見本にしない", () => {
    const prd = demoPrdOf("lunch");
    expect(showsDemoPrd(prd, { ...prd, problem: "書き換えた" })).toBe(true);
    expect(showsDemoPrd(prd, { problem: "書き換えた" })).toBe(false);
    expect(demoPrdOf(undefined)).toBeNull();
    expect(showsDemoPrd(null, { problem: prd?.problem ?? "" })).toBe(false);
  });
});

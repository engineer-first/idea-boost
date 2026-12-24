// 企画書へ 2 回入れても増えず、人が企画書で直した文は消えない。
import { describe, expect, it } from "vitest";
import { PRD_SECTION_BODY_MAX } from "../../contracts/outcome-prd";
import { mergeTouchPrd } from "./touch-prd";

const text =
  "### 触れる画面案 #3\n1. **気分**：今日の気分は？\n2. **お店**：近くの 3 軒";
const next = text.replace("今日", "今");

describe("mergeTouchPrd", () => {
  it("人の文の後ろに足す", () => {
    expect(mergeTouchPrd("人の文\n", null, text)).toEqual({
      result: "added",
      body: `人の文\n\n${text}`,
    });
  });
  it("2 回押しても増えず、画面を直した後は前に入れた文だけを差し替える", () => {
    const body = `前\n\n${text}\n\n後`;
    expect(mergeTouchPrd(body, text, text)).toEqual({ result: "kept", body });
    expect(mergeTouchPrd(body, text, next)).toEqual({
      result: "updated",
      body: `前\n\n${next}\n\n後`,
    });
  });
  it("人が企画書で直した文は、見出しを変えていても上書きせず、増やさない", () => {
    const edited = text.replace("### 触れる画面案 #3", "### 決めた流れ");
    expect(mergeTouchPrd(edited, text, next)).toEqual({
      result: "kept",
      body: edited,
    });
  });
  it("前の文に行を足した形がもう入っていれば、重ねて入れない", () => {
    const longer = `${text}\n4. 足した画面`;
    expect(mergeTouchPrd(longer, text, longer)).toEqual({
      result: "kept",
      body: longer,
    });
    expect(mergeTouchPrd(text, text, longer)).toEqual({
      result: "updated",
      body: longer,
    });
    expect(mergeTouchPrd(longer, longer, text).result).toBe("updated");
  });
  it("企画書から消した後なら、もう一度入れられる", () => {
    expect(mergeTouchPrd("", text, next)).toEqual({
      result: "added",
      body: next,
    });
  });
  it("ほかの人がちょうど同じ札を入れていたら増やさず、入りきらなければ変えない", () => {
    expect(mergeTouchPrd(text, null, next).result).toBe("kept");
    const long = "あ".repeat(PRD_SECTION_BODY_MAX - 5);
    expect(mergeTouchPrd(long, null, text)).toEqual({
      result: "full",
      body: long,
    });
  });
});

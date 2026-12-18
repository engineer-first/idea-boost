import { describe, expect, it } from "vitest";
import { bakeScreenHtml, sanitizeScreenHtml } from "./bake-screen-html";

describe("sanitizeScreenHtml", () => {
  it("スクリプト・自動で移る meta・base・埋め込み・on 属性を外し、見た目（style・class）は残す", () => {
    const html = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0;url=https://x.test/"><base href="https://x.test/"><script src="https://cdn.tailwindcss.com"></script><style>.a{color:red}</style></head><body onload="x()"><h1 class="a" onclick="y()">一覧</h1><iframe src="https://x.test/"></iframe><object data="x"></object><script>z()</script></body></html>`;
    const clean = sanitizeScreenHtml(html);
    expect(clean.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(clean).not.toMatch(
      /<script|http-equiv|<base|<iframe|<object|onload|onclick/i,
    );
    expect(clean).toContain("<style>.a{color:red}</style>");
    expect(clean).toContain('<h1 class="a">一覧</h1>');
  });
});

describe("bakeScreenHtml", () => {
  it("焼き固めの返事が来なければ、スクリプトを外した元の HTML にする", async () => {
    const html = `<!DOCTYPE html><html><body><h1>一覧</h1><script>x()</script></body></html>`;
    const baked = await bakeScreenHtml(html, { timeoutMs: 10 });
    expect(baked).toContain("<h1>一覧</h1>");
    expect(baked).not.toContain("<script");
    expect(document.querySelectorAll("iframe")).toHaveLength(0);
  });
});

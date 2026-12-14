import { describe, expect, it } from "vitest";
import { GRAPH_MOCKUP_SUMMARY_MAX } from "@/contracts/outcome-graph";
import {
  screenFromCode,
  screensFromZip,
  summarizeHtml,
  unzip,
} from "./mockup-import";

const encoder = new TextEncoder();

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const body = new Response(bytes as BodyInit).body;
  if (!body) throw new Error("読めない");
  const stream = body.pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** テスト用の小さな zip を作る（中央ディレクトリつき）。compress なら deflate で入れる。 */
async function zip(
  entries: { name: string; data: Uint8Array | string; compress?: boolean }[],
): Promise<ArrayBuffer> {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const raw =
      typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const body = entry.compress ? await deflate(raw) : raw;
    const name = encoder.encode(entry.name);
    const local = new Uint8Array(30 + name.length + body.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, entry.compress ? 8 : 0, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(body, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, entry.compress ? 8 : 0, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const size = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, size, true);
  ev.setUint32(16, offset, true);
  return new Blob([...locals, ...centrals, end] as BlobPart[]).arrayBuffer();
}

const home = `<!DOCTYPE html><html><head><title>ホーム</title>
<script src="https://cdn.tailwindcss.com"></script>
<script>alert("動かさない")</script></head>
<body class="bg-white p-4"><h1 class="text-xl">今日の募集</h1>
<p>空きコマに一緒に勉強する人</p>
<input placeholder="科目で探す" />
<button class="rounded">参加する</button><a href="#">募集を出す</a>
<style>.x{color:red}</style></body></html>`;

describe("Stitch のモックアップの取り込み", () => {
  it("HTML から見出し・ボタン・入力欄・文言だけを抜き出し、スクリプトやクラス名は入れない", () => {
    const { title, summary } = summarizeHtml(home, "screen");
    expect(title).toBe("ホーム");
    expect(summary).toContain("見出し: 今日の募集");
    expect(summary).toContain("ボタン: 参加する／募集を出す");
    expect(summary).toContain("入力欄: 科目で探す");
    expect(summary).toContain("文言: 空きコマに一緒に勉強する人");
    for (const leaked of ["alert", "tailwind", "rounded", "color:red"])
      expect(summary).not.toContain(leaked);
  });

  it("要約は上限に収め、題名が無ければ見出しか、渡した名前を使う", () => {
    const long = `<h2>一覧</h2>${"<p>とても長い説明の文です。</p>".repeat(2000)}`;
    const result = summarizeHtml(long, "fallback");
    expect(result.title).toBe("一覧");
    expect(result.summary.length).toBeLessThanOrEqual(GRAPH_MOCKUP_SUMMARY_MAX);
    expect(summarizeHtml("<p>本文だけ</p>", "画面 2").title).toBe("画面 2");
  });

  it("zip を読み、無圧縮と deflate のどちらの中身も取り出す", async () => {
    const files = await unzip(
      await zip([
        { name: "a.txt", data: "そのまま" },
        { name: "b/c.html", data: home, compress: true },
      ]),
    );
    expect(new TextDecoder().decode(files.get("a.txt"))).toBe("そのまま");
    expect(new TextDecoder().decode(files.get("b/c.html"))).toBe(home);
  });

  it("Stitch の zip は、フォルダごとの HTML と画像を 1 画面にまとめ、画像だけのフォルダとデザインの Markdown も入れる", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const screens = await screensFromZip(
      await zip([
        // zip の中の並びではなく、フォルダの番号の順に並べる。
        { name: "stitch/10. detail/screen.png", data: png },
        { name: "stitch/2. home/code.html", data: home, compress: true },
        { name: "stitch/2. home/screen.png", data: png },
        { name: "stitch/DESIGN.md", data: "# 色\n- 主色: 青" },
        { name: "__MACOSX/stitch/home/._code.html", data: "x" },
      ]),
    );
    expect(screens.map((screen) => screen.title)).toEqual([
      "ホーム",
      "10",
      "DESIGN",
    ]);
    expect(screens[0]?.image?.type).toBe("image/png");
    expect(screens[0]?.summary).toContain("ボタン: 参加する");
    expect(screens[1]).toMatchObject({ summary: "" });
    expect(screens[1]?.image).not.toBeNull();
    expect(screens[2]).toMatchObject({
      summary: "# 色\n- 主色: 青",
      image: null,
      document: "# 色\n- 主色: 青",
    });
    // 板で描けるよう、画面の HTML もそのまま持つ。
    expect(screens[0]?.html).toBe(home);
    expect(screens[1]?.html).toBeUndefined();
  });

  it("壊れた zip や画面の無い zip は、分かる言葉で失敗させる", async () => {
    await expect(
      screensFromZip(new TextEncoder().encode("zip ではない").buffer),
    ).rejects.toMatchObject({ code: "unreadable" });
    await expect(
      screensFromZip(await zip([{ name: "readme.txt", data: "画面なし" }])),
    ).rejects.toMatchObject({ code: "empty" });
  });

  it("貼ったコード（Code to Clipboard）は、画像の無い 1 画面にする", () => {
    expect(screenFromCode(home, "画面 1")).toMatchObject({
      title: "ホーム",
      image: null,
    });
    expect(screenFromCode(home, "画面 1").summary).toContain(
      "見出し: 今日の募集",
    );
  });
});

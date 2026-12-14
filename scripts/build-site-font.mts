// 画面の文言に使う文字だけを入れた Noto Sans JP（可変）を作る（npm run gen:site-font）。
// 公開ページは、Google Fonts の約 120 個に分かれたファイルのうち 35 本（約 750 KB）を読んでいた。
// 文言の文字だけを 1 本にまとめると約 300 KB で済む。書体は同じ版の Noto Sans JP なので見た目は変わらない。
// ここに無い文字（付箋の本文など）は、続けて並べた Google Fonts の Noto Sans JP で描く（app/layout.tsx）。
// 文言を足しても描き方は崩れない。新しい漢字が増えて公開ページのフォントの本数が増えたら作り直す。
//
// 要るもの：uv（uvx で fonttools を動かす）。元の TTF は google/fonts の固定した版から取る。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SOURCE_URL =
  "https://raw.githubusercontent.com/google/fonts/295d98a7a0c17c68f1341eaeea354e7960ea70d3/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf";
const SOURCE_SHA256 =
  "c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f";
const OUTPUT = "app/fonts/noto-sans-jp-site.woff2";
const CHARSET = "app/fonts/noto-sans-jp-site.txt";
// Google Fonts が配る Noto Sans JP と同じ組版の機能だけを残す（それ以外は使っていない）。
const LAYOUT_FEATURES = "ccmp,liga,locl,vert,vrt2,kern";

/** 文言の置き場。コードのコメントは画面に出ないので除く。 */
const SOURCES = [
  "messages/**/*.json",
  "features/landing/**/*.{ts,tsx}",
  "app/**/*.{ts,tsx}",
];
const EXCLUDE = /\.(spec|stories|test)\.tsx?$/;

function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");
}

function collectCharacters(): Set<string> {
  const characters = new Set<string>();
  const add = (text: string) => {
    for (const character of text) characters.add(character);
  };
  for (const pattern of SOURCES)
    for (const file of globSync(pattern)) {
      if (EXCLUDE.test(file)) continue;
      const text = readFileSync(file, "utf8");
      add(file.endsWith(".json") ? text : stripComments(text));
    }
  // 文言に無くても、英数字とかなは全部入れておく（入力欄の表示などで使うため）。
  const ranges: Array<[number, number]> = [
    [0x20, 0x7e],
    [0x3041, 0x3096],
    [0x309b, 0x30ff],
  ];
  for (const [from, to] of ranges)
    for (let code = from; code <= to; code += 1)
      characters.add(String.fromCodePoint(code));
  // 改行・タブなどの制御文字は描かないので除く。
  for (const character of characters)
    if ((character.codePointAt(0) ?? 0) < 0x20) characters.delete(character);
  return characters;
}

async function sourceFont(): Promise<string> {
  const cacheDir = join(tmpdir(), "idea-boost-site-font");
  mkdirSync(cacheDir, { recursive: true });
  const path = join(cacheDir, `${SOURCE_SHA256}.ttf`);
  if (!existsSync(path)) {
    const response = await fetch(SOURCE_URL);
    if (!response.ok)
      throw new Error(`元の TTF を取れませんでした: ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (hash !== SOURCE_SHA256)
    throw new Error(`元の TTF のハッシュが違います: ${hash}`);
  return path;
}

const characters = [...collectCharacters()].sort(
  (a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0),
);
const textFile = join(tmpdir(), "idea-boost-site-font-text.txt");
writeFileSync(textFile, characters.join(""));
execFileSync(
  "uvx",
  [
    "--from",
    "fonttools[woff]==4.60.1",
    "pyftsubset",
    await sourceFont(),
    `--text-file=${textFile}`,
    "--flavor=woff2",
    "--no-hinting",
    `--layout-features=${LAYOUT_FEATURES}`,
    `--output-file=${OUTPUT}`,
  ],
  { stdio: "inherit" },
);
// どの文字が入っているかを差分で見られるよう、1 行 64 文字で残す。
const lines: string[] = [];
for (let index = 0; index < characters.length; index += 64)
  lines.push(characters.slice(index, index + 64).join(""));
writeFileSync(CHARSET, `${lines.join("\n")}\n`);
const kb = Math.round(readFileSync(OUTPUT).length / 1024);
process.stdout.write(`${OUTPUT}: ${characters.length} 文字、${kb} KB\n`);

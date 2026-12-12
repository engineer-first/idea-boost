// 外向けの文章で、Idea Boost やこのリポジトリをオープンソースと称していないかを確かめる（ADR 0064）。
// 「オープンソースではない」は通す。ほかのソフトウェアを説明する行は、下の例外に理由つきで足す。
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// 外向けの文章を持つ場所：画面の文言、LP、メタデータ・llms.txt（app/）、公開ファイル、README。
// git の pathspec の * は / をまたぐので、下の階層も含む。
const PUBLIC_TEXT = [
  "messages/*.json",
  "app/*.ts",
  "app/*.tsx",
  "features/landing/*.ts",
  "features/landing/*.tsx",
  "public/*.txt",
  "public/*.json",
  "public/*.webmanifest",
  "README.md",
];

const TERM = /オープンソース|オープン・ソース|open[\s-]?source|\bOSS\b/i;
const NEGATION =
  /(オープンソース|オープン・ソース)(では|じゃ)(ない|ありません|なく)|not\s+(an?\s+)?open[\s-]?source|isn['’]t\s+open[\s-]?source/i;

// ほかのソフトウェアがオープンソースだと説明する行。ファイルと行の一部で指定する。
const OTHER_SOFTWARE: { file: string; text: string }[] = [
  // オンラインのブレインストーミングの道具を比べる記事で、Excalidraw の説明。
  {
    file: "features/landing/logic/guide-online-brainstorming-tools.en.ts",
    text: "the code is open source (MIT)",
  },
];

function claimsOpenSource(line: string): boolean {
  return TERM.test(line) && !NEGATION.test(line);
}

function publicTextFiles(): string[] {
  return execFileSync("git", ["ls-files", "--", ...PUBLIC_TEXT], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(
      (file) => file !== "" && !/\.(spec|test|stories)\.tsx?$/.test(file),
    );
}

describe("外向けの文章でオープンソースと称さない", () => {
  it.each([
    "Idea Boost はオープンソースです",
    "An open-source brainstorming tool",
    "Open source and free to use",
    "OSS として公開しています",
  ])("称している「%s」を見つける", (line) => {
    expect(claimsOpenSource(line)).toBe(true);
  });

  it.each([
    "本リポジトリの内容はオープンソースではありません。",
    "公開していますが、オープンソースではなく権利を留保しています",
    "This repository is not open source.",
    "Idea Boost isn't open source.",
    "付箋を書いて投票する",
  ])("称していない「%s」は通す", (line) => {
    expect(claimsOpenSource(line)).toBe(false);
  });

  it("画面の文言・LP・メタデータ・README に、オープンソースと称する行が無い", () => {
    const files = publicTextFiles();
    expect(files).toContain("messages/ja/app.json");
    expect(files).toContain("README.md");
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          claimsOpenSource(line) &&
          !OTHER_SOFTWARE.some(
            (allowed) => allowed.file === file && line.includes(allowed.text),
          )
            ? [`${file}:${index + 1}: ${line.trim()}`]
            : [],
        ),
    );
    expect(found).toEqual([]);
  });

  it("ほかのソフトウェアの例外は、今もその行がある", () => {
    for (const allowed of OTHER_SOFTWARE) {
      expect(readFileSync(allowed.file, "utf8")).toContain(allowed.text);
    }
  });
});

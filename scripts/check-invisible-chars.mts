// 目に見えない文字が、git で管理するファイルに入っていないかを調べる（CI: check:invisible-chars）。
// 異体字セレクターなどにコードを隠す攻撃（GlassWorm）は、GitHub のレビュー画面でも見えない。
// 背景と外してよい条件は docs/development/guardrails.md。
// 正当に要る文字は、直書きせず \u 表記で書く。
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

// 異体字補助、タグ文字、異体字セレクターの連続、双方向制御文字。
// 絵文字の直後の U+FE0F のような 1 個だけの異体字セレクターは通す。
const INVISIBLE =
  /[\u{E0100}-\u{E01EF}\u{E0000}-\u{E007F}]+|[\uFE00-\uFE0F]{2,}|\p{Bidi_Control}+/gu;

// NUL を混ぜるとバイナリに見えるので、コードと文書の拡張子は NUL があっても調べる。
const TEXT_FILE =
  /\.(?:[cm]?[jt]sx?|jsonc?|ya?ml|toml|sh|py|css|html|svg|sql|md)$/i;

export type InvisibleChars = { line: number; first: string; count: number };

/** 見えない文字の並びごとに、行・最初の符号位置・文字数を返す。 */
export function findInvisibleChars(text: string): InvisibleChars[] {
  return [...text.matchAll(INVISIBLE)].map((match) => ({
    line: text.slice(0, match.index).split("\n").length,
    first: `U+${match[0].codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}`,
    count: [...match[0]].length,
  }));
}

function trackedFiles(): string[] {
  const result = spawnSync("git", ["ls-files", "-z"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    console.error(result.stderr || result.error);
    process.exit(2);
  }
  // symlink・submodule・手元で消したファイルは外す
  return result.stdout
    .split("\0")
    .filter(
      (file) => file && lstatSync(file, { throwIfNoEntry: false })?.isFile(),
    );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  for (const file of trackedFiles()) {
    const body = readFileSync(file);
    // git と同じく、先頭 8000 バイトに NUL があればバイナリとみなす
    if (!TEXT_FILE.test(file) && body.subarray(0, 8000).includes(0)) continue;
    for (const { line, first, count } of findInvisibleChars(body.toString())) {
      console.error(
        `${file}:${line}: ${first} から見えない文字が ${count} 個。消すか、要るなら \\u 表記で書く`,
      );
      process.exitCode = 1;
    }
  }
}

// PR でテスト（it・test）が正味で減っていたら止める。落ちるテストを消して通すことを防ぐ。
// 機能を外したときなどの正当な削除は、PR の commit に `Tests-removed: <理由>` の行を書けば通す。
// 使い方: node --no-warnings scripts/check-test-count.mts <比較元の ref>
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const TEST_FILES = [
  "*.spec.ts",
  "*.spec.tsx",
  "*.spec.mts",
  "*.test.ts",
  "*.test.tsx",
];

// 行頭の it( / test( と it.each( などの修飾つき。skip・todo は動くテストに数えない。
const DECLARATION = /^\s*(?:it|test)((?:\.[A-Za-z]+)*)\s*\(/;
const INACTIVE = /\.(?:skip|todo)\b/;

/** unified diff の中で、足した動くテストの数から消した数を引く。 */
export function testCountDelta(diff: string): number {
  let delta = 0;
  for (const line of diff.split("\n")) {
    const sign = line[0];
    if ((sign !== "+" && sign !== "-") || /^(?:\+\+\+|---) /.test(line))
      continue;
    const match = DECLARATION.exec(line.slice(1));
    if (!match || INACTIVE.test(match[1])) continue;
    delta += sign === "+" ? 1 : -1;
  }
  return delta;
}

/** 減った数と commit の本文から、通すかどうかと出す文を決める。 */
export function judgeTestCount(
  delta: number,
  commitMessages: string,
): { ok: boolean; message: string } {
  if (delta >= 0) return { ok: true, message: `テストの増減: ${delta}` };
  const reasons = [
    ...commitMessages.matchAll(/^Tests-removed:[ \t]*(\S.*)$/gm),
  ].map((match) => match[1].trim());
  if (reasons.length > 0)
    return {
      ok: true,
      message: `テストが ${-delta} 件減った。理由: ${reasons.join(" / ")}`,
    };
  return {
    ok: false,
    message: `テストが ${-delta} 件減った。落ちるテストを消して通していないか確かめる。正当な削除なら、commit に「Tests-removed: <理由>」の行を足す。`,
  };
}

function git(args: string[]): string {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) {
    process.stderr.write(result.stderr);
    process.exit(2);
  }
  return result.stdout;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const base = process.argv[2];
  if (!base) {
    console.error("比較元の Git ref を指定する（例: origin/develop）。");
    process.exit(2);
  }
  const diff = git([
    "diff",
    "-U0",
    "--find-renames",
    `${base}...HEAD`,
    "--",
    ...TEST_FILES,
  ]);
  const messages = git(["log", "--format=%B", `${base}..HEAD`]);
  const result = judgeTestCount(testCountDelta(diff), messages);
  if (result.ok) console.log(result.message);
  else {
    console.error(result.message);
    process.exitCode = 1;
  }
}

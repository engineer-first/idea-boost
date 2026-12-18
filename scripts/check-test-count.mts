// PR でテスト（it・test）が正味で減っていたら止める。落ちるテストを消して通すことを防ぐ。
// 機能を外したときなどの正当な削除は、PR の commit に `Tests-removed: <理由>` の行を書けば通す。
// 既にある expect の期待値だけを書き換えた PR も止める。落ちるテストの期待値を実装に合わせて通すことを防ぐ。
// 仕様を変えたときなどの正当な書き換えは、commit に `Tests-changed: <理由>` の行を書けば通す。
// 使い方: node --no-warnings scripts/check-test-count.mts <比較元の ref>
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TEST_FILES = [
  "*.spec.ts",
  "*.spec.tsx",
  "*.spec.mts",
  "*.test.ts",
  "*.test.tsx",
];

// 行頭の it( / test( と、許した修飾つき（it.each( など）。test.describe・test.step などは数えない。
// skip・todo・skipIf・runIf は動くテストに数えず、describe.skip・describe.todo は 1 件減ったと数える。
const DECLARATION =
  /^\s*(it|test|describe)((?:\.(?:each|only|concurrent|sequential|fails|for|skip|todo|skipIf|runIf))*)\s*\(/;
const INACTIVE = /\.(?:skip|todo|skipIf|runIf)\b/;

/** unified diff の中で、足した動くテストの数から消した数を引く。 */
export function testCountDelta(diff: string): number {
  let delta = 0;
  for (const line of diff.split("\n")) {
    const sign = line[0];
    if ((sign !== "+" && sign !== "-") || /^(?:\+\+\+|---) /.test(line))
      continue;
    const match = DECLARATION.exec(line.slice(1));
    if (!match) continue;
    const step = sign === "+" ? 1 : -1;
    if (match[1] === "describe") {
      if (INACTIVE.test(match[2])) delta -= step;
      continue;
    }
    if (!INACTIVE.test(match[2])) delta += step;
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

// 1 行に収まった expect(対象).matcher(期待値)。同じ hunk の中で、対象と matcher（not・resolves・rejects を含む）が
// 同じで期待値だけが違う、消した行と足した行の組を「期待値の書き換え」と数える。複数行の expect は見ない。
// 別の hunk どうしは組にしない（離れた所でテストを消し、別のテストを足しただけの PR を止めない）。
const EXPECTATION =
  /^\s*(?:await\s+)?(expect(?:\.soft)?\(.*\)(?:\.(?:not|resolves|rejects))*\.to\w+)\((.*)\);?\s*(?:\/\/.*)?$/;

/** unified diff から、同じ hunk の同じ expect で期待値だけを書き換えた所を挙げる。 */
export function rewrittenExpectations(diff: string): string[] {
  const rewrites: string[] = [];
  let file = "";
  // 対象と matcher ごとに、消した期待値と足した期待値を並べる（同じ expect が何行あってもよい）
  let removed = new Map<string, string[]>();
  let added = new Map<string, string[]>();
  const flush = () => {
    for (const [key, befores] of removed) {
      const afters = [...(added.get(key) ?? [])];
      // 消して同じ値で足し直した行（字下げだけの変更など）は書き換えでない
      const changed = befores.filter((before) => {
        const index = afters.indexOf(before);
        if (index === -1) return true;
        afters.splice(index, 1);
        return false;
      });
      changed.forEach((before, index) => {
        const after = afters[index];
        if (after !== undefined)
          rewrites.push(`${file}: ${key}: ${before} → ${after}`);
      });
    }
    removed = new Map();
    added = new Map();
  };
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ") || line.startsWith("@@")) {
      flush();
      if (line.startsWith("diff --git "))
        file = line.replace(/^diff --git a\/\S+ b\//, "");
      continue;
    }
    const sign = line[0];
    if ((sign !== "+" && sign !== "-") || /^(?:\+\+\+|---) /.test(line))
      continue;
    const match = EXPECTATION.exec(line.slice(1));
    if (!match) continue;
    const side = sign === "-" ? removed : added;
    side.set(match[1], [...(side.get(match[1]) ?? []), match[2]]);
  }
  flush();
  return rewrites;
}

/** 期待値の書き換えと commit の本文から、通すかどうかと出す文を決める。 */
export function judgeExpectationRewrites(
  rewrites: string[],
  commitMessages: string,
): { ok: boolean; message: string } {
  if (rewrites.length === 0)
    return { ok: true, message: "既存の期待値の書き換え: 0" };
  const list = rewrites
    .slice(0, 10)
    .map((rewrite) => `  ${rewrite}`)
    .join("\n");
  const reasons = [
    ...commitMessages.matchAll(/^Tests-changed:[ \t]*(\S.*)$/gm),
  ].map((match) => match[1].trim());
  if (reasons.length > 0)
    return {
      ok: true,
      message: `既存の期待値を ${rewrites.length} か所書き換えた。理由: ${reasons.join(" / ")}\n${list}`,
    };
  return {
    ok: false,
    message: `既存の期待値を ${rewrites.length} か所書き換えた。落ちるテストを実装に合わせて通していないか確かめる。仕様を変えた正当な書き換えなら、commit に「Tests-changed: <理由>」の行を足す。\n${list}`,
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
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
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
  for (const result of [
    judgeTestCount(testCountDelta(diff), messages),
    judgeExpectationRewrites(rewrittenExpectations(diff), messages),
  ]) {
    if (result.ok) console.log(result.message);
    else {
      console.error(result.message);
      process.exitCode = 1;
    }
  }
}

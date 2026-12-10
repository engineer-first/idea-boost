// 便の前の browser（Deploy の gate と並ぶ）の結果を読み、揺れと本物を分け、落ちたときに原因の PR の候補を出す。
// 1回目に落ちたテストのファイルだけをやり直し、2回とも落ちたテストを本物、どちらかで通ったテストを揺れとする。
// 使い方（browser.yml・deploy.yml から呼ぶ）:
//   node scripts/browser-train-report.mts failed-files <1回目.json>
//   node scripts/browser-train-report.mts classify <1回目.json> [やり直し.json]   本物があれば exit 1
//   node scripts/browser-train-report.mts culprits <前の便の ref> <対象 SHA> <落ちた spec...>   対象 SHA を checkout して回す
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  affectsEverything,
  relatedBrowserSpecDistances,
  relatedBrowserSpecs,
} from "./browser-related.mts";

/** Vitest の json reporter の出力のうち、ここで読む部分。 */
export type BrowserReport = {
  testResults: {
    name: string;
    status: string;
    assertionResults: { fullName: string; status: string }[];
  }[];
};
export type BrowserFailure = { file: string; test: string };
export type Classified = { real: BrowserFailure[]; flaky: BrowserFailure[] };

const relative = (name: string) => name.replace(/^.*?(?=tests\/browser\/)/, "");
const key = (f: BrowserFailure) => `${f.file}\u0000${f.test}`;
const byKey = (a: BrowserFailure, b: BrowserFailure) =>
  key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;

function results(report: BrowserReport | undefined) {
  const map = new Map<string, string>();
  for (const file of report?.testResults ?? [])
    for (const t of file.assertionResults)
      map.set(key({ file: relative(file.name), test: t.fullName }), t.status);
  return map;
}

/** 落ちたテストのあるファイル（やり直しに渡す）。 */
export function failedFiles(report: BrowserReport): string[] {
  return report.testResults
    .filter(
      (f) =>
        f.status === "failed" ||
        f.assertionResults.some((t) => t.status === "failed"),
    )
    .map((f) => relative(f.name))
    .sort();
}

/** 2回とも落ちたテストを本物、どちらかで落ちてもう一方で通ったテストを揺れにする。 */
export function classifyBrowserRuns(
  first: BrowserReport,
  rerun: BrowserReport | undefined,
): Classified {
  const a = results(first);
  const b = results(rerun);
  const real: BrowserFailure[] = [];
  const flaky: BrowserFailure[] = [];
  for (const [k, status] of a) {
    const [file = "", test = ""] = k.split("\u0000");
    const again = b.get(k);
    if (status === "failed") {
      (again === "passed" ? flaky : real).push({ file, test });
    } else if (status === "passed" && again === "failed") {
      flaky.push({ file, test });
    }
  }
  return { real: real.sort(byKey), flaky: flaky.sort(byKey) };
}

export type Commit = { sha: string; subject: string; files: string[] };
export type Culprit = {
  sha: string;
  subject: string;
  pr?: number;
  specs: string[];
  /** 変更したファイルから、落ちた spec が開く stories（か spec 自身）までの import の段数の最小 */
  distance: number;
  /** どの画面にも効く変更（依存・全体の CSS など）だけで当たった */
  broad: boolean;
};

/**
 * 落ちた spec の画面に触れた commit を、近い順（import の段数が小さい順）に返す。
 * 画面を名指しで変えずに全体に効く変更だけで当たった commit は最後に回す。
 */
export function culpritCommits(
  commits: readonly Commit[],
  failedSpecs: readonly string[],
  files: readonly string[],
  read: (path: string) => string,
): Culprit[] {
  const found = commits.flatMap((c, order) => {
    const specs = relatedBrowserSpecs(c.files, files, read).filter((s) =>
      failedSpecs.includes(s),
    );
    if (specs.length === 0) return [];
    const narrow = relatedBrowserSpecDistances(
      c.files.filter((f) => !affectsEverything(f)),
      files,
      read,
    );
    const distances = failedSpecs.flatMap((s) => narrow.get(s) ?? []);
    const pr = Number(c.subject.match(/\(#(\d+)\)\s*$/)?.[1]);
    return [
      {
        order,
        culprit: {
          sha: c.sha,
          subject: c.subject,
          ...(Number.isInteger(pr) && pr > 0 ? { pr } : {}),
          specs,
          distance: distances.length > 0 ? Math.min(...distances) : 0,
          broad: distances.length === 0,
        },
      },
    ];
  });
  const rank = ({ culprit }: (typeof found)[number]) =>
    culprit.broad ? Number.POSITIVE_INFINITY : culprit.distance;
  return found
    .sort((a, b) => rank(a) - rank(b) || a.order - b.order)
    .map(({ culprit }) => culprit);
}

const readJson = (path: string | undefined) =>
  path && existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as BrowserReport)
    : undefined;

const lines = (failures: BrowserFailure[]) =>
  failures.map((f) => `- ${f.file} > ${f.test}`).join("\n") || "- なし";

function git(args: string[]): string {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function main(args: string[]): number {
  const [command, ...rest] = args;
  if (command === "failed-files") {
    const report = readJson(rest[0]);
    if (report) console.log(failedFiles(report).join("\n"));
    return 0;
  }
  if (command === "classify") {
    const first = readJson(rest[0]);
    if (!first) {
      console.log(
        "結果の JSON が無い（Storybook の build か Chromium の起動で落ちた）。ログを読む",
      );
      return 1;
    }
    const classified = classifyBrowserRuns(first, readJson(rest[1]));
    mkdirSync("test-results", { recursive: true });
    writeFileSync(
      "test-results/browser-classified.json",
      `${JSON.stringify(classified, null, 2)}\n`,
    );
    console.log(
      `### 本物（やり直しでも落ちた）\n${lines(classified.real)}\n\n### 揺れ（やり直しで通った）\n${lines(classified.flaky)}`,
    );
    return classified.real.length > 0 ? 1 : 0;
  }
  if (command === "culprits") {
    const [base, target, ...specs] = rest;
    if (!base || !target) throw new Error("前の便の ref と対象 SHA を渡す");
    const commits = git([
      "log",
      "--format=%x00%h%x09%s",
      "--name-only",
      `${base}..${target}`,
    ])
      .split("\0")
      .filter((block) => block.trim())
      .map((block) => {
        const [head = "", ...paths] = block.split("\n");
        const [sha = "", subject = ""] = head.split("\t");
        return { sha, subject, files: paths.filter(Boolean) };
      });
    // 対象 SHA を checkout した作業ツリーで読む（deploy.yml の browser-report）。
    const files = git(["ls-files"])
      .split("\n")
      .filter((f) => f && existsSync(f));
    const read = (path: string) => readFileSync(path, "utf8");
    const culprits = culpritCommits(commits, specs, files, read);
    console.log(
      culprits.length === 0
        ? "- 落ちた spec の画面に触れた commit は見つからない（テスト自身の揺れか、import でたどれない変更）"
        : culprits
            .map(
              (c) =>
                `- ${c.sha} ${c.subject}（${c.broad ? "全体に効く変更" : `import ${c.distance} 段`}）：${c.specs.join("、")}`,
            )
            .join("\n"),
    );
    return 0;
  }
  throw new Error(`知らないコマンド: ${command}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  process.exitCode = main(process.argv.slice(2));

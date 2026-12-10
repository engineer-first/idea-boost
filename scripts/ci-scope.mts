// PR の変更ファイルから、重い検査（unit・build・worker テスト・smoke）を回すかを決める。
// 判定できない場所の変更は全部回す（取りこぼしより待ち時間の増加を選ぶ）。
// smoke（ビルドした Worker を起動して入口が 200 か）は、Worker の中身が変わり得る PR で回す。
// unit・build を省くのは docs/ の文書だけの PR（docs/site はテストが読むので除く）。lint は常に回す。
// browser は PR で回さず、本番の便の前の Deploy で回す（ADR 0050）。
// 使い方: git diff --name-only <base> HEAD | node scripts/ci-scope.mts
//         結果は GITHUB_OUTPUT（無ければ標準出力）へ unit=・build=・workers=・smoke=true/false で書く。
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type CiScope = {
  unit: boolean;
  build: boolean;
  workers: boolean;
  smoke: boolean;
};

type Rule = { pattern: RegExp } & CiScope;

const yes = { unit: true, build: true };

// 上から順に最初に当たった規則を使う。
const rules: Rule[] = [
  // 文書だけ。テストもビルドも読まない（docs/site は docs-site-links.spec が読む）。
  {
    pattern: /^docs\/(?!site\/)/,
    unit: false,
    build: false,
    workers: false,
    smoke: false,
  },
  // 画面のコード。
  {
    pattern:
      /^(app|features|components|public|tests\/browser|\.storybook)\/|^(vitest\.browser\.config\.mts|next\.config\.ts|postcss\.config\.mjs|components\.json|instrumentation-client\.ts|DESIGN\.md)$/,
    ...yes,
    workers: false,
    smoke: true,
  },
  // D1 の図を作る scripts と、実アプリを起動する検証用の scripts。
  {
    pattern:
      /^scripts\/(build-(d1-schema|room-do-schema|dependency-diagrams)\.mts|verification-[^/]+\.mts)$/,
    ...yes,
    workers: true,
    smoke: false,
  },
  { pattern: /^\.tbls\//, ...yes, workers: false, smoke: false },
  // Worker / RoomDO / Preview / 検証用 worker のテストが読むもの。
  {
    pattern:
      /^(workers|scripts)\/|^(\.github\/workflows\/ci\.yml|wrangler[^/]*\.jsonc|vitest\.(workers|preview|verification)\.config\.mts)$/,
    ...yes,
    workers: true,
    smoke: true,
  },
  // 画面と worker の両方が読むもの、依存・ツールの版。
  {
    pattern:
      /^(contracts|lib)\/|^(package\.json|package-lock\.json|tsconfig\.json|mise\.toml)$/,
    ...yes,
    workers: true,
    smoke: true,
  },
  // エージェント指示・CI 設定・lint 規則・ルートの文書。worker と smoke の結果は変えないが、
  // .claude/hooks と .github/scripts の spec、DESIGN.md などを unit が読むので unit・build は回す。
  {
    pattern:
      /^(docs|\.agents|\.claude|\.codex|\.github|rules|\.tbls|\.release-history)\/|\.md$|^(renovate\.json|opencode\.json|biome\.json|sgconfig\.yml|vitest\.config\.mts|vitest\.setup\.ts)$/,
    ...yes,
    workers: false,
    smoke: false,
  },
];

export function ciScope(files: readonly string[]): CiScope {
  const all: CiScope = { unit: true, build: true, workers: true, smoke: true };
  if (files.length === 0) return all;
  const scope: CiScope = {
    unit: false,
    build: false,
    workers: false,
    smoke: false,
  };
  for (const file of files) {
    const rule = rules.find(({ pattern }) => pattern.test(file)) ?? all;
    for (const key of Object.keys(scope) as (keyof CiScope)[])
      scope[key] ||= rule[key];
  }
  return scope;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const files = readFileSync(0, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const scope = ciScope(files);
  const output = `unit=${scope.unit}\nbuild=${scope.build}\nworkers=${scope.workers}\nsmoke=${scope.smoke}\n`;
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}

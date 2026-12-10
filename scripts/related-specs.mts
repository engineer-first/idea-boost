// 変更したファイルに関係するテストを、import を逆にたどって選ぶ。
// vitest related は全テストを変換してから選ぶので、1 ファイルでも十数秒かかる。
// hooks（Stop・pre-push）で毎回回すため、文字列の import だけを見る速い近似にする。
// 取りこぼしは CI の全件実行が拾う。多めに選ぶ方向の誤りは許す。
// 使い方: node scripts/related-specs.mts <変更したファイル...>（1 行に 1 つ出力）
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { fileURLToPath } from "node:url";

const SPEC_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const RESOLVE_SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  "/index.ts",
  "/index.tsx",
];
// 相対パスか @/ で始まる文字列は、import・vi.mock・動的 import のどれでも依存とみなす
const PATH_LITERAL = /["'`]((?:\.{1,2}|@)\/[^"'`\s]+)["'`]/g;

function resolveSpecifier(
  from: string,
  specifier: string,
  sources: ReadonlyMap<string, string>,
): string[] {
  const base = specifier.startsWith("@/")
    ? posix.normalize(specifier.slice(2))
    : posix.join(posix.dirname(from), specifier);
  const found = RESOLVE_SUFFIXES.map((suffix) => base + suffix).filter((path) =>
    sources.has(path),
  );
  // CSS・JSON など読み込まないファイルへの依存も、そのままのパスで覚える
  return found.length > 0 ? found : [base];
}

function siblingSpecs(path: string): string[] {
  const stem = path.replace(/\.[^./]+$/, "");
  return ["spec.ts", "spec.tsx", "test.ts", "test.tsx"].map(
    (suffix) => `${stem}.${suffix}`,
  );
}

function namesPath(source: string, path: string): boolean {
  if (source.includes(path)) return true;
  const dir = posix.dirname(path);
  if (dir === ".") return false;
  return ['"', "'", "`"].some(
    (quote) =>
      source.includes(`${quote}${dir}${quote}`) ||
      source.includes(`${quote}${dir}/${quote}`),
  );
}

export function findRelatedSpecs(
  changed: readonly string[],
  sources: ReadonlyMap<string, string>,
): string[] {
  const importers = new Map<string, string[]>();
  for (const [file, source] of sources) {
    for (const match of source.matchAll(PATH_LITERAL)) {
      for (const target of resolveSpecifier(file, match[1] ?? "", sources)) {
        const list = importers.get(target) ?? [];
        list.push(file);
        importers.set(target, list);
      }
    }
  }

  const specs = new Set<string>();
  const seen = new Set<string>();
  const queue = [...changed];
  for (const path of changed) {
    for (const sibling of siblingSpecs(path)) {
      if (sources.has(sibling)) specs.add(sibling);
    }
  }
  // シェルや設定のように import されないファイルは、テストがリポジトリの根からのパスで
  // 名指しする（join(process.cwd(), ".githooks") など）。その文字列を含むテストも選ぶ
  for (const [file, source] of sources) {
    if (!SPEC_FILE.test(file)) continue;
    if (changed.some((path) => namesPath(source, path))) specs.add(file);
  }
  while (queue.length > 0) {
    const path = queue.shift() ?? "";
    if (seen.has(path)) continue;
    seen.add(path);
    if (SPEC_FILE.test(path) && sources.has(path)) specs.add(path);
    for (const importer of importers.get(path) ?? []) queue.push(importer);
  }
  return [...specs].sort();
}

function readRepoSources(root: string): Map<string, string> {
  const listed = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const sources = new Map<string, string>();
  for (const path of listed.split("\0")) {
    if (!SOURCE_FILE.test(path) || path.startsWith("node_modules/")) continue;
    try {
      sources.set(path, readFileSync(`${root}/${path}`, "utf8"));
    } catch {
      // 消したファイルは読めない。依存の元としては数えない
    }
  }
  return sources;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const changed = process.argv.slice(2).filter((arg) => arg !== "--");
  for (const spec of findRelatedSpecs(changed, readRepoSources(root))) {
    console.log(spec);
  }
}

// 変更したファイルに関係する browser の spec（tests/browser）だけを、手元で Storybook を build して回す。
// PR の CI でも必須チェック test の中で同じ選び方で回す（ADR 0051）。手元では push の前に回し、
// スマホ幅も含めて確かめる。
// 使い方: npm run test:browser:related              （origin/develop からの差分と、未 commit の変更）
//         npm run test:browser:related -- --list    （選んだ spec を出すだけ）
//         npm run test:browser:related -- --base <ref>
//         node scripts/browser-related.mts --paths --base <sha>   （CI 用。spec のパスだけを1行ずつ出す）
// 選び方: 変更したファイルから import を逆にたどり、それを使う stories の id を開く spec と、
// spec 自身・spec が import するファイルを選ぶ。Storybook の設定・全体の CSS・依存の変更は全部を回す。
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";

const SPEC = /^tests\/browser\/.+\.spec\.ts$/;
const STORIES = /\.stories\.tsx?$/;
// どの画面にも効く変更。import をたどれないので全部回す。
const EVERYTHING =
  /^(\.storybook\/|app\/globals\.css$|package(-lock)?\.json$|mise\.toml$|vitest\.browser\.config\.mts$|postcss\.config\.mjs$|next\.config\.ts$|DESIGN\.md$)/;

/** どの画面にも効く変更か（Storybook の設定・全体の CSS・依存など）。 */
export const affectsEverything = (file: string) => EVERYTHING.test(file);
const IMPORT =
  /(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
const EXTENSIONS = ["", ".ts", ".tsx", ".mts", "/index.ts", "/index.tsx"];

/** Storybook が title から作る id の頭（`Home/HomeView` → `home-homeview`）。 */
export function storyIdPrefix(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function resolveImport(
  from: string,
  specifier: string,
  known: Set<string>,
): string | undefined {
  let base: string;
  if (specifier.startsWith("@/")) base = specifier.slice(2);
  else if (specifier.startsWith(".")) base = join(dirname(from), specifier);
  else return undefined;
  base = normalize(base);
  return EXTENSIONS.map((ext) => base + ext).find((path) => known.has(path));
}

/**
 * 変更したファイル（changed）に関係する browser の spec を、名前順で返す。
 * files はリポジトリのファイル一覧、read はその中身を返す。
 */
export function relatedBrowserSpecs(
  changed: readonly string[],
  files: readonly string[],
  read: (path: string) => string,
): string[] {
  return [...relatedBrowserSpecDistances(changed, files, read).keys()].sort();
}

/**
 * 関係する spec と、変更したファイルからの import の段数（近いほど小さい）。
 * spec が開く stories か spec 自身までの段数。全体に効く変更は全部の spec を段数 0 で返す。
 */
export function relatedBrowserSpecDistances(
  changed: readonly string[],
  files: readonly string[],
  read: (path: string) => string,
): Map<string, number> {
  const specs = files.filter((f) => SPEC.test(f)).sort();
  if (changed.some((f) => EVERYTHING.test(f)))
    return new Map(specs.map((spec) => [spec, 0]));

  const known = new Set(files);
  // import された側 → import する側
  const importers = new Map<string, string[]>();
  for (const file of files) {
    if (!/\.(ts|tsx|mts)$/.test(file)) continue;
    for (const match of read(file).matchAll(IMPORT)) {
      const target = resolveImport(
        file,
        match[1] ?? match[2] ?? match[3] ?? "",
        known,
      );
      if (!target) continue;
      importers.set(target, [...(importers.get(target) ?? []), file]);
    }
  }

  const depth = new Map<string, number>(changed.map((f) => [f, 0]));
  const queue = [...changed];
  for (let file = queue.shift(); file; file = queue.shift())
    for (const importer of importers.get(file) ?? [])
      if (!depth.has(importer)) {
        depth.set(importer, (depth.get(file) ?? 0) + 1);
        queue.push(importer);
      }

  const storyIds = [...depth]
    // 消したファイルも changed に入る（commit の差分）。今あるファイルだけを読む。
    .filter(([f]) => STORIES.test(f) && known.has(f))
    .flatMap(([f, d]) => {
      const title = read(f).match(/title:\s*["']([^"']+)["']/)?.[1];
      return title ? [{ id: `id=${storyIdPrefix(title)}--`, d }] : [];
    });
  const result = new Map<string, number>();
  for (const spec of specs) {
    const own = depth.get(spec);
    const viaStories = storyIds
      .filter(({ id }) => read(spec).includes(id))
      .map(({ d }) => d);
    const all = [...(own === undefined ? [] : [own]), ...viaStories];
    if (all.length > 0) result.set(spec, Math.min(...all));
  }
  return result;
}

function git(args: string[]): string[] {
  return execFileSync("git", args, { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

// `python3 -m http.server` の既定（HTTP/1.0）は応答のたびに接続を閉じ、広い範囲を回すと手元の Mac の
// 一時ポートを使い切る（#2296）。接続を使い回す --protocol は Python 3.11 からで、macOS に付く 3.9 には無い。
const SERVER = `
import functools, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
SimpleHTTPRequestHandler.protocol_version = "HTTP/1.1"
handler = functools.partial(SimpleHTTPRequestHandler, directory=sys.argv[1])
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2])), handler).serve_forever()
`;

/** build した Storybook を 127.0.0.1 で配信する。止めるのは呼び出し側。 */
export function serveStatic(directory: string, port: number): ChildProcess {
  return spawn("python3", ["-c", SERVER, directory, `${port}`], {
    stdio: "ignore",
  });
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const baseIndex = args.indexOf("--base");
  const base = baseIndex >= 0 ? args[baseIndex + 1] : "origin/develop";
  if (!base) throw new Error("--base の後に比べる ref を書いてください");
  const changed = [
    ...new Set([
      ...git(["diff", "--name-only", "--no-renames", `${base}...HEAD`]),
      ...git(["diff", "--name-only", "--no-renames", "HEAD"]),
      ...git(["ls-files", "--others", "--exclude-standard"]),
    ]),
  ];
  const files = git([
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
  ]).filter((f) => existsSync(f));
  const specs = relatedBrowserSpecs(changed, files, (path) =>
    existsSync(path) ? readFileSync(path, "utf8") : "",
  );
  if (args.includes("--paths")) {
    if (specs.length > 0) console.log(specs.join("\n"));
    return 0;
  }
  if (specs.length === 0) {
    console.log(`${base} からの変更に関係する browser の spec はありません。`);
    return 0;
  }
  console.log(`回す spec（${specs.length}）:\n${specs.join("\n")}`);
  if (args.includes("--list")) return 0;

  execFileSync("npm", ["run", "build-storybook"], { stdio: "inherit" });
  const server = serveStatic("storybook-static", 6006);
  try {
    // 便の前と同じく、スマホ幅も含めて回す。
    const test = spawn(
      "npx",
      ["vitest", "run", "--config", "vitest.browser.config.mts", ...specs],
      { stdio: "inherit", env: { ...process.env, BROWSER_MOBILE: "1" } },
    );
    return await new Promise<number>((resolve) =>
      test.on("exit", (code) => resolve(code ?? 1)),
    );
  } finally {
    server.kill();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  process.exitCode = await main();

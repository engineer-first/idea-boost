import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "yaml";

function entries(path: string): string[] {
  return existsSync(path) ? readdirSync(path).sort() : [];
}

function markdownFiles(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const child = join(path, entry.name);
    if (entry.isDirectory()) return markdownFiles(child);
    return entry.isFile() && entry.name.endsWith(".md") ? [child] : [];
  });
}

/** 共有スキルの配布構造を検査する。実行環境での探索・hook発火は別途確認する。 */
export function checkAgentHarness(root: string): string[] {
  const errors: string[] = [];
  function checkLink(path: string, target: string): void {
    const fullPath = join(root, path);
    try {
      if (
        lstatSync(fullPath).isSymbolicLink() &&
        readlinkSync(fullPath) === target &&
        existsSync(fullPath)
      )
        return;
    } catch {
      // 欠落とリンク切れを同じ修復案内にする。
    }
    errors.push(`${path}: ${target} への相対symlinkが必要です`);
  }

  checkLink("CLAUDE.md", "AGENTS.md");
  for (const name of SHADOWING_INSTRUCTION_FILES) {
    if (existsSync(join(root, name)))
      errors.push(
        `${name}: AGENTS.md より先に読まれ、AGENTS.md が読まれなくなる agent がある。置かない`,
      );
  }
  // 指示書が指す npm script・パス・リンクが今も在るかを確かめる（古い記述を残さない）。
  const docs = new Set<string>([join(root, "AGENTS.md")]);
  for (const dir of ["docs/loop", ".claude/agents"]) {
    if (existsSync(join(root, dir)))
      for (const file of markdownFiles(join(root, dir))) docs.add(file);
  }
  const skillsRoot = join(root, ".agents/skills");
  const names = entries(skillsRoot);
  if (names.length === 0) errors.push(".agents/skills: 共有スキルがありません");
  for (const name of names) {
    const skillRoot = join(skillsRoot, name);
    const skillPath = join(skillRoot, "SKILL.md");
    if (!lstatSync(skillRoot).isDirectory()) {
      errors.push(
        `.agents/skills/${name}: 正本は実体のディレクトリにしてください`,
      );
      continue;
    }
    try {
      const text = readFileSync(skillPath, "utf8");
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
      const metadata = frontmatter ? parse(frontmatter[1]) : null;
      if (
        !metadata ||
        metadata.name !== name ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ||
        typeof metadata.description !== "string" ||
        !metadata.description.trim()
      )
        throw new Error("name と description が必要です");
    } catch {
      errors.push(
        `.agents/skills/${name}/SKILL.md: frontmatterのnameをディレクトリ名と揃え、descriptionを記入してください`,
      );
    }
    checkLink(`.claude/skills/${name}`, `../../.agents/skills/${name}`);

    for (const file of markdownFiles(skillRoot)) docs.add(file);
  }

  for (const name of entries(join(root, ".claude/skills"))) {
    if (!names.includes(name))
      errors.push(`.claude/skills/${name}: 共有の正本がありません`);
  }
  const scripts = npmScripts(root);
  for (const file of [...docs].sort()) {
    if (existsSync(file)) errors.push(...checkDoc(root, file, scripts));
  }
  return errors;
}

/** ルートに置くと AGENTS.md の代わりに読まれる指示ファイル。 */
const SHADOWING_INSTRUCTION_FILES = [".hermes.md", "AGENTS.override.md"];

/** リポジトリのパスとして確かめる、トップの場所。 */
const REPO_PATH =
  /^(?:\.\/)?(?:scripts|docs|\.github|\.claude|\.agents|\.githooks|workers|features|lib|app|contracts|components|tests|rules|messages|public)\/[^\s]+$/;

function gitIgnored(root: string, paths: string[]): Set<string> {
  if (paths.length === 0) return new Set();
  const result = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], {
    cwd: root,
    input: paths.join("\n"),
    encoding: "utf8",
  });
  return new Set(result.stdout.split("\n").filter(Boolean));
}

function npmScripts(root: string): Set<string> {
  try {
    const manifest = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8"),
    );
    return new Set(Object.keys(manifest.scripts ?? {}));
  } catch {
    return new Set();
  }
}

function checkDoc(root: string, file: string, scripts: Set<string>): string[] {
  const errors: string[] = [];
  const name = relative(root, file);
  const text = readFileSync(file, "utf8").replace(
    /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,
    "",
  );
  // npm script はコード例の中も確かめる（手順として写されるため）。
  for (const match of text.matchAll(
    /\bnpm run(?:\s+-{1,2}[\w-]+)*\s+([\w:-]+(?:\.[\w-]+)*)/g,
  )) {
    if (!scripts.has(match[1]))
      errors.push(`${name}: npm run ${match[1]} が package.json にありません`);
  }
  // パスとリンクは本文だけ。コード例は架空の例を含むので見ない。
  const prose = text.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\s*$/gm, "");
  const missing: string[] = [];
  for (const match of prose.matchAll(/`([^`\n]+)`/g)) {
    const path = match[1].replace(/(?::\d+(?:-\d+)?|#.*)$/, "");
    if (!REPO_PATH.test(path) || /[<>*{}…]/.test(path)) continue;
    if (!existsSync(join(root, path))) missing.push(path);
  }
  // git が無視する手元の生成物（workers/.dev.vars など）は、無くても止めない。
  const ignored = gitIgnored(root, missing);
  for (const path of missing) {
    if (!ignored.has(path)) errors.push(`${name}: ${path} がありません`);
  }
  // コード例を除き、本文のinline Markdownリンクのファイル存在を検査する。
  // 外部URL・アンカー・reference形式のリンクの解決までは保証しない。
  for (const match of prose
    .replace(/`[^`\n]*`/g, "")
    .matchAll(/\[[^\]]*\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g)) {
    const target = match[1].replace(/^<|>$/g, "");
    if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) continue;
    const path = target.split("#")[0];
    if (path && !existsSync(resolve(dirname(file), path)))
      errors.push(`${name}: リンク先 ${target} がありません`);
  }
  return errors;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const errors = checkAgentHarness(
    resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  );
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exitCode = 1;
  else console.log("共有スキルの正本・symlink・frontmatter・指示書の参照: OK");
}

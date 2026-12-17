// 柵（hook・git hooks・CI の検査・検査の設定）を変えた PR が、柵の台帳も変えているかを確かめる。
// 背景の書かれていない柵が足され続けて、無駄にきつくなるのを防ぐ（台帳の「柵の台帳を見張る」の行）。
// 台帳に影響しない直しは、PR の commit に `Guardrail-ledger: <理由>` の行を書けば通す。
// 使い方: node --no-warnings scripts/check-guardrail-ledger.mts <比較元の ref>
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LEDGER = "docs/development/guardrails.md";

const GUARDRAIL = [
  /^\.claude\/settings\.json$/,
  /^\.claude\/hooks\/[^/]+\.sh$/,
  /^\.githooks\//,
  /^\.github\/workflows\/[^/]+\.ya?ml$/,
  /^scripts\/verify-changes\.sh$/,
  /^scripts\/check-[^/]+\.(?:mts|mjs|sh)$/,
  /^docs\/adr\/check\.mjs$/,
  /^\.gitleaks\.toml$/,
  /^sgconfig\.yml$/,
  /^rules\/ast-grep\//,
];

// action の版の差し替え（Renovate）とコメントだけの変更は、柵の中身を変えない
const PIN_ONLY = /^\s*(?:-\s+)?uses:\s|^\s*#|^\s*$/;

function workflowChangesSubstance(diff: string): boolean {
  return diff
    .split("\n")
    .filter((line) => /^[+-]/.test(line) && !/^(?:\+\+\+|---) /.test(line))
    .some((line) => !PIN_ONLY.test(line.slice(1)));
}

/** 変えたファイルのうち、柵に当たるものを返す。workflow は差分を見て版の差し替えだけなら外す。 */
export function guardrailFiles(
  files: string[],
  workflowDiffs: Record<string, string>,
): string[] {
  return files.filter((file) => {
    if (!GUARDRAIL.some((pattern) => pattern.test(file))) return false;
    if (!file.startsWith(".github/workflows/")) return true;
    const diff = workflowDiffs[file];
    return diff === undefined || workflowChangesSubstance(diff);
  });
}

/** 柵を変えたのに台帳を変えていなければ止める。 */
export function judgeGuardrailLedger(
  guardrails: string[],
  changed: string[],
  commitMessages: string,
): { ok: boolean; message: string } {
  if (guardrails.length === 0) return { ok: true, message: "柵の変更なし" };
  if (changed.includes(LEDGER))
    return { ok: true, message: "柵と台帳を両方変えている" };
  const reasons = [
    ...commitMessages.matchAll(/^Guardrail-ledger:[ \t]*(\S.*)$/gm),
  ].map((match) => match[1].trim());
  if (reasons.length > 0)
    return {
      ok: true,
      message: `台帳は変えない。理由: ${reasons.join(" / ")}`,
    };
  return {
    ok: false,
    message: `柵を変えた（${guardrails.join(", ")}）のに ${LEDGER} を変えていない。止めるもの・背景・外してよい条件を台帳に書く。台帳に影響しない直しなら、commit に「Guardrail-ledger: <理由>」の行を足す。`,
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
  const changed = git([
    "-c",
    "core.quotepath=off",
    "diff",
    "--name-only",
    `${base}...HEAD`,
  ])
    .split("\n")
    .filter(Boolean);
  const workflowDiffs = Object.fromEntries(
    changed
      .filter((file) => file.startsWith(".github/workflows/"))
      .map((file) => [
        file,
        git(["diff", "-U0", `${base}...HEAD`, "--", file]),
      ]),
  );
  const messages = git(["log", "--format=%B", `${base}..HEAD`]);
  const result = judgeGuardrailLedger(
    guardrailFiles(changed, workflowDiffs),
    changed,
    messages,
  );
  if (result.ok) console.log(result.message);
  else {
    console.error(result.message);
    process.exitCode = 1;
  }
}

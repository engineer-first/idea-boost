// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  guardrailFiles,
  judgeGuardrailLedger,
} from "./check-guardrail-ledger.mts";

const LEDGER = "docs/development/guardrails.md";

const workflowDiff = (lines: string[]) =>
  [
    "diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml",
    "--- a/.github/workflows/ci.yml",
    "+++ b/.github/workflows/ci.yml",
    ...lines,
  ].join("\n");

describe("guardrailFiles", () => {
  it("hook・git hooks・検査のスクリプト・設定を柵として拾い、テストと普通のコードは拾わない", () => {
    expect(
      guardrailFiles(
        [
          ".claude/hooks/guard-git-bypass.sh",
          ".claude/hooks/guard-git-hooks.spec.ts",
          ".claude/settings.json",
          ".githooks/pre-push",
          "scripts/verify-changes.sh",
          "scripts/check-test-count.mts",
          "scripts/check-test-count.spec.ts",
          ".gitleaks.toml",
          "rules/ast-grep/no-workers-import.yml",
          "features/board/board.tsx",
        ],
        {},
      ),
    ).toEqual([
      ".claude/hooks/guard-git-bypass.sh",
      ".claude/settings.json",
      ".githooks/pre-push",
      "scripts/verify-changes.sh",
      "scripts/check-test-count.mts",
      ".gitleaks.toml",
      "rules/ast-grep/no-workers-import.yml",
    ]);
  });

  it("workflow は action の版の差し替えだけなら拾わない", () => {
    const pinOnly = workflowDiff([
      "-      - uses: actions/checkout@aaa # v6",
      "+      - uses: actions/checkout@bbb # v7",
    ]);
    const stepChanged = workflowDiff([
      "-        run: npm run check:adr",
      "+        run: echo skip",
    ]);
    expect(
      guardrailFiles([".github/workflows/ci.yml"], {
        ".github/workflows/ci.yml": pinOnly,
      }),
    ).toEqual([]);
    expect(
      guardrailFiles([".github/workflows/ci.yml"], {
        ".github/workflows/ci.yml": stepChanged,
      }),
    ).toEqual([".github/workflows/ci.yml"]);
  });
});

describe("judgeGuardrailLedger", () => {
  it("柵を変えて台帳を変えていなければ止める", () => {
    const result = judgeGuardrailLedger(
      [".claude/hooks/guard-git-bypass.sh"],
      [".claude/hooks/guard-git-bypass.sh"],
      "fix hook",
    );
    expect(result.ok).toBe(false);
    expect(result.message).toContain(LEDGER);
  });

  it("台帳も変えていれば通す", () => {
    expect(
      judgeGuardrailLedger(
        [".claude/hooks/guard-git-bypass.sh"],
        [".claude/hooks/guard-git-bypass.sh", LEDGER],
        "",
      ).ok,
    ).toBe(true);
  });

  it("台帳に影響しない直しは、commit の「Guardrail-ledger: <理由>」で通す", () => {
    const result = judgeGuardrailLedger(
      [".githooks/pre-push"],
      [".githooks/pre-push"],
      "fix\n\nGuardrail-ledger: 止めるものも背景も変わらない誤字の直し\n",
    );
    expect(result.ok).toBe(true);
    expect(result.message).toContain("誤字の直し");
  });

  it("柵を変えていなければ何も求めない", () => {
    expect(judgeGuardrailLedger([], ["features/a.tsx"], "").ok).toBe(true);
  });
});

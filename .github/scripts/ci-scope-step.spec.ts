// @vitest-environment node
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = { id?: string; name?: string; run?: string; shell?: string };
type Workflow = { jobs: Record<string, { steps: Step[] }> };

const root = new URL("../..", import.meta.url).pathname;

function step(file: string, job: string, id: string): Step {
  const wf = parse(
    readFileSync(new URL(`../workflows/${file}`, import.meta.url), "utf8"),
  ) as Workflow;
  const found = wf.jobs[job]?.steps.find((s) => s.id === id);
  if (!found?.run) throw new Error(`${file} ${job}.${id} が無い`);
  return found;
}

// GitHub Actions が Linux で使うシェル。shell を書かないと pipefail が付かない。
function shellArgs(shell: string | undefined): string[] {
  if (shell === undefined) return ["-e"];
  if (shell === "bash") return ["--noprofile", "--norc", "-eo", "pipefail"];
  throw new Error(`想定していない shell: ${shell}`);
}

/** 指定のコマンドだけ差し替えて、ステップの run を GitHub Actions と同じシェルで動かす */
function runStep(s: Step, stubs: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "ci-scope-step-"));
  for (const [name, body] of Object.entries(stubs)) {
    const path = join(dir, name);
    writeFileSync(path, `#!/bin/sh\n${body}\n`);
    chmodSync(path, 0o755);
  }
  const output = join(dir, "github_output");
  writeFileSync(output, "");
  const script = join(dir, "step.sh");
  writeFileSync(script, s.run ?? "");
  const result = spawnSync("bash", [...shellArgs(s.shell), script], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      EVENT: "pull_request",
      BASE_SHA: "HEAD",
      GITHUB_OUTPUT: output,
    },
  });
  return { status: result.status, output: readFileSync(output, "utf8") };
}

const workerScope = step("ci.yml", "workers", "scope");
const unitScope = step("ci.yml", "unit", "scope");
const buildScope = step("ci.yml", "build", "scope");
const layoutScope = step("ci.yml", "layout", "scope");
const smokeScope = step("ci.yml", "smoke", "scope");

describe("検査範囲の判定が落ちたら、検査を省かずチェックを失敗させる", () => {
  it("worker：変更ファイルの一覧が取れなければ、ステップが失敗する", () => {
    const r = runStep(workerScope, { git: "echo docs/README.md; exit 1" });
    expect(r.status).not.toBe(0);
  });

  it("smoke：判定スクリプトが落ちたら、ステップが失敗する（smoke=false で省かない）", () => {
    const r = runStep(smokeScope, { node: "exit 1" });
    expect(r.status).not.toBe(0);
    expect(r.output).not.toContain("smoke=false");
  });

  it("smoke：変更ファイルの一覧が取れなければ、ステップが失敗する", () => {
    const r = runStep(smokeScope, { git: "echo docs/README.md; exit 1" });
    expect(r.status).not.toBe(0);
  });

  it("smoke：判定が true/false 以外を返したら、ステップが失敗する", () => {
    const r = runStep(smokeScope, { node: "echo unexpected" });
    expect(r.status).not.toBe(0);
    expect(r.output).not.toContain("smoke=false");
  });

  it("smoke：依存を変えた PR では smoke=true を書く", () => {
    const r = runStep(smokeScope, { git: "echo package-lock.json" });
    expect(r.status).toBe(0);
    expect(r.output).toContain("smoke=true");
  });

  it("smoke：文書だけの PR では smoke=false を書く", () => {
    const r = runStep(smokeScope, { git: "echo docs/README.md" });
    expect(r.status).toBe(0);
    expect(r.output).toContain("smoke=false");
  });

  for (const [name, scope] of [
    ["unit", unitScope],
    ["build", buildScope],
  ] as const) {
    it(`${name}：判定スクリプトが落ちたら、ステップが失敗する（${name}=false で省かない）`, () => {
      const r = runStep(scope, { node: "exit 1" });
      expect(r.status).not.toBe(0);
      expect(r.output).not.toContain(`${name}=false`);
    });

    it(`${name}：変更ファイルの一覧が取れなければ、ステップが失敗する`, () => {
      const r = runStep(scope, { git: "echo docs/README.md; exit 1" });
      expect(r.status).not.toBe(0);
    });

    it(`${name}：判定が true/false 以外を返したら、ステップが失敗する`, () => {
      const r = runStep(scope, { node: "echo unexpected" });
      expect(r.status).not.toBe(0);
      expect(r.output).not.toContain(`${name}=false`);
    });

    it(`${name}：docs/ の文書だけの PR では ${name}=false を書く`, () => {
      const r = runStep(scope, { git: "echo docs/README.md" });
      expect(r.status).toBe(0);
      expect(r.output).toContain(`${name}=false`);
    });

    it(`${name}：コードを変えた PR では ${name}=true を書く`, () => {
      const r = runStep(scope, { git: "echo features/room/x.ts" });
      expect(r.status).toBe(0);
      expect(r.output).toContain(`${name}=true`);
    });
  }

  it("layout：判定スクリプトが落ちたら、ステップが失敗する（browser=false で省かない）", () => {
    const r = runStep(layoutScope, { node: "exit 1" });
    expect(r.status).not.toBe(0);
    expect(r.output).not.toContain("browser=false");
  });

  it("layout：判定が spec を返さなければ browser=false、返せば browser=true と spec を書く", () => {
    expect(runStep(layoutScope, { node: "true" }).output).toContain(
      "browser=false",
    );
    const r = runStep(layoutScope, {
      node: "echo tests/browser/home.spec.ts",
    });
    expect(r.status).toBe(0);
    expect(r.output).toContain("browser=true");
    expect(r.output).toContain("specs=tests/browser/home.spec.ts");
  });
});

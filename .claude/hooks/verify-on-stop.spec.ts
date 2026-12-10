// 中身の検査は scripts/verify-changes.spec.ts で確かめる。ここは Stop との受け渡しだけ。
import { execSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const hookPath = join(process.cwd(), ".claude/hooks/verify-on-stop.sh");
const verifyScript = join(process.cwd(), "scripts/verify-changes.sh");
const tempDirs: string[] = [];

function createRepo() {
  const dir = mkdtempSync(join(tmpdir(), "verify-on-stop-"));
  tempDirs.push(dir);
  execSync("git init --quiet", { cwd: dir });
  mkdirSync(join(dir, "scripts"));
  execSync(`cp "${verifyScript}" scripts/verify-changes.sh`, { cwd: dir });
  writeFileSync(join(dir, "example.ts"), "export const v = 1;\n");
  return dir;
}

function runHook(dir: string, typecheck: string, stopHookActive = false) {
  return spawnSync("bash", [hookPath], {
    cwd: dir,
    encoding: "utf8",
    input: JSON.stringify({ stop_hook_active: stopHookActive }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: dir,
      VERIFY_LINT_CMD: "true",
      VERIFY_BOUNDARIES_CMD: "true",
      VERIFY_TYPECHECK_CMD: typecheck,
      VERIFY_RELATED_CMD: "true",
    },
  });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("verify-on-stop hook", () => {
  it("Stop フックの続きでは回さない", () => {
    const result = runHook(createRepo(), "exit 1", true);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it("検査が通れば止めない", () => {
    expect(runHook(createRepo(), "true").status).toBe(0);
  });

  it("検査が落ちたら 2 で返し、AI に直させる", () => {
    const result = runHook(
      createRepo(),
      "echo 'a.ts(1,1): error TS1: x'; exit 1",
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Typecheck failed");
  });
});

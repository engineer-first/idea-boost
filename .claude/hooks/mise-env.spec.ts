// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const hookPath = join(process.cwd(), ".claude/hooks/mise-env.sh");
const hasMise = spawnSync("mise", ["--version"]).status === 0;
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true });
});

function envFile() {
  const dir = mkdtempSync(join(tmpdir(), "mise-env-"));
  tempDirs.push(dir);
  const file = join(dir, "env.sh");
  writeFileSync(file, "");
  return file;
}

describe("SessionStart で mise の環境を Claude Code の Bash へ渡す", () => {
  it("CLAUDE_ENV_FILE が無ければ何もせず成功する", () => {
    const result = spawnSync("bash", [hookPath], {
      env: { ...process.env, CLAUDE_ENV_FILE: "" },
    });
    expect(result.status).toBe(0);
  });

  it.skipIf(!hasMise)(
    "書いた環境を読み込んだ Bash は package.json の packageManager の npm を使う",
    () => {
      const file = envFile();
      const result = spawnSync("bash", [hookPath], {
        env: {
          ...process.env,
          CLAUDE_ENV_FILE: file,
          CLAUDE_PROJECT_DIR: process.cwd(),
        },
        timeout: 110_000,
      });
      expect(result.status).toBe(0);
      const npm = spawnSync(
        "bash",
        ["-c", `source "${file}" && npm --version`],
        { encoding: "utf8" },
      );
      const packageManager: string = JSON.parse(
        readFileSync("package.json", "utf8"),
      ).packageManager;
      expect(`npm@${npm.stdout.trim()}`).toBe(packageManager);
    },
    120_000,
  );
});

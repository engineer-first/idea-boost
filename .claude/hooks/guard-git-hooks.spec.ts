// git の hooks（.githooks/）を迂回させない。SessionStart で入れ、Bash の --no-verify などを止める。
import { execSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const guardPath = join(process.cwd(), ".claude/hooks/guard-git-bypass.sh");
const installPath = join(process.cwd(), ".claude/hooks/install-git-hooks.sh");
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true });
});

function guard(command: string) {
  return spawnSync("bash", [guardPath], {
    encoding: "utf8",
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
  });
}

describe("guard-git-bypass", () => {
  it.each([
    "git commit --no-verify -m x",
    "git commit -nm x",
    "git commit -a -n -m x",
    "git -C sub commit -n -m x",
    "git push --no-verify origin HEAD",
    "cd /tmp && git -c core.hooksPath=/dev/null commit -m x",
    "git config core.hooksPath /dev/null",
    "git config --unset core.hooksPath",
    "git config unset core.hooksPath",
    'git config core.hooksPath ""',
    "git commit \\\n  -n -m x",
  ])("%s を止める", (command) => {
    const result = guard(command);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("hooks");
  });

  it.each([
    'git commit -m "no-verify の説明 -n"',
    "git push origin HEAD",
    "git config core.hooksPath .githooks",
    "git config --show-origin --get-all core.hooksPath",
    "git config core.hooksPath 2>/dev/null || echo none",
    "git log --grep commit -n 5",
    "git commit -uno -m wip",
    "git commit -m \"$(cat <<'EOF'\nhooks を足す\n\n- git push --no-verify と core.hooksPath= の上書きを止める\n- git commit -n を止める\nEOF\n)\"",
    "gh pr create --body \"$(cat <<'EOF'\n- git の core.hooksPath を .githooks にする\nEOF\n)\"",
    "npm run lint -- -n",
    "grep -n verify file",
  ])("%s は通す", (command) => {
    expect(guard(command).status).toBe(0);
  });
});

describe("install-git-hooks", () => {
  it("core.hooksPath を .githooks に揃える", () => {
    const dir = mkdtempSync(join(tmpdir(), "install-hooks-"));
    tempDirs.push(dir);
    execSync("git init --quiet && git config core.hooksPath /elsewhere", {
      cwd: dir,
    });
    const result = spawnSync("bash", [installPath], {
      cwd: dir,
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
    });
    expect(result.status).toBe(0);
    expect(
      execSync("git config core.hooksPath", {
        cwd: dir,
        encoding: "utf8",
      }).trim(),
    ).toBe(".githooks");
  });
});

// Orca 内蔵ブラウザの Default プロファイルのログインを消さない。--page なしの消去を止める。
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const guardPath = join(process.cwd(), ".claude/hooks/guard-browser-profile.sh");

function guard(command: string) {
  return spawnSync("bash", [guardPath], {
    encoding: "utf8",
    input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
  });
}

describe("guard-browser-profile", () => {
  it.each([
    "orca cookie delete --name session",
    "orca storage local clear",
    "orca storage session clear --json",
    "cd /tmp && orca storage local clear --worktree active",
  ])("%s を止める", (command) => {
    const result = guard(command);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--page");
  });

  it.each([
    "orca storage local clear --page page-1 --json",
    "orca cookie delete --name session --page page-1",
    "orca cookie get --json",
    "orca storage local get --key a",
    'git commit -m "orca storage local clear を止める"',
  ])("%s は通す", (command) => {
    expect(guard(command).status).toBe(0);
  });
});

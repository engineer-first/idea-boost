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
    "cat <<EOF && orca storage local clear\nx\nEOF",
    "echo $(orca storage local clear)",
    "echo `orca cookie delete --name a`",
    "orca storage local clear # --page later",
    'echo "$(orca storage local clear)"',
    "orca storage local clear & orca cookie delete --name a --page p",
    'echo "$(orca cookie delete --name "a")"',
    'echo "x $(echo "$(orca storage local clear)")"',
    "# don't touch Default\norca storage local clear",
    "echo it\\'s; orca storage local clear",
    'echo \\"; orca storage local clear',
    "# don't\norca storage local clear\n# it's",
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
    `echo "it's"; echo 'a'; echo 'b orca cookie delete c'`,
    "cat <<'EOF'\norca storage local clear\nEOF",
    'orca storage local clear --page "$(cat page-id)"',
    "orca storage local clear --page p 2>&1 | tail -1",
    'orca cookie delete --name "x" --page p',
    'orca cookie delete --name "a b" --page=p',
    'orca cookie delete --name "$(cat n)" --page p',
  ])("%s は通す", (command) => {
    expect(guard(command).status).toBe(0);
  });
});

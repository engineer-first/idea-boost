// .githooks/ の pre-commit と pre-push。CI で落ちて往復する前に手元で止める。
import { execSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const repoRoot = process.cwd();
const tempDirs: string[] = [];

function write(dir: string, file: string, content = "export const v = 1;\n") {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

function createRepo() {
  const dir = mkdtempSync(join(tmpdir(), "git hooks "));
  tempDirs.push(dir);
  execSync("git init --quiet", { cwd: dir });
  cpSync(join(repoRoot, ".githooks"), join(dir, ".githooks"), {
    recursive: true,
  });
  write(
    dir,
    "scripts/verify-changes.sh",
    'echo "verify-ran"; exit $((VERIFY_EXIT))\n',
  );
  // node_modules が無い worktree では飛ばすので、印だけ置く
  write(dir, "node_modules/.bin/biome", "");
  write(dir, "README.md", "# x\n");
  execSync(
    "git add -A && git -c user.name=t -c user.email=t@example.com commit --quiet --no-verify -m init",
    { cwd: dir },
  );
  return dir;
}

function hook(
  dir: string,
  name: string,
  env: Record<string, string> = {},
  input = "",
) {
  return spawnSync("bash", [join(dir, ".githooks", name)], {
    cwd: dir,
    encoding: "utf8",
    input,
    env: {
      ...process.env,
      VERIFY_LINT_CMD: "true",
      VERIFY_BOUNDARIES_CMD: "true",
      VERIFY_MD_CMD: "true",
      VERIFY_NPM_CMD: "true",
      VERIFY_SECRETS_CMD: "true",
      ...env,
    },
  });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("pre-commit", () => {
  it("stage したファイルだけを lint に渡す", () => {
    const dir = createRepo();
    write(dir, "lib/staged file.ts");
    write(dir, "lib/unstaged.ts");
    execSync('git add "lib/staged file.ts"', { cwd: dir });
    const result = hook(dir, "pre-commit", {
      VERIFY_LINT_CMD: 'for f in "$@"; do echo "lint=[$f]"; done; exit 1',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("lint=[lib/staged file.ts]");
    expect(result.stderr).not.toContain("unstaged");
  });

  it("変えた場所に応じて構成の検査を回す", () => {
    const dir = createRepo();
    write(dir, "features/x/ui/view.tsx");
    write(dir, "docs/adr/0001-x.md", "# x\n");
    execSync("git add -A", { cwd: dir });
    const result = hook(dir, "pre-commit", {
      VERIFY_NPM_CMD: 'f() { echo "npm=$*" >> npm.log; }; f',
    });
    expect(result.status).toBe(0);
    const log = readFileSync(join(dir, "npm.log"), "utf8");
    expect(log).toContain("npm=check:feature-layout");
    expect(log).toContain("npm=check:adr");
    expect(log).not.toContain("npm=check:migrations");
  });

  it("stage した中に秘密の値があれば止める", () => {
    const dir = createRepo();
    write(dir, "lib/config.ts");
    execSync("git add -A", { cwd: dir });
    const result = hook(dir, "pre-commit", {
      VERIFY_SECRETS_CMD: "echo leak-found; exit 1",
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("leak-found");
    expect(result.stderr).toContain("Secrets");
  });

  it("指示書（AGENTS.md・docs/loop）や package.json を変えたら、指示書の参照を確かめる", () => {
    const dir = createRepo();
    write(dir, "docs/loop/prompts/build.md", "# build\n");
    execSync("git add -A", { cwd: dir });
    const result = hook(dir, "pre-commit", {
      VERIFY_NPM_CMD: 'f() { echo "npm=$*" >> npm.log; }; f',
    });
    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, "npm.log"), "utf8")).toContain(
      "npm=check:agent-harness",
    );
  });

  it("Markdown の整形がずれていたら止める", () => {
    const dir = createRepo();
    write(dir, "docs/a.md", "# a\n");
    execSync("git add -A", { cwd: dir });
    const result = hook(dir, "pre-commit", {
      VERIFY_MD_CMD: 'f() { for x in "$@"; do echo changed >> "$x"; done; }; f',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("docs/a.md");
  });

  it("Markdown を 2 つ stage しても、片方の中身でもう片方を上書きしない", () => {
    const dir = createRepo();
    cpSync(
      join(repoRoot, "scripts/format-file.sh"),
      join(dir, "scripts/format-file.sh"),
    );
    symlinkSync(
      join(repoRoot, "node_modules/.bin/remark"),
      join(dir, "node_modules/.bin/remark"),
    );
    write(dir, "docs/a.md", "# a\n");
    write(dir, "docs/b.md", "# b\n");
    execSync("git add -A", { cwd: dir });
    const { VERIFY_MD_CMD: _unused, ...env } = process.env;
    const result = spawnSync("bash", [join(dir, ".githooks/pre-commit")], {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...env,
        VERIFY_LINT_CMD: "true",
        VERIFY_BOUNDARIES_CMD: "true",
        VERIFY_NPM_CMD: "true",
        VERIFY_SECRETS_CMD: "true",
      },
    });
    expect(result.status).toBe(0);
    expect(readFileSync(join(dir, "docs/a.md"), "utf8")).toBe("# a\n");
    expect(readFileSync(join(dir, "docs/b.md"), "utf8")).toBe("# b\n");
  });

  it("検査のコマンドには git の hooks の環境変数を渡さない", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    execSync("git add -A", { cwd: dir });
    const result = hook(dir, "pre-commit", {
      GIT_DIR: join(dir, ".git"),
      VERIFY_LINT_CMD: 'echo "git-dir=[$GIT_DIR]"; exit 1',
    });
    expect(result.stderr).toContain("git-dir=[]");
  });

  it("Markdown を一部だけ stage しても、整形で変わらなければ止めない", () => {
    const dir = createRepo();
    write(dir, "docs/a.md", "# a\n");
    execSync("git add -A", { cwd: dir });
    write(dir, "docs/a.md", "# a\n\nまだ書きかけ\n");
    const result = hook(dir, "pre-commit");
    expect(result.status).toBe(0);
  });

  it("node_modules が無ければ知らせて通す", () => {
    const dir = createRepo();
    rmSync(join(dir, "node_modules"), { recursive: true });
    write(dir, "lib/a.ts");
    execSync("git add -A", { cwd: dir });
    const result = hook(dir, "pre-commit", { VERIFY_LINT_CMD: "exit 1" });
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("node_modules");
  });
});

describe("pre-push", () => {
  const zero = "0".repeat(40);

  function head(dir: string) {
    return execSync("git rev-parse HEAD", {
      cwd: dir,
      encoding: "utf8",
    }).trim();
  }

  function pushInput(dir: string) {
    return `refs/heads/x ${head(dir)} refs/heads/x ${zero}\n`;
  }

  it("送る commit が作業ツリーと同じなら、その場で検査し、落ちたら push を止める", () => {
    const dir = createRepo();
    const ok = hook(dir, "pre-push", {}, pushInput(dir));
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("verify-ran");
    const failed = hook(dir, "pre-push", { VERIFY_EXIT: "2" }, pushInput(dir));
    expect(failed.status).not.toBe(0);
  });

  it("作業ツリーに書きかけが残っていても、送る commit だけを検査する", () => {
    const dir = createRepo();
    write(
      dir,
      "scripts/verify-changes.sh",
      'echo "verify-ran"; [ -e dirty.ts ] && echo has-dirty; exit $((VERIFY_EXIT))\n',
    );
    execSync(
      "git add -A && git -c user.name=t -c user.email=t@example.com commit --quiet --no-verify -m stub",
      { cwd: dir },
    );
    write(dir, "dirty.ts", "export const broken: number = 'x';\n");
    const result = hook(dir, "pre-push", {}, pushInput(dir));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("verify-ran");
    expect(result.stdout).not.toContain("has-dirty");
    // 検査用に作った worktree は残さない
    const worktrees = execSync("git worktree list", {
      cwd: dir,
      encoding: "utf8",
    });
    expect(worktrees.trim().split("\n")).toHaveLength(1);
  });

  it("送る commit の tree が Stop で通った記録と同じなら回さない", () => {
    const dir = createRepo();
    const tree = execSync("git rev-parse HEAD^{tree}", {
      cwd: dir,
      encoding: "utf8",
    });
    const stamp = execSync("git rev-parse --git-path ib-verified-tree", {
      cwd: dir,
      encoding: "utf8",
    }).trim();
    writeFileSync(join(dir, stamp), tree);
    const result = hook(dir, "pre-push", { VERIFY_EXIT: "2" }, pushInput(dir));
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("verify-ran");
  });

  it("ブランチを消すだけの push では回さない", () => {
    const dir = createRepo();
    const result = hook(
      dir,
      "pre-push",
      { VERIFY_EXIT: "2" },
      `(delete) ${zero} refs/heads/x ${"1".repeat(40)}\n`,
    );
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("verify-ran");
  });
});

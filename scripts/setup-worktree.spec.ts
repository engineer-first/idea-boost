import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// 実プロセスを起動するため、並列負荷が高いときの遅延に余裕を持たせる。
vi.setConfig({ testTimeout: 15000 });

const repoRoot = process.cwd();
const createdDirs: string[] = [];

afterEach(() => {
  for (const dir of createdDirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

// mise・npm・uname・cp を差し替えて、node_modules のキャッシュの扱いだけを確かめる。
// npm ci は wrangler の入った node_modules を作り、db:migrate は wrangler が無ければ本物と同じく失敗する。
function setupSandbox() {
  const dir = mkdtempSync(join(tmpdir(), "setup-worktree-spec-"));
  createdDirs.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const cache = join(dir, "cache");
  const npmLog = join(dir, "npm.log");

  const stub = (name: string, body: string) => {
    const path = join(bin, name);
    writeFileSync(path, `#!/bin/bash\n${body}\n`);
    chmodSync(path, 0o755);
  };
  stub("mise", `[ "$1" = exec ] || exit 0\nshift 2\nexec "$@"`);
  stub("uname", `case "$1" in -s) echo Darwin;; *) echo "Darwin arm64";; esac`);
  // APFS の clone（cp -c）を、どの OS でも通る普通の複製で真似る
  stub("cp", `[ "$1" = -cRp ] && shift\nexec /bin/cp -Rp "$@"`);
  stub(
    "npm",
    `echo "$*" >> "${npmLog}"
case "$*" in
  ci)
    rm -rf node_modules
    mkdir -p node_modules/wrangler/bin node_modules/.bin
    printf '#!/bin/sh\\nexit 0\\n' > node_modules/wrangler/bin/wrangler.js
    chmod +x node_modules/wrangler/bin/wrangler.js
    ln -s ../wrangler/bin/wrangler.js node_modules/.bin/wrangler
    ;;
  "run db:migrate")
    [ -x node_modules/.bin/wrangler ] || { echo "sh: wrangler: command not found" >&2; exit 127; }
    ;;
esac`,
  );

  let count = 0;
  const newProject = () => {
    count += 1;
    const project = join(dir, `project-${count}`);
    mkdirSync(join(project, "scripts"), { recursive: true });
    copyFileSync(
      join(repoRoot, "scripts/setup-worktree.sh"),
      join(project, "scripts/setup-worktree.sh"),
    );
    writeFileSync(join(project, "scripts/worktree-env.sh"), "exit 0\n");
    writeFileSync(join(project, "package-lock.json"), "{}\n");
    writeFileSync(join(project, ".npmrc"), "");
    spawnSync("git", ["init", "-q"], { cwd: project });
    return project;
  };

  const run = (project: string) =>
    spawnSync("bash", ["scripts/setup-worktree.sh"], {
      cwd: project,
      encoding: "utf8",
      env: {
        PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
        HOME: dir,
        IDEA_BOOST_MODULES_CACHE: cache,
      },
    });

  const npmCalls = () =>
    existsSync(npmLog)
      ? readFileSync(npmLog, "utf8").trim().split("\n").filter(Boolean)
      : [];
  const resetNpmLog = () => rmSync(npmLog, { force: true });
  const cacheEntries = () =>
    existsSync(cache)
      ? readdirSync(cache).map((name) => join(cache, name))
      : [];

  return { newProject, run, npmCalls, resetNpmLog, cacheEntries };
}

describe("scripts/setup-worktree.sh", () => {
  it("正しいキャッシュがあれば npm ci を省いて複製する", () => {
    const { newProject, run, npmCalls, resetNpmLog } = setupSandbox();
    expect(run(newProject()).status).toBe(0);
    resetNpmLog();

    const result = run(newProject());

    expect(result.status).toBe(0);
    expect(npmCalls()).not.toContain("ci");
  });

  it("キャッシュの node_modules に wrangler が欠けていれば npm ci に落とし、キャッシュを作り直す", () => {
    const { newProject, run, npmCalls, resetNpmLog, cacheEntries } =
      setupSandbox();
    expect(run(newProject()).status).toBe(0);
    const [entry] = cacheEntries();
    // 並列の setup が古いキャッシュを消している途中に複製すると、成功扱いのまま中身が欠ける
    rmSync(join(entry, "node_modules/.bin/wrangler"));
    rmSync(join(entry, "node_modules/wrangler"), { recursive: true });
    resetNpmLog();

    const result = run(newProject());

    expect(result.stderr).not.toContain("wrangler: command not found");
    expect(result.status).toBe(0);
    expect(npmCalls()).toContain("ci");
    expect(existsSync(join(entry, "node_modules/.bin/wrangler"))).toBe(true);
  });
});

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
  // 実行する PC のキーチェーンを見に行かせない（サービスアカウントのトークンは無い扱い）
  stub("security", "exit 44");
  stub("uname", `case "$1" in -s) echo Darwin;; *) echo "Darwin arm64";; esac`);
  // APFS の clone（cp -c）を、どの OS でも通る普通の複製で真似る
  // CP_BREAK は、複製した先を欠けさせる。fail は空きが無い時（途中で失敗）、silent は成功を返したまま欠ける時
  stub(
    "cp",
    `[ "$1" = -cRp ] || exec /bin/cp "$@"
shift
/bin/cp -Rp "$@" || exit 1
[ -z "$CP_BREAK" ] || rm -rf "$2/esbuild"
[ "$CP_BREAK" != fail ]`,
  );
  stub(
    "npm",
    `echo "$*" >> "${npmLog}"
case "$*" in
  ci)
    rm -rf node_modules
    mkdir -p node_modules/wrangler/bin node_modules/.bin node_modules/esbuild
    [ "$NPM_CI" != fail ] || { echo "npm error code ENOSPC" >&2; exit 1; }
    cp package-lock.json node_modules/.package-lock.json
    echo '{}' > node_modules/wrangler/package.json
    [ "$NPM_CI" = missing ] || echo '{}' > node_modules/esbuild/package.json
    [ "$NPM_CI" != tar-error ] ||
      echo "npm warn tar TAR_ENTRY_ERROR ENOSPC: no space left on device, write" >&2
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
    for (const name of ["setup-worktree.sh", "trim-agent-startup.sh"]) {
      copyFileSync(
        join(repoRoot, "scripts", name),
        join(project, "scripts", name),
      );
    }
    writeFileSync(join(project, "scripts/worktree-env.sh"), "exit 0\n");
    writeFileSync(
      join(project, "package-lock.json"),
      JSON.stringify({
        packages: {
          "": {},
          "node_modules/wrangler": {},
          "node_modules/esbuild": {},
        },
      }),
    );
    writeFileSync(join(project, ".npmrc"), "");
    spawnSync("git", ["init", "-q"], { cwd: project });
    return project;
  };

  const run = (project: string, extraEnv: Record<string, string> = {}) =>
    spawnSync("bash", ["scripts/setup-worktree.sh"], {
      cwd: project,
      encoding: "utf8",
      env: {
        PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
        HOME: dir,
        IDEA_BOOST_MODULES_CACHE: cache,
        ...extraEnv,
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

  return { home: dir, newProject, run, npmCalls, resetNpmLog, cacheEntries };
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

  it("数は合っていてもパッケージが欠けたキャッシュは使わず、npm ci で作り直す", () => {
    const { newProject, run, npmCalls, resetNpmLog, cacheEntries } =
      setupSandbox();
    expect(run(newProject()).status).toBe(0);
    const [entry] = cacheEntries();
    rmSync(join(entry, "node_modules/esbuild"), { recursive: true });
    const count = readdirSync(join(entry, "node_modules"), { recursive: true });
    writeFileSync(join(entry, ".complete"), `${count.length + 1}\n`);
    resetNpmLog();

    const project = newProject();
    const result = run(project);

    expect(result.status).toBe(0);
    expect(npmCalls()).toContain("ci");
    for (const root of [project, entry])
      expect(existsSync(join(root, "node_modules/esbuild/package.json"))).toBe(
        true,
      );
  });

  it.each([
    ["パッケージが欠けた", { NPM_CI: "missing" }],
    ["ファイルを書けなかった警告が出た", { NPM_CI: "tar-error" }],
  ])(
    "npm ci が成功を返しても、%sなら警告してキャッシュに保存しない",
    (_name, env) => {
      const { newProject, run, cacheEntries } = setupSandbox();

      const result = run(newProject(), env);

      expect(result.status).toBe(0);
      expect(result.stderr).toContain("node_modules が欠けています");
      expect(cacheEntries()).toEqual([]);
    },
  );

  it("npm ci が途中で失敗したら setup も失敗し、キャッシュに保存しない", () => {
    const { newProject, run, cacheEntries } = setupSandbox();

    const result = run(newProject(), { NPM_CI: "fail" });

    expect(result.status).toBe(1);
    expect(cacheEntries()).toEqual([]);
  });

  it.each(["fail", "silent"])(
    "キャッシュへの複製が途中で欠けたら（%s）保存せずに続ける",
    (mode) => {
      const { newProject, run, cacheEntries } = setupSandbox();

      expect(run(newProject(), { CP_BREAK: mode }).status).toBe(0);

      expect(cacheEntries()).toEqual([]);
    },
  );

  it.each(["fail", "silent"])(
    "キャッシュからの複製だけが途中で欠けたら（%s）npm ci で入れ直し、正しいキャッシュは消さない",
    (mode) => {
      const { newProject, run, npmCalls, resetNpmLog, cacheEntries } =
        setupSandbox();
      expect(run(newProject()).status).toBe(0);
      const [entry] = cacheEntries();
      resetNpmLog();

      const project = newProject();
      expect(run(project, { CP_BREAK: mode }).status).toBe(0);

      expect(npmCalls()).toContain("ci");
      for (const root of [project, entry])
        expect(
          existsSync(join(root, "node_modules/esbuild/package.json")),
        ).toBe(true);
    },
  );
});

describe("scripts/setup-worktree.sh の、使わない物を載せない設定", () => {
  // ループの Mac mini で、Orca が作業フォルダを作ったとき
  const orcaOnMini = {
    ORCA_WORKTREE_PATH: "/tmp/worktree",
    OP_SERVICE_ACCOUNT_TOKEN: "dummy",
    // macOS の bash 3.2 は、日本語の環境だと変数名の直後の全角文字まで名前とみなす
    LC_ALL: "en_US.UTF-8",
  };
  const settingsPath = (project: string) =>
    join(project, ".claude/settings.local.json");
  const readSettings = (project: string) =>
    JSON.parse(readFileSync(settingsPath(project), "utf8"));
  const writeSettings = (project: string, text: string) => {
    mkdirSync(join(project, ".claude"));
    writeFileSync(settingsPath(project), text);
  };

  it("設定が無ければ、使わない物だけを外す設定を作る", () => {
    const { newProject, run } = setupSandbox();
    const project = newProject();

    const result = run(project, orcaOnMini);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "使わない道具・コネクタ・skill の説明を外しました",
    );

    const settings = readSettings(project);
    expect(settings.enableArtifact).toBe(false);
    expect(settings.enabledPlugins).toEqual({
      "cloudflare@synced": false,
      "engineering@synced": false,
    });
    // 人が見る会話では、人に選んでもらう道具を外さない
    expect(settings.permissions).toBeUndefined();
    const names = settings.deniedMcpServers.map(
      (entry: { serverName: string }) => entry.serverName,
    );
    expect([...names].sort()).toEqual(
      [
        "claude.ai Canva",
        "claude.ai Claude Docs",
        "claude.ai ElevenLabs",
        "claude.ai ElevenLabs (2)",
        "claude.ai Gmail",
        "claude.ai Google Calendar",
        "claude.ai Google Docs",
        "claude.ai Google Drive",
        "claude.ai Google Sheets",
        "claude.ai Google Slides",
        "claude.ai Granola",
        "claude.ai datadog",
        "claude.ai github",
        "claude.ai kobe-student-hub",
        "claude-in-chrome",
        "ksh-docs",
      ].sort(),
    );
  });

  it("使っている skill は説明ごと残し、ほかのユーザーの skill は名前だけにする", () => {
    const { newProject, run, home } = setupSandbox();
    const project = newProject();
    for (const name of ["orca-cli", "artifact-publish", "slides", "synced"])
      mkdirSync(join(home, ".claude/skills", name), { recursive: true });

    expect(run(project, orcaOnMini).status).toBe(0);
    const { skillOverrides } = readSettings(project);
    expect(skillOverrides).toMatchObject({
      slides: "name-only",
      dataviz: "name-only",
    });
    for (const name of ["orca-cli", "artifact-publish", "synced"])
      expect(skillOverrides).not.toHaveProperty(name);
    // 隠して呼べなくする値は使わない
    expect(new Set(Object.values(skillOverrides))).toEqual(
      new Set(["name-only"]),
    );
  });

  it("ループの run では、人に選んでもらう道具と plugin も外す", () => {
    const { newProject, run } = setupSandbox();
    const project = newProject();
    writeSettings(project, '{"permissions":{"deny":["Workflow","WebFetch"]}}');

    expect(
      run(project, {
        ...orcaOnMini,
        ORCA_WORKTREE_PATH: "/tmp/auto-ib-build-run-1-20261229T0000",
      }).status,
    ).toBe(0);

    const settings = readSettings(project);
    expect(settings.permissions.deny).toEqual([
      "Workflow",
      "WebFetch",
      "AskUserQuestion",
      "ReportFindings",
    ]);
    expect(settings.enabledPlugins["bestofn@bestofn"]).toBe(false);
  });

  it("すでにある設定は残し、足りない名前だけを足す", () => {
    const { newProject, run } = setupSandbox();
    const project = newProject();
    writeSettings(
      project,
      JSON.stringify({
        permissions: { allow: ["Bash(ls:*)"] },
        enableArtifact: true,
        enabledPlugins: { "cloudflare@synced": true },
        skillOverrides: { dataviz: "on" },
        deniedMcpServers: [
          { serverName: "my-server" },
          { serverName: "claude.ai Canva" },
        ],
      }),
    );

    expect(run(project, orcaOnMini).status).toBe(0);

    const settings = readSettings(project);
    expect(settings.permissions).toEqual({ allow: ["Bash(ls:*)"] });
    expect(settings.deniedMcpServers).toHaveLength(17);
    expect(settings.enableArtifact).toBe(true);
    expect(settings.enabledPlugins["cloudflare@synced"]).toBe(true);
    expect(settings.skillOverrides.dataviz).toBe("on");
    expect(settings.deniedMcpServers.slice(0, 2)).toEqual([
      { serverName: "my-server" },
      { serverName: "claude.ai Canva" },
    ]);
  });

  it("2 回走らせても同じ中身になる", () => {
    const { newProject, run } = setupSandbox();
    const project = newProject();
    expect(run(project, orcaOnMini).status).toBe(0);
    const first = readFileSync(settingsPath(project), "utf8");

    expect(run(project, orcaOnMini).status).toBe(0);

    expect(readFileSync(settingsPath(project), "utf8")).toBe(first);
  });

  it.each([
    ["壊れた JSON", '{ "permissions": '],
    ["空のファイル", ""],
    ["オブジェクトでない JSON", "[]"],
    ["一覧でない deniedMcpServers", '{"deniedMcpServers":"x"}'],
  ])("%s なら触らず、setup も落とさない", (_name, text) => {
    const { newProject, run } = setupSandbox();
    const project = newProject();
    writeSettings(project, text);

    const result = run(project, orcaOnMini);

    expect(result.status).toBe(0);
    expect(result.stderr).toContain("settings.local.json");
    expect(readFileSync(settingsPath(project), "utf8")).toBe(text);
    expect(readdirSync(join(project, ".claude"))).toEqual([
      "settings.local.json",
    ]);
  });

  it.each([
    ["メンバーの PC の Orca", { ORCA_WORKTREE_PATH: "/tmp/worktree" }],
    ["Orca の外で手で走らせたとき", { OP_SERVICE_ACCOUNT_TOKEN: "dummy" }],
  ])("%s では設定を作らない", (_name, env) => {
    const { newProject, run } = setupSandbox();
    const project = newProject();

    expect(run(project, env).status).toBe(0);

    expect(existsSync(settingsPath(project))).toBe(false);
  });
});

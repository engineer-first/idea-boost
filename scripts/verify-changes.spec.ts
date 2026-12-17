// Claude Code の Stop と git の pre-push が共有する「変更に関係する検査」。
// develop から分かれた後の変更（commit 済みと未 commit の両方）を対象にし、
// 通った作業ツリーを記録して、同じ状態では 2 回目を回さない。
import { execSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const scriptPath = join(process.cwd(), "scripts/verify-changes.sh");
const tempDirs: string[] = [];

function write(dir: string, file: string, content = "export const v = 1;\n") {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
}

function git(dir: string, args: string) {
  execSync(`git -c user.name=t -c user.email=t@example.com ${args}`, {
    cwd: dir,
  });
}

function createRepo(committed: string[] = ["README.md"]) {
  const dir = mkdtempSync(join(tmpdir(), "verify changes "));
  tempDirs.push(dir);
  execSync("git init --quiet", { cwd: dir });
  for (const file of committed) write(dir, file);
  git(dir, "add -A");
  git(dir, "commit --quiet -m init");
  return dir;
}

type Commands = {
  lint?: string;
  boundaries?: string;
  typecheck?: string;
  related?: string;
  unit?: string;
  workers?: string;
};

function run(
  dir: string,
  commands: Commands = {},
  base?: string,
  scope?: "stop",
) {
  return spawnSync("bash", [scriptPath], {
    cwd: dir,
    encoding: "utf8",
    env: {
      ...process.env,
      VERIFY_SCOPE: scope ?? "",
      VERIFY_LINT_CMD: commands.lint ?? "true",
      VERIFY_BOUNDARIES_CMD: commands.boundaries ?? "true",
      VERIFY_TYPECHECK_CMD: commands.typecheck ?? "true",
      VERIFY_RELATED_CMD: commands.related ?? 'printf "%s\\n" "$@"',
      VERIFY_UNIT_CMD: commands.unit ?? "true",
      VERIFY_WORKERS_CMD: commands.workers ?? "true",
      ...(base === undefined ? {} : { VERIFY_BASE: base }),
    },
  });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("verify-changes.sh", () => {
  it("変更が無ければ何も回さない", () => {
    const dir = createRepo();
    const result = run(dir, { typecheck: "echo ran; exit 1" });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it("lint・型・関係するテストが通れば 0 で終わる", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const result = run(dir);
    expect(result.status).toBe(0);
  });

  it("lint に変更したファイルだけを渡し、落ちたら型検査まで進まない", () => {
    const dir = createRepo(["lib/kept.ts"]);
    write(dir, "lib/a.ts");
    write(dir, "docs/note card.md", "# x\n");
    const result = run(dir, {
      lint: 'for f in "$@"; do echo "lint=[$f]"; done; exit 1',
      typecheck: "echo typecheck-ran; exit 1",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("lint=[lib/a.ts]");
    expect(result.stderr).toContain("lint=[docs/note card.md]");
    expect(result.stderr).not.toContain("lib/kept.ts");
    expect(result.stderr).not.toContain("typecheck-ran");
    expect(result.stderr).toContain("Lint failed");
  });

  it("型エラーは error TS の行だけを返す", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const result = run(dir, {
      typecheck:
        "echo 'wrangler banner'; echo \"lib/a.ts(1,14): error TS2322: x\"; exit 2",
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("lib/a.ts(1,14): error TS2322");
    expect(result.stderr).not.toContain("wrangler banner");
    expect(result.stderr).toContain("Typecheck failed");
  });

  it("TypeScript を消しただけでも型検査を回す", () => {
    const dir = createRepo(["lib/removed.ts"]);
    rmSync(join(dir, "lib/removed.ts"));
    const result = run(dir, { typecheck: "echo typecheck-ran; exit 1" });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("typecheck-ran");
  });

  it("関係するテストを unit と workers に分けて回す", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const result = run(dir, {
      related:
        'printf "%s\\n" lib/a.spec.ts workers/room.spec.ts workers/x.verification.spec.ts',
      unit: 'echo "unit=$*"; exit 1',
      workers: 'echo "workers=$*"; exit 1',
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("unit=lib/a.spec.ts");
    expect(result.stderr).not.toContain("workers=");
    expect(result.stderr).toContain("Tests failed");

    const workersOnly = run(dir, {
      related:
        'printf "%s\\n" workers/room.spec.ts workers/x.verification.spec.ts',
      workers: 'echo "workers=$*"; exit 1',
    });
    expect(workersOnly.stderr).toContain("workers=workers/room.spec.ts");
    expect(workersOnly.stderr).not.toContain("verification");
    expect(workersOnly.stderr).toContain("Worker tests failed");
  });

  it("commit 済みの変更も基点から数える", () => {
    const dir = createRepo();
    const base = execSync("git rev-parse HEAD", {
      cwd: dir,
      encoding: "utf8",
    }).trim();
    write(dir, "lib/committed.ts");
    git(dir, "add -A");
    git(dir, "commit --quiet -m change");
    const result = run(dir, { lint: 'echo "lint=$*"; exit 1' }, base);
    expect(result.stderr).toContain("lint=lib/committed.ts");
  });

  it("通った作業ツリーでは 2 回目を回さず、変えたらまた回す", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    expect(run(dir).status).toBe(0);

    const again = run(dir, { typecheck: "echo typecheck-ran; exit 1" });
    expect(again.status).toBe(0);
    expect(again.stderr).not.toContain("typecheck-ran");

    write(dir, "lib/a.ts", "export const v = 2;\n");
    const changed = run(dir, { typecheck: "echo typecheck-ran; exit 1" });
    expect(changed.status).toBe(2);
    expect(changed.stderr).toContain("typecheck-ran");
  });

  it("Stop の範囲では Worker のテストを回さない", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const result = run(
      dir,
      {
        related: 'printf "%s\\n" lib/a.spec.ts workers/room.spec.ts',
        workers: 'echo "workers=$*"; exit 1',
      },
      undefined,
      "stop",
    );
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain("workers=");
  });

  it("Stop の範囲で通った作業ツリーは、push で Worker のテストだけを回す", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const related = 'printf "%s\\n" lib/a.spec.ts workers/room.spec.ts';
    expect(run(dir, { related }, undefined, "stop").status).toBe(0);

    const push = run(dir, {
      related,
      typecheck: "echo typecheck-ran; exit 1",
      workers: 'echo "workers=$*"; exit 1',
    });
    expect(push.status).toBe(2);
    expect(push.stderr).not.toContain("typecheck-ran");
    expect(push.stderr).toContain("workers=workers/room.spec.ts");
  });

  it("git の hooks から呼ばれても、テストが別のリポジトリの git を書き換えない", () => {
    // pre-push の中では GIT_DIR が渡る。そのままテストの git init が本物のリポジトリに効いてしまった
    const dir = createRepo();
    const other = createRepo();
    write(dir, "lib/a.ts");
    const result = spawnSync("bash", [scriptPath], {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_DIR: join(dir, ".git"),
        VERIFY_LINT_CMD: "true",
        VERIFY_BOUNDARIES_CMD: "true",
        VERIFY_TYPECHECK_CMD: `cd "${other}" && git rev-parse --absolute-git-dir; exit 1`,
      },
    });
    expect(result.stderr).toContain(join(other, ".git"));
  });

  it("関係するテストを選べなかったら通さない", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const result = run(dir, { related: "echo boom >&2; exit 1" });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("boom");
  });

  it("失敗の出力を短く切る", () => {
    const dir = createRepo();
    write(dir, "lib/a.ts");
    const result = run(dir, { typecheck: "seq 1 500; exit 1" });
    const lines = result.stderr.trimEnd().split("\n");
    expect(result.status).toBe(2);
    expect(lines.length).toBeLessThanOrEqual(85);
    expect(result.stderr).toMatch(/省略/);
  });
});

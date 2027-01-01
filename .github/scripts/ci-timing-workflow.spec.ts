// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { DEVELOP_RUNS } from "../../scripts/loop/precheck.mts";

type Step = {
  id?: string;
  name?: string;
  if?: string;
  run?: string;
  env?: Record<string, string>;
};
type Job = {
  if?: string;
  needs?: string | string[];
  strategy?: { "fail-fast"?: boolean; matrix: Record<string, unknown[]> };
  steps: Step[];
};
type Workflow = {
  name: string;
  on: Record<string, unknown>;
  jobs: Record<string, Job>;
};

function workflow(name: string): Workflow {
  return parse(
    readFileSync(new URL(`../workflows/${name}`, import.meta.url), "utf8"),
  ) as Workflow;
}

const ci = workflow("ci.yml");
const browser = workflow("browser.yml");

describe("PRごとのCIで待つ検査", () => {
  it("browser は CI から分け、PR Preview が browser の完了を待たない", () => {
    // Preview は name: CI の成功を待つ。browser を同じ workflow に置くと公開が10分以上遅れる。
    expect(ci.jobs).not.toHaveProperty("browser");
    expect(browser.name).not.toBe("CI");
  });

  it("browser は PR では回さず、本番の便の前（Deploy の gate）で回す", () => {
    // PR の待ち時間の下限を決めていたのが browser（中央値 5 分）で、やり直しの多くは揺れだった。
    // 画面の配置の検査は本番の便ごとに、出す commit そのもので回す。
    expect(browser.on).not.toHaveProperty("pull_request");
    expect(browser.on).not.toHaveProperty("push");
    expect(browser.on).toHaveProperty("workflow_call");
    expect(browser.on).toHaveProperty("workflow_dispatch");
    expect(
      existsSync(
        new URL("../workflows/browser-mobile-label.yml", import.meta.url),
      ),
    ).toBe(false);
    const deploy = workflow("deploy.yml");
    const job = deploy.jobs.browser as unknown as {
      uses?: string;
      with?: Record<string, unknown>;
      if?: string;
    };
    expect(job.uses).toBe("./.github/workflows/browser.yml");
    // 便の前はスマホ幅も含めて全部回す（PR の mobile ラベルで回していた分を落とさない）。
    expect(job.with?.mobile).toBe(true);
    expect(job.if).toContain("refs/heads/release");
    const needs = deploy.jobs["deploy-api"].needs;
    expect(Array.isArray(needs) ? needs : [needs]).toEqual(
      expect.arrayContaining(["gate", "browser"]),
    );
  });

  it("browser は分割して並列に回し、同名の集約ジョブが全分割の成功を報告する", () => {
    const shard = browser.jobs.shard;
    expect(shard.strategy?.["fail-fast"]).toBe(false);
    expect(shard.strategy?.matrix.shard?.length).toBeGreaterThanOrEqual(3);
    // 便の前では範囲で省かず、毎回すべてを回す。
    expect(shard.steps.some((s) => s.id === "scope")).toBe(false);
    const check = shard.steps.find(
      (s) => s.name === "Check board layout in Chromium",
    );
    expect(check?.run).toContain("--shard=");
    expect(check?.if).toBeUndefined();
    expect(check?.env?.BROWSER_MOBILE).toContain("inputs.mobile");
    const gate = browser.jobs.browser;
    expect(gate.needs).toEqual(["shard"]);
    expect(gate.if).toContain("!cancelled()");
    expect(JSON.stringify(gate.steps)).toContain("needs.shard.result");
  });

  it("便の前の browser は落ちたテストのファイルだけを1回やり直し、揺れと本物を分けて Summary に出す", () => {
    const check = browser.jobs.shard.steps.find(
      (s) => s.name === "Check board layout in Chromium",
    );
    const run = check?.run ?? "";
    // 1回目はやり直さず、落ちたものを別に回して、2回とも落ちたものだけを本物にする。
    expect(run).not.toMatch(/--retry[= ]\d/);
    expect(run).toContain("--reporter=json");
    expect(run).toContain("browser-train-report.mts failed-files");
    expect(run).toContain("browser-train-report.mts classify");
    expect(run).toContain("GITHUB_STEP_SUMMARY");
    // 揺れの一覧を release ループが読んで Issue に積めるよう、分けた結果を残す。
    const save = browser.jobs.shard.steps.find(
      (s) => s.name === "Save screenshots and Storybook log",
    );
    expect(JSON.stringify(save)).toContain("browser-classified.json");
  });

  it("便の前の browser が落ちたら、本物のテストと、その画面に触れた PR の候補を近い順に出す", () => {
    const deploy = workflow("deploy.yml");
    const report = deploy.jobs["browser-report"];
    expect(report.needs).toEqual(["browser"]);
    expect(report.if).toContain("needs.browser.result == 'failure'");
    const run = report.steps.map((s) => s.run ?? "").join("\n");
    expect(run).toContain("GITHUB_STEP_SUMMARY");
    expect(run).toContain("gh release view");
    expect(run).toContain("browser-train-report.mts culprits");
    expect(run).toContain("browser-classified.json");
  });

  it("通しの E2E は PR では回さず、本番の便の前に回し、落ちたら便を止める", () => {
    const e2e = workflow("e2e.yml");
    expect(Object.keys(e2e.on).sort()).toEqual([
      "workflow_call",
      "workflow_dispatch",
    ]);
    const deploy = workflow("deploy.yml");
    const job = deploy.jobs.e2e as unknown as { uses?: string; if?: string };
    expect(job.uses).toBe("./.github/workflows/e2e.yml");
    expect(job.if).toContain("refs/heads/release");
    expect(deploy.jobs["deploy-api"].needs).toContain("e2e");
    // 本番につながる値を渡さない。
    expect(JSON.stringify(e2e)).not.toMatch(/secrets\.|vars\./);
  });

  it("便の門の browser と E2E は develop へのマージ後にも同じ形で回し、途中で取り消さず最新の 1 つを待たせる", () => {
    const check = workflow("train-check.yml") as unknown as {
      on: { push: { branches: string[] } };
      concurrency: Record<string, unknown>;
      jobs: Record<
        string,
        {
          uses?: string;
          with?: unknown;
          needs?: string[];
          if?: string;
          steps?: Step[];
        }
      >;
    };
    // PR の必須チェックにも、便の門の代わりにもしない。
    expect(Object.keys(check.on)).toEqual(["push"]);
    expect(check.on.push.branches).toEqual(["develop"]);
    // 取り消すと、マージが続く間ずっと結果が出ない（2027-01-02 の夜、CI の半分以上が取り消された）。
    expect(check.concurrency["cancel-in-progress"]).toBe(false);
    expect(check.concurrency.queue).toBeUndefined();
    const deploy = workflow("deploy.yml").jobs as unknown as Record<
      string,
      { uses?: string; with?: unknown }
    >;
    for (const name of ["browser", "e2e"]) {
      expect(check.jobs[name].uses, name).toBe(deploy[name].uses);
      expect(check.jobs[name].with, name).toEqual(deploy[name].with);
    }
    // 片方が時間切れ・取り消しでも、run を失敗にして mend が拾えるようにする。
    const result = check.jobs["train-check"];
    expect(result.needs).toEqual(["browser", "e2e"]);
    expect(result.if).toContain("!cancelled()");
  });

  it("mend は CI と便の前ぶれの検査の両方を見て、build と release は CI だけで止まる", () => {
    // 便に出すかは便の門が出す commit そのもので決める。前の commit の前ぶれの結果では便を見送らない。
    expect(DEVELOP_RUNS.mend).toEqual(["ci.yml", "train-check.yml"]);
    expect(DEVELOP_RUNS.green).toEqual(["ci.yml"]);
  });

  it("unit は4つに分けて並列に回し、必須チェック test は unit と worker 系の成功を集約する", () => {
    // 2つでは1つ約3分かかり、PR の CI の律速だった（2026-12-10）。
    const unit = ci.jobs.unit;
    expect(unit.strategy?.["fail-fast"]).toBe(false);
    expect(unit.strategy?.matrix.shard).toEqual([1, 2, 3, 4]);
    const run = unit.steps.find((s) => s.name === "Run unit tests");
    expect(run?.run).toContain("--shard=${{ matrix.shard }}/4");
    const gate = ci.jobs.test;
    expect(gate.needs).toEqual(expect.arrayContaining(["unit", "workers"]));
    expect(gate.if).toContain("!cancelled()");
    const script = JSON.stringify(gate.steps);
    expect(script).toContain("needs.unit.result");
    expect(script).toContain("needs.workers.result");
  });

  it("認可・可視性・セッションのミューテーションテストは unit の1つ目の分割だけで回す（約3秒）", () => {
    const step = ci.jobs.unit.steps.find(
      (s) => s.name === "Run mutation tests (authorization)",
    );
    expect(step?.run).toBe("npm run test:mutation");
    expect(step?.if).toContain("matrix.shard == 1");
    expect(step?.if).toContain("steps.scope.outputs.unit == 'true'");
  });

  it("docs/ の文書だけの PR では unit と build のステップを飛ばし、ジョブは成功で終える（必須チェックを pending にしない）", () => {
    for (const [job, step] of [
      ["unit", "Run unit tests"],
      ["build", "Build (OpenNext / Cloudflare)"],
    ] as const) {
      const j = ci.jobs[job];
      expect(j.if, job).toBeUndefined();
      expect(j.steps.find((s) => s.id === "scope")?.run, job).toContain(
        "scripts/ci-scope.mts",
      );
      expect(j.steps.find((s) => s.name === step)?.if, job).toBe(
        `steps.scope.outputs.${job} == 'true'`,
      );
    }
    // lint は文書の整形・ADR・指示書の検査を含むので常に回す。
    expect(ci.jobs.lint.steps.every((s) => s.if === undefined)).toBe(true);
  });

  it("画面を変えた PR だけ、関係する browser の spec を必須チェック test の中で回す", () => {
    // 便の前で初めて落ちると、その便の全部の変更が止まる（2026-12-10 の 12:40 の便）。
    const layout = ci.jobs.layout;
    expect(layout.if).toBeUndefined();
    expect(layout.strategy?.["fail-fast"]).toBe(false);
    const scope = layout.steps.find((s) => s.id === "scope");
    expect(scope?.run).toContain("scripts/browser-related.mts");
    expect(scope?.shell).toBe("bash");
    const run = layout.steps.find(
      (s) => s.name === "Check related layout in Chromium",
    );
    expect(run?.if).toBe("steps.scope.outputs.browser == 'true'");
    // 2つでは1つ約6分半かかり、PR の CI の律速だった（2026-12-29）。
    expect(layout.strategy?.matrix.shard).toEqual([1, 2, 3, 4]);
    expect(run?.run).toContain("--shard=${{ matrix.shard }}/4");
    // 揺れで PR を止めないよう、落ちたテストだけ1回やり直す。
    expect(run?.run).toContain("--retry=1");
    expect(run?.run).toContain("--passWithNoTests");
    expect(run?.run).toContain("--reporter=minimal");
    const gate = ci.jobs.test;
    expect(gate.needs).toEqual(["unit", "workers", "layout"]);
    expect(JSON.stringify(gate.steps)).toContain("needs.layout.result");
  });

  it.each([
    ["ci.yml", ci.jobs.layout],
    ["browser.yml", browser.jobs.shard],
  ])(
    "%s の Storybook は、接続を使い回す scripts/serve-static.py で配信する",
    (_, job) => {
      // 1画面で約360本を読む。`python3 -m http.server` は1本ごとに接続を張り直し、画面を開くのが約1.5倍遅い。
      const run = job.steps.map((s) => s.run ?? "").join("\n");
      expect(run).toContain("python3 scripts/serve-static.py storybook-static");
      expect(run).not.toContain("http.server");
    },
  );

  it("unit は worker_threads で回す（子プロセスより起動が軽い。分離は保つ）", async () => {
    const { default: config } = await import("../../vitest.config.mts");
    expect(config.test?.pool).toBe("threads");
    expect(config.test?.isolate).not.toBe(false);
  });

  it("worker 系のテストは2つに分けて並列に回す", () => {
    const workers = ci.jobs.workers;
    expect(workers.strategy?.["fail-fast"]).toBe(false);
    expect(workers.strategy?.matrix.shard).toEqual([1, 2]);
    const run = workers.steps.find(
      (s) => s.name === "Run worker tests (Durable Objects / D1)",
    );
    expect(run?.run).toContain("--shard=${{ matrix.shard }}/2");
  });

  it("CI の各ジョブは node_modules を lockfile ごとに使い回し、無いときだけ npm ci する", () => {
    const install = parse(
      readFileSync(
        new URL("../actions/install/action.yml", import.meta.url),
        "utf8",
      ),
    ) as {
      runs: {
        using: string;
        steps: Step[] & { uses?: string; with?: Record<string, string> }[];
      };
    };
    expect(install.runs.using).toBe("composite");
    const steps = install.runs.steps as (Step & {
      uses?: string;
      with?: Record<string, string>;
    })[];
    const restore = steps.find((s) =>
      s.uses?.startsWith("actions/cache/restore@"),
    );
    expect(restore?.with?.key).toContain("hashFiles('package-lock.json'");
    const ci_ = steps.find((s) => s.run === "npm ci");
    expect(ci_?.if).toContain("cache-hit != 'true'");
    // 使い回したときも postinstall が作るファイルを作り直す。
    expect(steps.some((s) => s.run?.includes("gen:room-do-migrations"))).toBe(
      true,
    );
    // 保存は npm ci の直後に行い、テストやビルドが書き足したものを入れない。
    const save = steps.findIndex((s) =>
      s.uses?.startsWith("actions/cache/save@"),
    );
    expect(save).toBeGreaterThan(steps.indexOf(ci_ as Step));
    for (const [name, job] of Object.entries(ci.jobs)) {
      if (name === "test") continue;
      const uses = job.steps.map((s) => (s as { uses?: string }).uses ?? "");
      expect(uses, name).toContain("./.github/actions/install");
      expect(
        job.steps.some((s) => s.run === "npm ci"),
        name,
      ).toBe(false);
    }
  });

  it("worker 系のテストは関係する変更がある PR と develop へのマージ後だけ回す", () => {
    const steps = ci.jobs.workers.steps;
    expect(steps.find((s) => s.id === "scope")?.run).toContain(
      "scripts/ci-scope.mts",
    );
    for (const name of [
      "Run worker tests (Durable Objects / D1)",
      "Run Preview authentication and sample worker tests",
      "Run local verification worker tests",
    ]) {
      expect(steps.find((s) => s.name === name)?.if).toContain(
        "steps.scope.outputs.workers == 'true'",
      );
    }
  });

  it("smoke は依存・Worker に入るコードを変えた PR でもマージ前に回し、skipped で通さない", () => {
    // next 16.5.0（#1741）は PR で smoke が skipped（成功扱い）のまま自動マージされ、
    // develop で `/` が 500 になった。ジョブは常に走らせ、判定でステップだけを飛ばす。
    // Cloudflare に Preview は作らず、wrangler dev（ローカルの workerd）で起動する。
    const smoke = ci.jobs.smoke;
    expect(smoke.if).toBeUndefined();
    // build を待たずに並列に走らせ、PR の待ち時間を延ばさない（smoke は自分で build する）。
    expect(smoke.needs).toBeUndefined();
    const run = smoke.steps.find((s) => s.run === "npm run smoke");
    expect(run?.if).toBe("steps.scope.outputs.smoke == 'true'");
    expect(smoke.steps.find((s) => s.id === "scope")?.run).toContain(
      "scripts/ci-scope.mts",
    );
    // Preview bundle は preview ラベルを付けた PR だけ preview-build.yml で作る。
    expect(
      ci.jobs.build.steps.some((s) => s.run?.includes("preview-smoke.mts")),
    ).toBe(false);
  });
});

describe("CIのテストのログ", () => {
  it("unit・worker 系・browser のテストは失敗したものだけをログに出す", () => {
    // 通ったファイルの一覧や通ったテストの console を流すと、1ジョブで数百行になり、
    // 失敗を調べるエージェントが長いログを読み込む。注釈（github-actions）は残す。
    const steps = [
      ...ci.jobs.unit.steps.filter((s) => s.name === "Run unit tests"),
      ...ci.jobs.workers.steps.filter((s) => s.run?.startsWith("npm run test")),
      ...browser.jobs.shard.steps.filter(
        (s) => s.name === "Check board layout in Chromium",
      ),
    ];
    expect(steps).toHaveLength(5);
    for (const step of steps) {
      expect(step.run).toContain("--reporter=minimal");
      expect(step.run).toContain("--reporter=github-actions");
    }
  });
});

// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

type MiseActionInputs = {
  install_args?: string;
  cache?: boolean;
  cache_max_age_days?: number;
};

type Workflow = {
  jobs?: Record<
    string,
    { steps?: { uses?: string; with?: MiseActionInputs }[] }
  >;
};

const directory = new URL("../workflows/", import.meta.url);

// `uses: jdx/mise-action@<SHA> # v5.x.y` のうち、v5のSHAだけを集める
const miseVersions = readdirSync(directory)
  .filter((name) => name.endsWith(".yml"))
  .flatMap((name) => [
    ...readFileSync(new URL(name, directory), "utf8").matchAll(
      /uses: (jdx\/mise-action@[0-9a-f]{40}) # v5\./g,
    ),
  ])
  .map((m) => m[1]);

// pull_request / push だけで動き、公開物を作らないworkflow。
// それ以外（デプロイ・リリース記録・workflow_run・PR Preview build）は、
// 低信頼の実行が書いたcacheを取り込まないようcacheを使わない。
const cacheableWorkflows = new Set(["ci.yml", "browser.yml", "chromatic.yml"]);

describe("CIのNodeセキュリティ更新と外部ダウンロード", () => {
  for (const name of readdirSync(directory).filter((name) =>
    name.endsWith(".yml"),
  )) {
    const workflow = parse(
      readFileSync(new URL(name, directory), "utf8"),
    ) as Workflow;
    for (const [job, config] of Object.entries(workflow.jobs ?? {})) {
      for (const [index, step] of (config.steps ?? []).entries()) {
        if (!step.uses?.startsWith("jdx/mise-action@")) continue;
        const label = `${name}の${job}（step ${index + 1}）`;

        it(`${label}はGitHub配布の失敗時に別の配布元へ切り替えられるv5を使う`, () => {
          // SHA固定（renovate-config.spec.ts）のため、版はコメントの方で確かめる
          expect(step.uses).toMatch(/^jdx\/mise-action@[0-9a-f]{40}$/);
          expect(miseVersions).toContain(step.uses);
        });

        it(`${label}はmise.tomlで固定したnpmを入れる（Node同梱のnpmを使わない）`, () => {
          const args = step.with?.install_args;
          if (args === undefined) return; // 指定が無ければ mise.toml の全ツールを入れる
          expect(args.split(/\s+/)).toContain("npm:npm");
        });

        if (cacheableWorkflows.has(name)) {
          it(`${label}は毎日cacheを作り直して26系の修正版へ追従する`, () => {
            // mise installは導入済みの26系を優先する。cacheを1日で捨てて、
            // 修正版の公開から1日以内に新しい版を解決する。
            expect(step.with?.cache).not.toBe(false);
            expect(step.with?.cache_max_age_days).toBe(1);
          });
        } else {
          it(`${label}はcacheを使わない`, () => {
            expect(step.with?.cache).toBe(false);
          });
        }
      }
    }
  }
});

describe("CIのChromium準備", () => {
  const workflow = parse(
    readFileSync(new URL("browser.yml", directory), "utf8"),
  ) as {
    jobs: Record<string, { steps: { name?: string; run?: string }[] }>;
  };
  const install = workflow.jobs.shard.steps.find(
    (step) => step.name === "Install Chromium",
  );
  it("ブラウザ本体を先に入れ、起動できないときだけaptからOSの依存を入れる", () => {
    // OSの依存はrunnerイメージにそろっていることが多い。aptは遅さのぶれが大きく（3〜7分）、
    // ミラー障害もあるため、起動を確かめて足りないときだけ取得する。
    const run = install?.run ?? "";
    expect(run).not.toContain("--with-deps");
    expect(
      run.indexOf("npx playwright install chromium"),
    ).toBeGreaterThanOrEqual(0);
    expect(run.indexOf("chromium.launch")).toBeGreaterThan(
      run.indexOf("npx playwright install chromium"),
    );
    expect(run.indexOf("npx playwright install-deps chromium")).toBeGreaterThan(
      run.indexOf("chromium.launch"),
    );
  });
});

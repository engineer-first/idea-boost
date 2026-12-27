// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type PackageRule = {
  matchPackageNames?: string[];
  matchDepNames?: string[];
  rangeStrategy?: string;
  matchUpdateTypes?: string[];
  matchDepTypes?: string[];
  matchManagers?: string[];
  dependencyDashboardApproval?: boolean;
  matchCurrentVersion?: string;
  groupName?: string;
  automerge?: boolean;
  ignoreUnstable?: boolean;
  respectLatest?: boolean;
  allowedVersions?: string;
  minimumGroupSize?: number;
  schedule?: string[];
};

type RenovateConfig = {
  extends?: string[];
  labels?: string[];
  dependencyDashboard?: boolean | { enabled?: boolean };
  schedule?: string[];
  major?: { dependencyDashboardApproval?: boolean; automerge?: boolean };
  packageRules?: PackageRule[];
  vulnerabilityAlerts?: { enabled?: boolean; minimumGroupSize?: number };
  platformAutomerge?: boolean;
  prHourlyLimit?: number;
  minimumReleaseAge?: string;
  lockFileMaintenance?: {
    enabled?: boolean;
    automerge?: boolean;
    minimumReleaseAge?: string | null;
    schedule?: string[];
  };
  customManagers?: {
    managerFilePatterns?: string[];
    matchStrings?: string[];
  }[];
};

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const config: RenovateConfig = JSON.parse(read("renovate.json"));
const rules = config.packageRules ?? [];

type Update = {
  depType?: string;
  manager?: string;
  packageName: string;
  updateType: string;
  currentVersion: string;
};

const regex = (pattern: string) => {
  const m = /^\/(.*)\/$/.exec(pattern);
  return m ? new RegExp(m[1]) : undefined;
};

// Renovateと同じく、条件に当たるルールを上から順に重ねた結果を返す（このテストで使う条件だけを解釈する）。
// matchCurrentVersionは「!/re/」と「/re/」だけを扱う。packageNameはRenovateと同じく別名指定（npm:）の行き先の名前を渡す。
function resolve(u: Update): PackageRule {
  const out: PackageRule = {};
  for (const rule of rules) {
    if (rule.matchDepTypes && !rule.matchDepTypes.includes(u.depType ?? ""))
      continue;
    if (rule.matchManagers && !rule.matchManagers.includes(u.manager ?? ""))
      continue;
    if (
      rule.matchPackageNames &&
      !rule.matchPackageNames.includes(u.packageName)
    )
      continue;
    if (rule.matchUpdateTypes && !rule.matchUpdateTypes.includes(u.updateType))
      continue;
    if (rule.matchCurrentVersion) {
      const negate = rule.matchCurrentVersion.startsWith("!");
      const re = regex(rule.matchCurrentVersion.replace(/^!/, ""));
      if (!re) throw new Error(`未対応の形: ${rule.matchCurrentVersion}`);
      if (re.test(u.currentVersion) === negate) continue;
    }
    Object.assign(out, rule);
  }
  return out;
}

const dep = (
  packageName: string,
  updateType: string,
  currentVersion = "1.2.3",
  depType = "dependencies",
): Update => ({
  depType,
  manager: "npm",
  packageName,
  updateType,
  currentVersion,
});
const devDep = (packageName: string, updateType: string, current = "1.2.3") =>
  dep(packageName, updateType, current, "devDependencies");

describe("Renovateの更新方針 (#395)", () => {
  it("open PR一覧で見分けられるよう、依存更新PRにラベルを付ける", () => {
    expect(config.labels).toContain("dependencies");
  });

  it("どの版も公開から3日たってから取り込む（npm・mise・GitHub Actions）", () => {
    expect(config.minimumReleaseAge).toBe("3 days");
  });

  it("lockfileの推移依存も、npm自身が公開から3日たった版だけを選ぶ", () => {
    // Renovateのlockfileメンテナンスは個々の版の公開日を見ないので、npmのmin-release-ageに任せる
    expect(read(".npmrc")).toMatch(/^min-release-age=3$/m);
  });

  it("lockfileのメンテナンスを週1回行い、必須チェックの成功後に自動で取り込む", () => {
    expect(config.lockFileMaintenance?.enabled).toBe(true);
    expect(config.lockFileMaintenance?.schedule).toEqual(["* 0-8 * * 1"]);
    expect(config.lockFileMaintenance?.automerge).toBe(true);
  });

  it("人が操作する所を作らない。Dashboardを作らず、承認待ちにする更新も無い", () => {
    // 止める更新は enabled: false などのルールで止め、ループが理由と戻す条件をルールに書く
    expect(config.dependencyDashboard).toEqual({ enabled: false });
    // Renovateは設定全体の文字列からこの2つを探し、あればDashboardを閉じずに承認待ちを作る
    const raw = JSON.stringify(config);
    expect(raw).not.toContain('"dependencyDashboardApproval":true');
    expect(raw).not.toContain('"prCreation":"approval"');
  });

  it("公開から3日たった版は時間帯を待たずにPRにする", () => {
    expect(config.schedule).toBeUndefined();
    for (const rule of rules) {
      expect(rule.schedule, JSON.stringify(rule)).toBeUndefined();
    }
  });

  it("1.0以上のパッチ・マイナーは別々の1つのPRにまとめ、必須チェックの成功後に自動マージする", () => {
    const patch = resolve(dep("zod", "patch"));
    const minor = resolve(dep("zod", "minor"));
    expect(patch.groupName).toBeTruthy();
    expect(minor.groupName).toBeTruthy();
    expect(minor.groupName).not.toBe(patch.groupName);
    expect(patch.automerge).toBe(true);
    expect(minor.automerge).toBe(true);
    expect(config.platformAutomerge).not.toBe(false);
  });

  it("本番で動く依存のメジャーと0.xは自動マージせず、エージェントのレビューで取り込む", () => {
    expect(resolve(dep("next", "major")).automerge).not.toBe(true);
    expect(resolve(dep("react", "major")).automerge).not.toBe(true);
    expect(
      resolve(dep("class-variance-authority", "minor", "0.7.1")).automerge,
    ).not.toBe(true);
    expect(
      resolve(dep("class-variance-authority", "patch", "0.7.1")).automerge,
    ).not.toBe(true);
  });

  it("開発にだけ使う依存は、0.xとメジャーもCIが確かめるので自動マージする", () => {
    expect(resolve(devDep("vitest", "major")).automerge).toBe(true);
    expect(resolve(devDep("@biomejs/biome", "major")).automerge).toBe(true);
    expect(resolve(devDep("@ast-grep/cli", "minor", "0.51.0")).automerge).toBe(
      true,
    );
  });

  it("開発用でも本番の成果物・デプロイ・実行環境に効く依存のメジャーは、エージェントがレビューする", () => {
    for (const name of [
      "wrangler",
      "@opennextjs/cloudflare",
      "tailwindcss",
      "@tailwindcss/postcss",
      "@types/node",
      // 別名指定はRenovateが行き先の名前で照合する（@typescript/native → typescript）
      "typescript",
      "@typescript/typescript6",
    ]) {
      expect(resolve(devDep(name, "major")).automerge, name).toBe(false);
    }
  });

  it("別名指定（npm:）の依存は lockfile だけの更新にせず、package.json の範囲ごと上げる", () => {
    // lockfile だけを更新するとき、Renovate は行き先の名前で npm install する（@typescript/native → typescript@7.1.2）。
    // それがルートの typescript（6系の別名）を書き換え、lockfile が package.json と食い違って npm ci が落ちた（#2386）
    const pkg = JSON.parse(read("package.json"));
    const aliases = Object.entries<string>({
      ...pkg.dependencies,
      ...pkg.devDependencies,
    })
      .filter(([, spec]) => spec.startsWith("npm:"))
      .map(([name]) => name);
    expect(aliases.length).toBeGreaterThan(0);
    for (const name of aliases) {
      const bumped = rules.some(
        (r) =>
          r.matchDepNames?.includes(name) &&
          !r.matchPackageNames &&
          !r.matchUpdateTypes &&
          r.rangeStrategy === "bump",
      );
      expect(bumped, name).toBe(true);
    }
  });

  it("OpenNext が next 16.5 に対応したので、next の止めを外し、OpenNext の更新もまとめPRの自動マージに戻す (#1744)", () => {
    // OpenNext 1.20.20 と next 16.5.0 で smoke が緑になったので、止めたルールを残さない。
    const banned = rules.some(
      (r) =>
        r.matchPackageNames?.includes("next") &&
        r.allowedVersions?.includes("16\\.5"),
    );
    expect(banned).toBe(false);
    for (const type of ["patch", "minor"]) {
      const opennext = resolve(devDep("@opennextjs/cloudflare", type));
      expect(opennext.automerge, type).toBe(true);
      expect(opennext.groupName, type).toBe(
        resolve(devDep("vitest", type)).groupName,
      );
    }
  });

  it("作成ボタンのテストの揺れを直したので、Biomeの止めと版の固定を残さない (#2237)", () => {
    for (const type of ["patch", "minor", "major"]) {
      expect(
        resolve(devDep("@biomejs/biome", type, "2.6.11")).allowedVersions,
        type,
      ).toBeUndefined();
    }
    const { devDependencies } = JSON.parse(read("package.json"));
    expect(devDependencies["@biomejs/biome"]).toMatch(/^\^/);
  });

  it("OpenNextがoptional peerにdiff 9系を求める間は、diffを10以降へ上げない (#2569、#2570)", () => {
    // diffはこのpeerを満たすためだけに置いている。10にすると必須チェックの npm ls --all がinvalidで落ちる。
    const lock = JSON.parse(read("package-lock.json"));
    const peer =
      lock.packages["node_modules/@opennextjs/aws"].peerDependencies?.diff;
    const { devDependencies } = JSON.parse(read("package.json"));
    const major = resolve(devDep("diff", "major", "9.0.0"));
    expect(major.allowedVersions).toBe("<10");
    // OpenNextのpeerが変わったら落ちる。止めるルールを外すか、diffを消す（docs/development/dependencies.md）
    expect(peer).toBe("^9.0.0");
    expect(devDependencies.diff).toBe(peer);
  });

  it("overridesの固定版はまとめPRに混ぜず、自動マージせずにエージェントがレビューする", () => {
    const override = resolve(dep("glob", "patch", "10.5.0", "overrides"));
    expect(override.groupName).toBeUndefined();
    expect(override.automerge).toBe(false);
  });

  it("readme-runtimeのassemblyscriptは、カードの作り直しを待たずに自動マージする", () => {
    const asc = resolve({
      manager: "custom.regex",
      packageName: "assemblyscript",
      updateType: "patch",
      currentVersion: "0.28.20",
    });
    expect(asc.automerge).toBe(true);
  });

  it("GitHub ActionsはSHA固定にし、SHA・パッチ・マイナーの更新を自動マージする。メジャーはレビューする", () => {
    expect(config.extends).toContain("helpers:pinGitHubActionDigestsToSemver");
    const action = (updateType: string) =>
      resolve({
        manager: "github-actions",
        depType: "action",
        packageName: "actions/checkout",
        updateType,
        currentVersion: "v7.0.1",
      });
    for (const updateType of ["pinDigest", "digest", "patch", "minor"]) {
      expect(action(updateType).automerge, updateType).toBe(true);
    }
    expect(action("major").automerge).not.toBe(true);
  });

  it("npm本体はpackageManagerとmiseの2か所を同じPRで上げ、パッチ・マイナーは自動マージする", () => {
    const viaPackageJson = resolve(
      dep("npm", "minor", "12.2.3", "packageManager"),
    );
    const viaMise = resolve({
      manager: "mise",
      depType: "tools",
      packageName: "npm",
      updateType: "minor",
      currentVersion: "12.2.3",
    });
    expect(viaPackageJson.groupName).toBe("npm");
    expect(viaMise.groupName).toBe("npm");
    expect(viaPackageJson.automerge).toBe(true);
    expect(
      resolve(dep("npm", "major", "12.2.3", "packageManager")).automerge,
    ).not.toBe(true);
  });

  it("Nodeは偶数のLTSだけを候補にする", () => {
    const node = resolve(dep("node", "major", "26", "tools"));
    const allowed = regex(node.allowedVersions ?? "");
    expect(allowed?.test("28.0.0")).toBe(true);
    expect(allowed?.test("26.14.1")).toBe(true);
    expect(allowed?.test("27.0.0")).toBe(false);
    expect(allowed?.test("29.1.0")).toBe(false);
  });

  it("Wrangler・Vitest plugin・直接のMiniflareは同じPRで更新し、Miniflareの版がずれないようにする (#739)", () => {
    const groups = ["wrangler", "@cloudflare/vitest-plugin", "miniflare"].map(
      (name) => resolve(devDep(name, "patch")).groupName,
    );
    expect(groups[0]).toBeTruthy();
    expect(new Set(groups).size).toBe(1);
  });

  it("Wrangler・Vitest plugin・Miniflareは、パッチ・マイナーの更新が3つそろってからPRを作る (#2326)", () => {
    // 公開から3日の待機は部品ごとに明けるので、Miniflareだけが先に明けると版がずれたPRになる
    for (const name of ["wrangler", "@cloudflare/vitest-plugin", "miniflare"]) {
      for (const type of ["patch", "minor"])
        expect(resolve(devDep(name, type)).minimumGroupSize, name).toBe(3);
      // メジャーは別のブランチになり、3つそろわないことがあるので待たせない
      expect(resolve(devDep(name, "major")).minimumGroupSize).toBeUndefined();
    }
  });

  it("脆弱性の修正PRは1部品だけで出るので、3つそろうのを待たせない (#2326)", () => {
    expect(config.vulnerabilityAlerts?.minimumGroupSize).toBe(1);
  });

  it("Wranglerが同梱するMiniflareはbetaタグの版なので、beta間の更新にも追従する (#739)", () => {
    const miniflare = resolve(devDep("miniflare", "patch"));
    expect(miniflare.ignoreUnstable).toBe(false);
    expect(miniflare.respectLatest).toBe(false);
  });

  it("まとめPRが1時間あたりの作成数の上限で翌朝へ持ち越されないようにする", () => {
    expect(config.prHourlyLimit).toBe(0);
  });

  it("脆弱性アラートからの修正PRを無効にしない", () => {
    expect(config.vulnerabilityAlerts?.enabled).not.toBe(false);
  });
});

describe("道具の版の一か所管理", () => {
  const mise = read("mise.toml");
  const packageManager: string = JSON.parse(
    read("package.json"),
  ).packageManager;

  it("npmの版はpackage.jsonのpackageManagerとmise.tomlのnpm:npmで同じにする", () => {
    const misePinned = /^"npm:npm"\s*=\s*"([^"]+)"/m.exec(mise)?.[1];
    expect(packageManager).toBe(`npm@${misePinned}`);
  });

  it("miseはnpm:npmをnodeより先に書き、Node同梱のnpmより優先させる", () => {
    // miseは先に書いたツールの実行ファイルをPATHの前に置く
    expect(mise.indexOf('"npm:npm"')).toBeGreaterThanOrEqual(0);
    expect(mise.indexOf('"npm:npm"')).toBeLessThan(mise.search(/^node\s*=/m));
  });

  it("CIではpackageManagerに書いたnpmで動いている", () => {
    // npm run から起動されたときだけ、実際に動いたnpmの版がuser agentに入る
    const agent = process.env.npm_config_user_agent;
    if (!process.env.CI || !agent?.startsWith("npm/")) return;
    expect(agent.split(" ")[0]).toBe(packageManager.replace("@", "/"));
  });
});

describe("GitHub Actionsの版", () => {
  const directory = new URL("../workflows/", import.meta.url);
  for (const name of readdirSync(directory).filter((n) => n.endsWith(".yml"))) {
    const uses = [
      ...readFileSync(new URL(name, directory), "utf8").matchAll(
        /uses:\s*(\S+)(.*)$/gm,
      ),
    ];
    it(`${name}のactionはcommit SHAに固定し、版をコメントに残す`, () => {
      for (const [, ref, rest] of uses) {
        if (ref.startsWith("./")) continue;
        expect(ref).toMatch(/@[0-9a-f]{40}$/);
        expect(rest).toMatch(/^\s+# v\d+\.\d+\.\d+$/);
      }
    });
  }
});

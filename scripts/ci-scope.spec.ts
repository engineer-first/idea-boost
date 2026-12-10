// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ciScope } from "./ci-scope.mts";

describe("ciScope: PRの変更ファイルから回す検査を決める", () => {
  const all = { unit: true, build: true, workers: true, smoke: true };

  it("UI の部品を変えたPRは worker テストを回さない", () => {
    expect(ciScope(["features/room/ui/board.tsx"])).toEqual({
      ...all,
      workers: false,
    });
  });

  it("文書・スキル・worker を変えたPRは worker テストを回す", () => {
    expect(
      ciScope([
        "docs/development/testing.md",
        ".agents/skills/write-pr/SKILL.md",
        "workers/api-worker/index.ts",
        "README.md",
      ]),
    ).toEqual(all);
  });

  it("contracts と lib はUIとworkerの両方が読むので全部回す", () => {
    expect(ciScope(["contracts/room.ts"])).toEqual(all);
    expect(ciScope(["lib/time.ts"])).toEqual(all);
  });

  it("依存とビルド設定の変更は全部回す", () => {
    expect(ciScope(["package-lock.json"])).toEqual(all);
  });

  it("docs/ の文書だけのPRは unit・build も省く（lint は回す）", () => {
    expect(
      ciScope(["docs/development/testing.md", "docs/adr/0050-x.md"]),
    ).toEqual({ unit: false, build: false, workers: false, smoke: false });
  });

  it("テストが読む文書（docs/site・DESIGN.md）・ルートの文書・エージェント指示・workflow を含むPRは unit と build を回す", () => {
    // docs/site は docs-site-links.spec、DESIGN.md は画面とトークンの spec、
    // .claude/hooks と .github/scripts の spec は指示書と workflow を読む。
    for (const file of [
      "docs/site/index.html",
      "DESIGN.md",
      "README.md",
      "AGENTS.md",
      ".agents/skills/write-pr/SKILL.md",
      ".claude/hooks/verify-on-stop.mjs",
      ".github/workflows/deploy.yml",
    ])
      expect(ciScope(["docs/prd.md", file]), file).toMatchObject({
        unit: true,
        build: true,
      });
  });

  it("依存・ツールの版を変えたPRは、マージ前にビルドした Worker を起動する smoke を回す", () => {
    // next 16.5.0（#1741）は build と unit を通ったが、OpenNext 上で全ページが 500 になった。
    for (const file of [
      "package.json",
      "package-lock.json",
      "mise.toml",
      ".npmrc",
      "open-next.config.ts",
      "next.config.ts",
      "wrangler.jsonc",
      "workers/wrangler.jsonc",
      "scripts/smoke-test.sh",
    ])
      expect(ciScope([file]).smoke, file).toBe(true);
  });

  it("Worker に入るコードを変えたPRも smoke を回す", () => {
    for (const file of [
      "app/page.tsx",
      "features/room/ui/board.tsx",
      "contracts/room.ts",
      "workers/api-worker/index.ts",
    ])
      expect(ciScope([file]).smoke, file).toBe(true);
  });

  it("文書・エージェント指示・CI 以外の workflow・Renovate の設定だけのPRは smoke を省く", () => {
    // ビルドした Worker の中身が変わらない。develop へのマージ後の smoke が拾う。
    expect(
      ciScope([
        "docs/development/testing.md",
        ".agents/skills/write-pr/SKILL.md",
        ".github/workflows/deploy.yml",
        "renovate.json",
        "README.md",
      ]).smoke,
    ).toBe(false);
  });

  it("browser は PR で回さない（本番の便の前で回す）ので、判定に含めない", () => {
    expect(ciScope(["tests/browser/landing.spec.ts"])).not.toHaveProperty(
      "browser",
    );
  });

  it("D1 の図と検証用の scripts は worker テストを回し、smoke は省く", () => {
    for (const file of [
      "scripts/build-d1-schema.mts",
      "scripts/verification-config.mts",
    ])
      expect(ciScope([file]), file).toMatchObject({
        workers: true,
        smoke: false,
      });
    expect(ciScope([".tbls/d1.yml"])).toMatchObject({
      workers: false,
      smoke: false,
    });
    expect(ciScope(["scripts/preview-bundle.mts"])).toMatchObject({
      workers: true,
    });
  });

  it("一覧にない場所の変更は安全側に倒して全部回す", () => {
    expect(ciScope(["unknown/new-area.ts"])).toEqual(all);
  });

  it("変更ファイルが取れないときは安全側に倒して全部回す", () => {
    expect(ciScope([])).toEqual(all);
  });
});

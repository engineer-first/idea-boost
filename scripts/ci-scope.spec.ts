// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ciScope } from "./ci-scope.mts";

describe("ciScope: PRの変更ファイルから回す検査を決める", () => {
  it("UI の部品を変えたPRは browser を回し、worker テストは回さない", () => {
    expect(ciScope(["features/room/ui/board.tsx"])).toEqual({
      browser: true,
      workers: false,
      smoke: true,
    });
  });

  it("文書・スキル・worker だけを変えたPRは browser を回さない", () => {
    expect(
      ciScope([
        "docs/development/testing.md",
        ".agents/skills/write-pr/SKILL.md",
        "workers/api-worker/index.ts",
        "README.md",
      ]),
    ).toEqual({ browser: false, workers: true, smoke: true });
  });

  it("contracts と lib はUIとworkerの両方が読むので両方を回す", () => {
    expect(ciScope(["contracts/room.ts"])).toEqual({
      browser: true,
      workers: true,
      smoke: true,
    });
    expect(ciScope(["lib/time.ts"])).toEqual({
      browser: true,
      workers: true,
      smoke: true,
    });
  });

  it("依存とビルド設定の変更は両方を回す", () => {
    expect(ciScope(["package-lock.json"])).toEqual({
      browser: true,
      workers: true,
      smoke: true,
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

  it("browser 検査自体の workflow とテストを変えたPRは browser を回す", () => {
    expect(ciScope([".github/workflows/browser.yml"]).browser).toBe(true);
    expect(ciScope(["tests/browser/landing.spec.ts"]).browser).toBe(true);
    expect(ciScope([".github/workflows/deploy.yml"]).browser).toBe(false);
  });

  it("Storybook の build と browser テストが読む scripts・図の設定を変えたPRは browser も回す", () => {
    for (const file of [
      "scripts/build-d1-schema.mts",
      "scripts/build-room-do-schema.mts",
      "scripts/build-dependency-diagrams.mts",
      "scripts/verification-config.mts",
      "scripts/verification-process.mts",
    ])
      expect(ciScope([file]), file).toMatchObject({
        browser: true,
        workers: true,
      });
    expect(ciScope([".tbls/d1.yml"])).toMatchObject({
      browser: true,
      workers: false,
    });
    expect(ciScope(["scripts/preview-bundle.mts"])).toMatchObject({
      browser: false,
      workers: true,
    });
  });

  it("一覧にない場所の変更は安全側に倒して両方を回す", () => {
    expect(ciScope(["unknown/new-area.ts"])).toEqual({
      browser: true,
      workers: true,
      smoke: true,
    });
  });

  it("変更ファイルが取れないときは安全側に倒して両方を回す", () => {
    expect(ciScope([])).toEqual({ browser: true, workers: true, smoke: true });
  });
});

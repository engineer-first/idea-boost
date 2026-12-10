// 変更したファイルに関係するテストを、import を逆にたどって選ぶ。
// vitest related は全テストを変換してから選ぶので 1 ファイルでも十数秒かかる。
// hooks で毎回回すため、文字列の import だけを見る速い近似を使う。
import { describe, expect, it } from "vitest";
import { findRelatedSpecs } from "./related-specs.mts";

function sources(files: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(files));
}

describe("findRelatedSpecs", () => {
  it("直接 import しているテストを選ぶ", () => {
    const files = sources({
      "lib/a.ts": "export const a = 1;\n",
      "lib/a.spec.ts": 'import { a } from "./a";\n',
      "lib/b.spec.ts": 'import { b } from "./b";\n',
      "lib/b.ts": "export const b = 1;\n",
    });
    expect(findRelatedSpecs(["lib/a.ts"], files)).toEqual(["lib/a.spec.ts"]);
  });

  it("間に挟まるファイルを越えて、@/ の import もたどる", () => {
    const files = sources({
      "lib/a.ts": "export const a = 1;\n",
      "features/x/logic/use-x.ts": 'import { a } from "@/lib/a";\n',
      "features/x/ui/x-view.tsx":
        'import { useX } from "../logic/use-x";\nexport function XView() {}\n',
      "features/x/ui/x-view.spec.tsx": 'import { XView } from "./x-view";\n',
    });
    expect(findRelatedSpecs(["lib/a.ts"], files)).toEqual([
      "features/x/ui/x-view.spec.tsx",
    ]);
  });

  it("index と拡張子つきの import、vi.mock・動的 import も依存として数える", () => {
    const files = sources({
      "lib/dir/index.ts": "export const d = 1;\n",
      "lib/dir.spec.ts": 'import { d } from "./dir";\n',
      "scripts/tool.mts": "export const t = 1;\n",
      "scripts/tool.spec.ts": 'const m = await import("./tool.mts");\n',
      "lib/c.ts": "export const c = 1;\n",
      "lib/mocked.spec.ts": 'vi.mock("./c", () => ({}));\n',
    });
    expect(
      findRelatedSpecs(
        ["lib/dir/index.ts", "scripts/tool.mts", "lib/c.ts"],
        files,
      ),
    ).toEqual([
      "lib/dir.spec.ts",
      "lib/mocked.spec.ts",
      "scripts/tool.spec.ts",
    ]);
  });

  it("変更したテストそのものと、同じ名前のテスト（シェルや CSS の隣）を選ぶ", () => {
    const files = sources({
      "lib/a.spec.ts": "it('x', () => {});\n",
      "scripts/format-file.spec.ts":
        'const script = "scripts/format-file.sh";\n',
      "features/x/ui/card.module.css.spec.ts": "",
    });
    expect(
      findRelatedSpecs(["lib/a.spec.ts", "scripts/format-file.sh"], files),
    ).toEqual(["lib/a.spec.ts", "scripts/format-file.spec.ts"]);
  });

  it("リポジトリの根からのパスで変えたファイルを名指ししているテストを選ぶ", () => {
    const files = sources({
      ".claude/hooks/guard.spec.ts":
        'const hook = join(process.cwd(), ".claude/hooks/guard-git-bypass.sh");\n',
      "scripts/git-hooks.spec.ts": 'cpSync(join(root, ".githooks"), dir);\n',
      "lib/other.spec.ts": "it('x', () => {});\n",
    });
    expect(
      findRelatedSpecs(
        [".claude/hooks/guard-git-bypass.sh", ".githooks/pre-push"],
        files,
      ),
    ).toEqual([".claude/hooks/guard.spec.ts", "scripts/git-hooks.spec.ts"]);
  });

  it("import が循環していても止まる", () => {
    const files = sources({
      "lib/a.ts": 'import { b } from "./b";\n',
      "lib/b.ts": 'import { a } from "./a";\n',
      "lib/b.spec.ts": 'import { b } from "./b";\n',
    });
    expect(findRelatedSpecs(["lib/a.ts"], files)).toEqual(["lib/b.spec.ts"]);
  });

  it("関係のない変更ではテストを選ばない", () => {
    const files = sources({
      "lib/a.ts": "export const a = 1;\n",
      "lib/a.spec.ts": 'import { a } from "./a";\n',
    });
    expect(findRelatedSpecs(["docs/README.md"], files)).toEqual([]);
  });
});

// @vitest-environment node

import { execSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkAgentHarness } from "./check-agent-harness.mts";

const roots: string[] = [];

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "agent-harness-"));
  roots.push(root);
  write(root, "AGENTS.md", "# Instructions\n");
  write(root, "package.json", '{"scripts":{"test":"vitest"}}\n');
  symlinkSync("AGENTS.md", join(root, "CLAUDE.md"));
  write(
    root,
    ".agents/skills/example/SKILL.md",
    "---\nname: example\ndescription: Example workflow\ndisable-model-invocation: true\n---\n\n[Guide](references/guide.md#usage)\n",
  );
  write(root, ".agents/skills/example/references/guide.md", "# Guide\n");
  mkdirSync(join(root, ".claude/skills"), { recursive: true });
  symlinkSync(
    "../../.agents/skills/example",
    join(root, ".claude/skills/example"),
  );
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe("共有スキルの配布検査", () => {
  it("正本・相対symlink・参照が揃い、Claude用frontmatterもある構成を受理する", () => {
    expect(checkAgentHarness(fixture())).toEqual([]);
  });

  it("CLAUDE.mdをコピーへ置き換えると失敗する", () => {
    const root = fixture();
    rmSync(join(root, "CLAUDE.md"));
    write(root, "CLAUDE.md", "# Instructions\n");
    expect(checkAgentHarness(root)).toContainEqual(
      expect.stringContaining("CLAUDE.md"),
    );
  });

  it("Claudeのリンク欠落と古いスキルのリンクを検知する", () => {
    const root = fixture();
    rmSync(join(root, ".claude/skills/example"));
    symlinkSync(
      "../../.agents/skills/deleted",
      join(root, ".claude/skills/deleted"),
    );
    const errors = checkAgentHarness(root);
    expect(errors).toContainEqual(
      expect.stringContaining(".claude/skills/example"),
    );
    expect(errors).toContainEqual(
      expect.stringContaining(".claude/skills/deleted"),
    );
  });

  it("別の実体や個人PCを指す絶対リンクを拒否する", () => {
    const root = fixture();
    rmSync(join(root, ".claude/skills/example"));
    symlinkSync(
      join(root, ".agents/skills/example"),
      join(root, ".claude/skills/example"),
    );
    expect(checkAgentHarness(root)).toContainEqual(
      expect.stringContaining(".claude/skills/example"),
    );
  });

  it.each([
    "---\nname: wrong\ndescription: Example\n---\n",
    "---\nname: example\ndescription: ''\n---\n",
    "---\nname: [\n---\n",
    "# Missing frontmatter\n",
  ])("探索に使えないfrontmatterを検知する: %s", (content) => {
    const root = fixture();
    write(root, ".agents/skills/example/SKILL.md", content);
    expect(checkAgentHarness(root)).toContainEqual(
      expect.stringContaining("example/SKILL.md"),
    );
  });

  it("SKILL.mdと付属文書からのリンク切れを検知する", () => {
    const root = fixture();
    rmSync(join(root, ".agents/skills/example/references/guide.md"));
    write(
      root,
      ".agents/skills/example/references/next.md",
      "[Missing](missing.md)\n",
    );
    const errors = checkAgentHarness(root);
    expect(errors).toContainEqual(
      expect.stringContaining("references/guide.md"),
    );
    expect(errors).toContainEqual(expect.stringContaining("missing.md"));
  });

  it("コード例内のリンク・外部URL・ページ内アンカーをファイルとして検査しない", () => {
    const root = fixture();
    write(
      root,
      ".agents/skills/example/references/guide.md",
      "[Web](https://example.test/a)\n[Section](#usage)\n`[Example](missing.md)`\n\n```md\n[Example](missing.md)\n```\n",
    );
    expect(checkAgentHarness(root)).toEqual([]);
  });

  it("空の正本ディレクトリを正常な配布として扱わない", () => {
    const root = fixture();
    rmSync(join(root, ".agents/skills"), { recursive: true });
    expect(checkAgentHarness(root)).toContainEqual(
      expect.stringContaining(".agents/skills"),
    );
  });
});

describe("指示書の鮮度の検査", () => {
  it("AGENTS.md・docs/loop・.claude/agents が指す npm script・パス・リンクの実在を確かめる", () => {
    const root = fixture();
    write(root, "scripts/real.sh", "");
    write(root, "AGENTS.md", "`npm run test` と `npm run gone` を回す。\n");
    write(
      root,
      "docs/loop/prompts/build.md",
      "`scripts/real.sh` と `scripts/missing.sh` を使う。[README](../README.md)\n",
    );
    write(
      root,
      ".claude/agents/reviewer.md",
      "---\nname: reviewer\ndescription: x\n---\n```sh\nnpm run -s lint:gone\n```\n",
    );
    const errors = checkAgentHarness(root);
    expect(errors).toContainEqual(
      expect.stringContaining("AGENTS.md: npm run gone"),
    );
    expect(errors).toContainEqual(
      expect.stringContaining("scripts/missing.sh"),
    );
    expect(errors).toContainEqual(expect.stringContaining("../README.md"));
    expect(errors).toContainEqual(
      expect.stringContaining(".claude/agents/reviewer.md: npm run lint:gone"),
    );
    expect(errors.join("\n")).not.toContain("scripts/real.sh");
    expect(errors.join("\n")).not.toContain("npm run test");
  });

  it("git が無視する手元の生成物（.dev.vars など）は、無くても止めない", () => {
    const root = fixture();
    execSync("git init --quiet", { cwd: root });
    write(root, ".gitignore", "workers/.dev.vars\n");
    write(
      root,
      "docs/loop/README.md",
      "`workers/.dev.vars` に書く。`npm run test.` で確かめる。\n",
    );
    expect(checkAgentHarness(root)).toEqual([]);
  });

  it("書き換える前提の形（<…>・*・{…}）のパスは確かめない", () => {
    const root = fixture();
    write(
      root,
      "docs/loop/prompts/build.md",
      "`scripts/*.mts`・`docs/loop/prompts/<ループ名>.md`・`public/landing/mood-{a,b}.webp`・`npm run <script>`\n",
    );
    expect(checkAgentHarness(root)).toEqual([]);
  });

  it("AGENTS.md より先に読まれる指示ファイルをルートに置かない", () => {
    const root = fixture();
    write(root, ".hermes.md", "# x\n");
    write(root, "AGENTS.override.md", "# x\n");
    const errors = checkAgentHarness(root);
    expect(errors).toContainEqual(expect.stringContaining(".hermes.md"));
    expect(errors).toContainEqual(
      expect.stringContaining("AGENTS.override.md"),
    );
  });
});

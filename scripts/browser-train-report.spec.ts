// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  type BrowserReport,
  classifyBrowserRuns,
  culpritCommits,
  failedFiles,
} from "./browser-train-report.mts";

const report = (
  files: Record<string, Record<string, "passed" | "failed">>,
): BrowserReport => ({
  testResults: Object.entries(files).map(([name, tests]) => ({
    name: `/work/repo/${name}`,
    status: Object.values(tests).includes("failed") ? "failed" : "passed",
    assertionResults: Object.entries(tests).map(([fullName, status]) => ({
      fullName,
      status,
    })),
  })),
});

describe("classifyBrowserRuns: 便の前の browser を1回やり直し、揺れと本物を分ける", () => {
  const first = report({
    "tests/browser/home.spec.ts": { 参加: "failed", 作成: "passed" },
    "tests/browser/board.spec.ts": { 投票: "failed" },
    "tests/browser/lobby.spec.ts": { 待合: "passed" },
  });

  it("やり直しで通ったテストは揺れ、また落ちたテストは本物にする", () => {
    const rerun = report({
      "tests/browser/home.spec.ts": { 参加: "passed", 作成: "passed" },
      "tests/browser/board.spec.ts": { 投票: "failed" },
    });
    expect(classifyBrowserRuns(first, rerun)).toEqual({
      real: [{ file: "tests/browser/board.spec.ts", test: "投票" }],
      flaky: [{ file: "tests/browser/home.spec.ts", test: "参加" }],
    });
  });

  it("やり直しの結果に無いテスト（ファイルごと落ちた）は本物に倒す", () => {
    expect(classifyBrowserRuns(first, report({})).real).toHaveLength(2);
    expect(classifyBrowserRuns(first, undefined).real).toHaveLength(2);
  });

  it("1回目に通り、やり直しで落ちたテストも揺れに数える（本物は2回とも落ちたものだけ）", () => {
    const rerun = report({
      "tests/browser/home.spec.ts": { 参加: "failed", 作成: "failed" },
      "tests/browser/board.spec.ts": { 投票: "passed" },
    });
    expect(classifyBrowserRuns(first, rerun)).toEqual({
      real: [{ file: "tests/browser/home.spec.ts", test: "参加" }],
      flaky: [
        { file: "tests/browser/board.spec.ts", test: "投票" },
        { file: "tests/browser/home.spec.ts", test: "作成" },
      ],
    });
  });

  it("落ちたテストのあるファイルだけをやり直しに渡す", () => {
    expect(failedFiles(first)).toEqual([
      "tests/browser/board.spec.ts",
      "tests/browser/home.spec.ts",
    ]);
  });
});

describe("culpritCommits: 落ちた spec と前の便からの commit の変更ファイルを突き合わせ、原因の候補を出す", () => {
  const repo: Record<string, string> = {
    "features/entry/entry.module.css": ".join {}",
    "features/entry/join-view.tsx": `import s from "./entry.module.css";`,
    "features/entry/join-view.stories.tsx": `import { J } from "./join-view";\nconst meta = { title: "Home/Join" };`,
    "features/board/board.tsx": "export const B = 1;",
    "tests/browser/home.spec.ts": `const u = "iframe.html?id=home-join--default";`,
    "tests/browser/board.spec.ts": `import { B } from "@/features/board/board";`,
  };
  const files = Object.keys(repo);
  const read = (p: string) => repo[p] ?? "";
  const commits = [
    {
      sha: "aaa1111",
      subject: "ホームの参加欄を詰める (#2037)",
      files: ["features/entry/entry.module.css"],
    },
    {
      sha: "bbb2222",
      subject: "ボードを直す (#2038)",
      files: ["features/board/board.tsx"],
    },
    { sha: "ccc3333", subject: "文書 (#2039)", files: ["docs/README.md"] },
    {
      sha: "ddd4444",
      subject: "chore(deps): update (#2040)",
      files: ["package-lock.json"],
    },
  ];

  it("落ちた spec の画面に触れた commit を候補にし、全体に効く変更は最後に並べる", () => {
    expect(
      culpritCommits(commits, ["tests/browser/home.spec.ts"], files, read),
    ).toEqual([
      {
        sha: "aaa1111",
        subject: "ホームの参加欄を詰める (#2037)",
        pr: 2037,
        specs: ["tests/browser/home.spec.ts"],
        distance: 2,
        broad: false,
      },
      {
        sha: "ddd4444",
        subject: "chore(deps): update (#2040)",
        pr: 2040,
        specs: ["tests/browser/home.spec.ts"],
        distance: 0,
        broad: true,
      },
    ]);
  });

  it("画面に近い（import の段数が小さい）commit から並べる", () => {
    const near = {
      sha: "eee5555",
      subject: "ホームの参加の部品を直す (#2041)",
      files: ["features/entry/join-view.tsx"],
    };
    expect(
      culpritCommits(
        [...commits, near],
        ["tests/browser/home.spec.ts"],
        files,
        read,
      ).map((c) => [c.pr, c.distance]),
    ).toEqual([
      [2041, 1],
      [2037, 2],
      [2040, 0],
    ]);
  });
});

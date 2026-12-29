// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  addDocument,
  analyzeSession,
  documentsInOutput,
  estimateTokens,
  type Row,
  readCategory,
  summarizeReads,
  summarizeStartup,
} from "./context-usage.mts";

const usage = (tokens: number): Row => ({
  type: "assistant",
  message: {
    usage: {
      input_tokens: 2,
      cache_creation_input_tokens: tokens - 12,
      cache_read_input_tokens: 10,
    },
  },
});

const call = (id: string, name: string, input: object): Row => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id, name, input }] },
});

const result = (id: string, content: string): Row => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, content }] },
});

const REASON = "決めた理由を、後から読む人が追える長さで書く。".repeat(4);

describe("セッションに入る量の測定", () => {
  it("起動時は、最初の応答の usage を実測とし、それより前に載った物だけを内訳にする", () => {
    const session = analyzeSession(
      [
        {
          type: "attachment",
          timestamp: "2026-12-29T00:00:00Z",
          attachment: { type: "skill_listing" },
          rendered: [{ content: "a".repeat(1000) }],
        },
        {
          type: "attachment",
          attachment: {
            type: "instructions",
            files: [
              { type: "Project", content: "あ".repeat(100) },
              { type: "User", content: "い".repeat(10) },
            ],
          },
          rendered: [{ content: "x" }],
        },
        usage(48_000),
        {
          type: "attachment",
          attachment: { type: "skill_listing" },
          rendered: [{ content: "後から載った物" }],
        },
        usage(90_000),
      ],
      "ループ",
    );

    expect(session?.first).toBe(48_000);
    expect(session?.parts).toEqual({
      "skill の一覧": estimateTokens("a".repeat(1000)),
      "リポジトリの指示書（AGENTS.md）": estimateTokens("あ".repeat(100)),
      "~/.claude/rules": estimateTokens("い".repeat(10)),
    });
  });

  it("応答が無いまま終わった会話は数えない", () => {
    expect(analyzeSession([], "ループ")).toBeUndefined();
  });

  it("道具の出力の中の文書の行だけを数え、コードや、たまたま同じ 1 行は数えない", () => {
    const lines = new Map<string, string>();
    addDocument(lines, "docs/adr/0001-a.md", `# ADR\n${REASON}\n`);
    addDocument(lines, "DESIGN.md", "色は役割の名前で書き、直書きしない。\n");
    addDocument(lines, "features/a.ts", "const notADocument = 1;\n");

    expect(
      documentsInOutput(
        [
          `     3\t${REASON}`,
          "DESIGN.md:12:色は役割の名前で書き、直書きしない。",
          "const notADocument = 1;",
          "Tests  2106 passed (2106)",
          "# ADR",
        ].join("\n"),
        lines,
      ),
    ).toEqual({
      "ADR 本文": estimateTokens(`${REASON}\n`),
    });
  });

  it("Skill で読んだ本文は、その skill の量に数える", () => {
    const session = analyzeSession(
      [
        usage(100),
        call("4", "Skill", { skill: "verify" }),
        result("4", "Launching skill: verify"),
        {
          type: "user",
          sourceToolUseID: "4",
          message: { content: [{ type: "text", text: "skill の本文" }] },
        },
      ],
      "人が見る会話",
    );

    expect(session?.reads).toEqual([
      { category: "skill: verify", tokens: estimateTokens("skill の本文") },
    ]);
  });

  it("同じ会話で 2 回読んでも、会話の数は 1 と数える", () => {
    const base = { startedAt: 0, kind: "ループ", parts: {} } as const;
    const read = (tokens: number) => ({ category: "用語集", tokens });
    const sessions = [
      { ...base, first: 10, reads: [read(100), read(300)] },
      { ...base, first: 30, reads: [read(200)] },
      { ...base, first: 20, reads: [] },
    ];

    expect(summarizeReads(sessions)).toEqual([
      {
        category: "用語集",
        sessions: 2,
        count: 3,
        medianTokens: 200,
        totalTokens: 600,
      },
    ]);
    expect(summarizeStartup(sessions).measured).toBe(20);
  });

  it.each([
    ["/w/idea/.claude/skills/verify/SKILL.md", "skill: verify"],
    ["docs/loop/prompts/build.md", "docs/loop/prompts/build.md"],
    ["docs/adr/index.md", "ADR の一覧"],
    ["docs/development/testing.md", "docs/development/testing.md"],
    ["features/room/index.ts", undefined],
  ])("%s の種類は %s", (path, category) => {
    expect(readCategory(path)).toBe(category);
  });
});

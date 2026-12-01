import { decompressFromEncodedURIComponent } from "lz-string";
import { describe, expect, it } from "vitest";
import { reflectionSharedFixture } from "@/contracts/outcome-reflection.fixture";
import {
  AI_HANDOFF_PURPOSES,
  AI_HANDOFF_SERVICES,
  buildAiHandoffPrompt,
  getAiHandoffBriefServices,
  getAiHandoffLink,
} from "./ai-handoff";

const shared = reflectionSharedFixture({
  sources: [
    ...reflectionSharedFixture().sources,
    {
      id: "idea-mapping:note-secret-id",
      label: "アイデアの共有付箋",
      content: "空きコマ掲示板",
      scene: "idea-mapping",
    },
  ],
});

describe("buildAiHandoffPrompt", () => {
  it.each(AI_HANDOFF_PURPOSES)(
    "目的 %s の依頼文に、決定内容・共有付箋・補足条件を入れ、付箋の ID は入れない",
    (purpose) => {
      const prompt = buildAiHandoffPrompt(purpose, shared, "ja");
      expect(prompt).toContain("空きコマに一緒に勉強する仲間が見つからない");
      expect(prompt).toContain("空きコマに学び合う仲間と出会える勉強マッチ");
      expect(prompt).toContain("空きコマ掲示板");
      expect(prompt).toContain("学生");
      expect(prompt).not.toContain("note-secret-id");
      expect(prompt).not.toContain("decision-1");
    },
  );

  it("ミニ実験の準備では、24 時間で試せる実験の質問や告知文を頼み、案への賛否は聞かせない", () => {
    expect(AI_HANDOFF_PURPOSES).toContain("experiment");
    const prompt = buildAiHandoffPrompt("experiment", shared, "ja");
    expect(prompt).toContain("24時間");
    expect(prompt).toContain("5人に聞く");
    expect(prompt).toMatch(/使いたいか.*聞かない/);
  });

  it("英語では英語の指示にし、参加者の書いた本文は原文のまま入れる", () => {
    const prompt = buildAiHandoffPrompt("pitch", shared, "en");
    expect(prompt).toMatch(/^The following/);
    expect(prompt).toContain("空きコマ掲示板");
  });

  it("共有付箋が多いときは決定内容を残して付箋を省き、省いたことを書く", () => {
    const many = reflectionSharedFixture({
      sources: [
        ...reflectionSharedFixture().sources,
        ...Array.from({ length: 200 }, (_, index) => ({
          id: `problem-grouping:${index}`,
          label: "課題の共有付箋",
          content: `長い付箋${index}`.padEnd(40, "あ"),
          scene: "problem-grouping" as const,
        })),
      ],
    });
    const prompt = buildAiHandoffPrompt("competition", many, "ja");
    expect(prompt).toContain("空きコマに学び合う仲間と出会える勉強マッチ");
    expect(prompt).toContain("長い付箋0");
    expect(prompt).not.toContain("長い付箋199");
    expect(prompt).toContain("一部の共有付箋を省いています");
    expect(prompt.length).toBeLessThan(2600);
  });
});

describe("getAiHandoffLink", () => {
  it("ChatGPT は q に文を入れて開き、送信まで進む", () => {
    expect(getAiHandoffLink("chatgpt", "競合を調べて")).toEqual({
      href: `https://chatgpt.com/?q=${encodeURIComponent("競合を調べて")}`,
      delivery: "send",
    });
  });

  it.each([
    ["claude", "https://claude.ai/new?q="],
    ["v0", "https://v0.app/chat?q="],
    ["bolt", "https://bolt.new/?prompt="],
  ] as const)("%s は入力欄に文を入れた状態で開く", (service, base) => {
    expect(getAiHandoffLink(service, "a b&c")).toEqual({
      href: `${base}a%20b%26c`,
      delivery: "fill",
    });
  });

  it.each([
    ["gemini", "https://gemini.google.com/app"],
    ["stitch", "https://stitch.google.com/"],
    ["gamma", "https://gamma.app/create/generate"],
    ["genspark", "https://www.genspark.ai/ai_slides"],
    ["canva", "https://www.canva.com/ai/"],
  ] as const)(
    "%s は文を渡す URL が無いため、トップを開いて貼り付けてもらう",
    (service, home) => {
      expect(getAiHandoffLink(service, "競合を調べて")).toEqual({
        href: home,
        delivery: "paste",
      });
    },
  );

  it("Lovable は #prompt に文を入れ、入力欄に入れた状態で開く", () => {
    expect(getAiHandoffLink("lovable", "a b&c")).toEqual({
      href: "https://lovable.dev/#prompt=a%20b%26c",
      delivery: "fill",
    });
  });

  it("Figma Make は文を圧縮して #prompt に入れ、入力欄に入れた状態で開く", () => {
    const link = getAiHandoffLink("figma-make", "画面のたたき台を作って");
    expect(link.delivery).toBe("fill");
    const [base, encoded] = link.href.split("#prompt=");
    expect(base).toBe("https://www.figma.com/make/new");
    expect(decompressFromEncodedURIComponent(encoded)).toBe(
      "画面のたたき台を作って",
    );
  });

  it("URL が長すぎるときは文を URL に入れず、トップを開いて貼り付けてもらう", () => {
    // 2000 文字の日本語は約 1.8 万文字の URL になる。
    const long = "あ".repeat(2000);
    expect(getAiHandoffLink("claude", long)).toEqual({
      href: "https://claude.ai/new",
      delivery: "paste",
    });
    expect(getAiHandoffLink("chatgpt", long).delivery).toBe("send");
    expect(getAiHandoffLink("chatgpt", "あ".repeat(3000))).toEqual({
      href: "https://chatgpt.com/",
      delivery: "paste",
    });
  });

  it("どの行き先も https の公式ドメインだけを開く", () => {
    for (const service of AI_HANDOFF_SERVICES) {
      const { href } = getAiHandoffLink(service, "x");
      expect(new URL(href).protocol).toBe("https:");
    }
  });
});

describe("getAiHandoffBriefServices", () => {
  it.each([
    ["モックアップ", "stitch"],
    ["募集ページの画面のモック（スマホ）", "stitch"],
    ["Mockup", "stitch"],
    ["説明するスライド", "gamma"],
    ["Explanatory slides", "gamma"],
    ["作業者への事後聞き取り用の質問リスト", "chatgpt"],
    ["ホワイトボード用テンプレート", "chatgpt"],
    ["Screening questions", "chatgpt"],
    ["Screener survey for participants", "chatgpt"],
    ["Mobile screens", "stitch"],
    ["質問リスト（試作画面を見せながら聞く）", "chatgpt"],
    ["Mock interview script", "chatgpt"],
    ["画面の流れを説明するスライド", "gamma"],
  ] as const)("「%s」の制作依頼文は %s を先頭にすすめる", (artifact, first) => {
    expect(getAiHandoffBriefServices(artifact)[0]).toBe(first);
  });

  it("モックアップは画面を作る AI を並べ、取り違えても困らないよう最後に ChatGPT を残す", () => {
    expect(getAiHandoffBriefServices("モックアップ")).toEqual([
      "stitch",
      "figma-make",
      "v0",
      "lovable",
      "bolt",
      "chatgpt",
    ]);
  });
});

// AI アシスタントが IdeaBoost を正しく紹介できるよう、LP の中身を llms.txt で渡す（#1042）。
import { describe, expect, it } from "vitest";
import { getGuide } from "./guide-content";
import { getLandingContent } from "./landing-content";
import { getLandingLlmsText } from "./landing-llms-text";
import { TEAM_CHANNELS } from "./team-channels";
import { getIndexVideos, TEAM_YOUTUBE_CHANNEL_URL } from "./team-videos";

const ja = getLandingContent("ja").landingCopy;
const en = getLandingContent("en").landingCopy;

describe("llms.txt", () => {
  const text = getLandingLlmsText();

  it("llmstxt.org の形で、名前の見出しと要約の引用から始める", () => {
    const lines = text.split("\n");
    expect(lines[0]).toBe("# Idea Boost");
    expect(lines[1]).toBe("");
    // 1文目は一言（何のツールか）、2文目はキャッチコピー。
    expect(lines[2]).toBe(`> ${ja.tagline}。${ja.description}`);
    expect(ja.description.startsWith(ja.slogan)).toBe(true);
  });

  it("進め方・機能・始め方・よくある質問を LP と同じ文言で載せる", () => {
    for (const step of ja.steps) {
      expect(text).toContain(`${step.title}：${step.description}`);
    }
    for (const item of ja.features.items) {
      expect(text).toContain(`${item.title}：${item.description}`);
    }
    for (const step of ja.gettingStarted.steps) {
      expect(text).toContain(`${step.title}：${step.description}`);
    }
    for (const item of ja.faq.items) {
      expect(text).toContain(`- ${item.question} ${item.answer}`);
    }
  });

  it("日本語と英語の LP、保存とプライバシー、利用規約、セキュリティとデータの扱いへのリンクを示す", () => {
    expect(text).toContain("](https://ideaboost.dev): ");
    expect(text).toContain("](https://ideaboost.dev/en): ");
    expect(text).toContain("](https://ideaboost.dev/privacy): ");
    expect(text).toContain("](https://ideaboost.dev/terms): ");
    expect(text).toContain("](https://ideaboost.dev/security): ");
  });

  it("解説ページへのリンクを示す", () => {
    expect(text).toContain("](https://ideaboost.dev/guides/hackathon-idea): ");
    expect(text).toContain(
      "](https://ideaboost.dev/en/guides/hackathon-idea): ",
    );
  });

  it("ブレストツールの比較ページへのリンクを示す", () => {
    expect(text).toContain(
      "](https://ideaboost.dev/guides/online-brainstorming-tools): ",
    );
  });

  it("要約の直後に、Miro・FigJam との違いを置く", () => {
    const afterSummary = text.split("\n").slice(3, 6).join("\n");
    expect(afterSummary).toContain("Miro");
    expect(afterSummary).toContain("FigJam");
  });

  it("運営者のページへのリンクと、数字で見る Idea Boost を載せる", () => {
    expect(text).toContain("](https://ideaboost.dev/about): ");
    expect(text).toContain("**数字で見る Idea Boost**");
    expect(text).toContain("15ステップ");
    expect(text).toContain("84分");
  });

  it("一般の問い（無料のブレストツール・ドット投票など）への答えを、解説と同じ文言で載せる", () => {
    for (const [slug, index] of [
      ["online-brainstorming-tools", 0],
      ["hackathon-idea", 0],
      ["how-might-we", 0],
      ["idea-voting", 0],
      ["brainstorming", 0],
      ["brainstorming", 1],
      ["crazy-8s", 0],
      ["idea-boost-vs-miro-figjam", 0],
    ] as const) {
      const item = getGuide(slug, "ja")?.faq[index];
      expect(text).toContain(`- ${item?.question} ${item?.answer}`);
    }
  });

  it("英語で読む AI のために英語の要約も載せる", () => {
    expect(text).toContain("**English**");
    expect(text).toContain(en.description);
  });

  it("H2 はリンク一覧だけに使い、説明の中に見出しを置かない", () => {
    const headings = text.split("\n").filter((line) => line.startsWith("#"));
    expect(headings).toEqual([
      "# Idea Boost",
      "## リンク",
      "## 動画",
      "## 運営チームの発信",
    ]);
  });

  it("Google の製品ではないことを明記する", () => {
    expect(text).toContain(ja.disclaimer);
  });
});

it("llms.txt に運営チームの発信先の節を置く", () => {
  const text = getLandingLlmsText();
  const section = text.split("## 運営チームの発信")[1];
  expect(section).toBeDefined();
  for (const channel of TEAM_CHANNELS)
    expect(section).toContain(`[${channel.name}](${channel.url})`);
});

it("llms.txt に、運営チームの解説動画と載せている解説の節を置く", () => {
  const text = getLandingLlmsText();
  const section = text.split("## 動画")[1]?.split("## ")[0];
  expect(section).toBeDefined();
  for (const video of getIndexVideos().videos)
    expect(section).toContain(
      `[${video.title}](https://www.youtube.com/watch?v=${video.id})`,
    );
  expect(section).toContain(TEAM_YOUTUBE_CHANNEL_URL);
});

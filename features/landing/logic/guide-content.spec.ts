// 解説ページ（/guides・/en/guides）は、利用者が実際に探す言葉で見つかり、AI が引用できる形にする。
import { describe, expect, it } from "vitest";
import type { AppLocale } from "@/lib/i18n/locale";
import {
  EN_GUIDES,
  GUIDE_RESERVED_IDS,
  GUIDES,
  getGuide,
} from "./guide-content";

// 検索結果で省かれない長さ。英語は日本語より1文字あたりの幅が狭いので長めに取る。
const LIMITS: Record<AppLocale, { title: number; description: number }> = {
  ja: { title: 45, description: 140 },
  en: { title: 70, description: 160 },
};

it("英語版は日本語版のある slug だけにする（hreflang で結ぶ相手がある）", () => {
  for (const guide of EN_GUIDES)
    expect(getGuide(guide.slug, "ja")).toBeDefined();
});

it("テーマ・お題の例と、オンラインのアイスブレイクの解説を公開する", () => {
  for (const slug of [
    "hackathon-theme-examples",
    "idea-theme-examples",
    "online-icebreaker",
  ])
    expect(getGuide(slug, "ja")).toBeDefined();
});

it("競争の少ない語に答える解説（HMWの例文・LDJ・ブレストのルール）を日本語と英語で公開する", () => {
  for (const slug of [
    "how-might-we-examples",
    "lightning-decision-jam",
    "brainstorming-rules",
  ]) {
    expect(getGuide(slug, "ja")).toBeDefined();
    expect(getGuide(slug, "en")).toBeDefined();
  }
});

it("比較・例文の解説にも英語版を置き、日本語版と hreflang で結ぶ", () => {
  for (const slug of [
    "online-brainstorming-tools",
    "hackathon-theme-examples",
    "idea-theme-examples",
    "online-icebreaker",
  ])
    expect(getGuide(slug, "en")).toBeDefined();
});

it("競争の少ない語に答える解説（クレイジー8・1日のデザインスプリント・KJ法のオンライン）を日本語と英語で公開する", () => {
  for (const slug of [
    "crazy-8s",
    "design-sprint-one-day",
    "kj-method-online",
  ]) {
    expect(getGuide(slug, "ja")).toBeDefined();
    expect(getGuide(slug, "en")).toBeDefined();
  }
});

it("競争の少ない語に答える解説（アイデアの評価基準・オンラインホワイトボードの比較）を日本語と英語で公開する", () => {
  for (const slug of ["idea-evaluation", "online-whiteboard-comparison"]) {
    expect(getGuide(slug, "ja")).toBeDefined();
    expect(getGuide(slug, "en")).toBeDefined();
  }
});

it("入口を増やす解説（1人でのブレスト・ハッカソンでのデザインスプリント・授業やゼミでのアイデア出し）を日本語と英語で公開する", () => {
  for (const slug of [
    "brainstorming-alone",
    "design-sprint-hackathon",
    "classroom-brainstorming",
  ]) {
    expect(getGuide(slug, "ja")).toBeDefined();
    expect(getGuide(slug, "en")).toBeDefined();
  }
});

it("SNSで繰り返し聞かれる問いに答える解説（AI時代のデザインスプリント・発言しない人が出るブレスト・MiroやFigJamとの違い）を日本語と英語で公開する", () => {
  for (const slug of [
    "design-sprint-ai",
    "brainstorming-participation",
    "idea-boost-vs-miro-figjam",
  ]) {
    expect(getGuide(slug, "ja")).toBeDefined();
    expect(getGuide(slug, "en")).toBeDefined();
  }
});

it.each([
  ["how-might-we", "en", "how might we questions", ["template", "when"]],
  ["how-might-we", "ja", "HMW とは", ["template", "when"]],
  ["design-sprint", "ja", "デザインスプリント とは", ["each-day", "compare"]],
  ["design-sprint", "en", "design sprint", ["each-day", "compare"]],
] as const)(
  "表示が多いのに順位の低い解説（%s・%s）は、頭の検索語を主な語にし、テンプレート・手順・5問以上のよくある質問で答える",
  (slug, locale, primary, sectionIds) => {
    const guide = getGuide(slug, locale);
    expect(guide?.keywords[0]).toBe(primary);
    const ids = guide?.sections.map((section) => section.id) ?? [];
    for (const id of sectionIds) expect(ids).toContain(id);
    expect(guide?.howTo).toBeDefined();
    expect(guide?.faq.length).toBeGreaterThanOrEqual(5);
  },
);

it("知らない slug には解説ページを返さない", () => {
  expect(getGuide("no-such-guide", "ja")).toBeUndefined();
  expect(getGuide("no-such-guide", "en")).toBeUndefined();
});

describe.each([
  ["ja", GUIDES],
  ["en", EN_GUIDES],
] as const)("%s", (locale, guides) => {
  it("slug は重複せず、URL に使える文字だけにする", () => {
    const slugs = guides.map((guide) => guide.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  describe.each(guides.map((guide) => [guide.slug, guide] as const))(
    "%s",
    (_slug, guide) => {
      it("狙う検索語の各語を title と説明文に入れ、検索結果で省かれない長さにする", () => {
        const [primary] = guide.keywords;
        // 英語の検索は大文字・小文字を区別しない。
        const normalize = (text: string) =>
          locale === "en" ? text.toLowerCase() : text;
        for (const word of normalize(primary).split(" ")) {
          expect(normalize(guide.title)).toContain(word);
          expect(normalize(guide.description)).toContain(word);
        }
        expect(guide.title).toContain("Idea Boost");
        expect(guide.title.length).toBeLessThanOrEqual(LIMITS[locale].title);
        expect(guide.description.length).toBeLessThanOrEqual(
          LIMITS[locale].description,
        );
      });

      it("冒頭の要約で問いに答え、見出しの id はページ内で重複しない", () => {
        expect(guide.summary.length).toBeGreaterThan(40);
        const ids = guide.sections.map((section) => section.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(GUIDE_RESERVED_IDS).not.toContain(id);
      });

      it("よくある質問と、https の出典を持つ", () => {
        expect(guide.faq.length).toBeGreaterThan(0);
        expect(guide.sources.length).toBeGreaterThan(0);
        for (const source of guide.sources)
          expect(source.url).toMatch(/^https:\/\//);
      });

      it("手順の構造化データ（HowTo）は、番号付きの手順がある節を指す", () => {
        if (!guide.howTo) return;
        const section = guide.sections.find(
          (item) => item.id === guide.howTo?.sectionId,
        );
        expect(
          section?.blocks.some(
            (block) => block.kind === "list" && block.ordered,
          ),
        ).toBe(true);
      });

      it("関連する解説は、同じ言語の存在する別の解説だけを指す", () => {
        for (const slug of guide.related) {
          expect(slug).not.toBe(guide.slug);
          expect(getGuide(slug, locale)).toBeDefined();
        }
      });
    },
  );
});

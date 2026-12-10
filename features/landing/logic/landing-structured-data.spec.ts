// 検索エンジンと AI に LP の中身を構造で伝える（#1041・#1042）。
import { describe, expect, it } from "vitest";
import type { AppLocale } from "@/lib/i18n/locale";
import { getLandingContent } from "./landing-content";
import {
  getLandingStructuredData,
  serializeStructuredData,
} from "./landing-structured-data";
import { TEAM_CHANNELS, TEAM_SAME_AS } from "./team-channels";

type Node = Record<string, unknown> & { "@type": string };

function nodeOf(locale: AppLocale, type: string): Node {
  const graph = getLandingStructuredData(locale)["@graph"] as Node[];
  const node = graph.find((item) => item["@type"] === type);
  if (!node) throw new Error(`${type} がない`);
  return node;
}

describe.each<[AppLocale, string]>([
  ["ja", "https://ideaboost.dev"],
  ["en", "https://ideaboost.dev/en"],
])("%s の LP", (locale, url) => {
  const copy = getLandingContent(locale).landingCopy;

  it("Web アプリとして名前・説明・URL・言語・無料であることを示す", () => {
    expect(nodeOf(locale, "WebApplication")).toMatchObject({
      name: "Idea Boost",
      url,
      description: `${copy.tagline}${locale === "ja" ? "。" : ". "}${copy.description}`,
      slogan: copy.slogan,
      inLanguage: locale,
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "0", priceCurrency: "JPY" },
      featureList: copy.features.items.map((item) => item.title),
    });
  });

  it("運営元の Organization にも、一言（何のツールか）とキャッチコピーを示す", () => {
    const organization = nodeOf(locale, "Organization");
    expect(organization.slogan).toBe(copy.slogan);
    expect(String(organization.description)).toContain(copy.tagline);
  });

  it("サイト名を、言語によらずドメインのトップの WebSite 1つで示す", () => {
    expect(nodeOf(locale, "WebSite")).toMatchObject({
      "@id": "https://ideaboost.dev/#website",
      name: "Idea Boost",
      url: "https://ideaboost.dev/",
    });
  });

  it("LP のよくある質問を、画面と同じ問いと答えで FAQPage にする", () => {
    expect(nodeOf(locale, "FAQPage").mainEntity).toEqual(
      copy.faq.items.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    );
  });
});

it("script 要素を閉じる文字列を含んでも HTML として壊れないよう < を逃がす", () => {
  const text = serializeStructuredData({ name: "</script><b>" });
  expect(text).not.toContain("<");
  expect(JSON.parse(text)).toEqual({ name: "</script><b>" });
});

describe.each<AppLocale>(["ja", "en"])(
  "%s の LP が示すアプリの素性",
  (locale) => {
    it("表記ゆれの IdeaBoost を、WebSite と WebApplication の別名に示す", () => {
      expect(nodeOf(locale, "WebSite").alternateName).toContain("IdeaBoost");
      expect(nodeOf(locale, "WebApplication").alternateName).toContain(
        "IdeaBoost",
      );
    });

    it("関連する手法（デザインスプリント・ブレインストーミング・HMW）を about に示す", () => {
      const about = nodeOf(locale, "WebApplication").about as {
        name: string;
      }[];
      expect(about.map((item) => item.name)).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/design sprint|デザインスプリント/i),
          expect.stringMatching(/brainstorming|ブレインストーミング/i),
          expect.stringMatching(/How Might We/),
        ]),
      );
    });

    it("無料で使えることを isAccessibleForFree でも示す", () => {
      expect(nodeOf(locale, "WebApplication").isAccessibleForFree).toBe(true);
    });
  },
);

it.each<AppLocale>(["ja", "en"])(
  "%s の LP で、運営チームの発信先を Organization の sameAs に並べ、サイトとアプリの運営元にする",
  (locale) => {
    const org = nodeOf(locale, "Organization");
    expect(org.sameAs).toEqual(TEAM_SAME_AS);
    const ref = { "@id": org["@id"] };
    expect(nodeOf(locale, "WebSite").publisher).toEqual(ref);
    expect(nodeOf(locale, "WebApplication").publisher).toEqual(ref);
  },
);

it("プロダクト公式の発信先は WebSite の sameAs に置き、運営チームの Organization には入れない", () => {
  const product = TEAM_CHANNELS.filter((channel) => channel.of === "product");
  expect(product.length).toBeGreaterThan(0);
  expect(nodeOf("ja", "WebSite").sameAs).toEqual(
    product.map((channel) => channel.url),
  );
  for (const channel of product)
    expect(nodeOf("ja", "Organization").sameAs).not.toContain(channel.url);
});

describe("運営元（ギリ学生）と Idea Boost を同じ運営元として結ぶ", () => {
  const org = () => nodeOf("ja", "Organization");

  it("Organization の別名に、規約・LICENSE と同じ運営者の名義を日本語と英語で示す", () => {
    expect(org().alternateName).toEqual([
      "Idea Boost 運営チーム（ギリ学生）",
      "Idea Boost team (Giri Gakusei)",
    ]);
  });

  it("Organization にロゴを ImageObject で示す", () => {
    expect(org().logo).toEqual({
      "@type": "ImageObject",
      url: "https://ideaboost.dev/brand/ideaboost-icon.png",
      width: 872,
      height: 872,
    });
  });

  it("Organization のブランドとして Idea Boost と公式の X を示す", () => {
    expect(org().brand).toMatchObject({
      "@type": "Brand",
      name: "Idea Boost",
      sameAs: expect.arrayContaining(["https://x.com/ideaboost_dev"]),
    });
  });

  it.each<AppLocale>(["ja", "en"])(
    "%s の WebApplication の author と publisher を Organization にする",
    (locale) => {
      const ref = { "@id": nodeOf(locale, "Organization")["@id"] };
      expect(nodeOf(locale, "WebApplication")).toMatchObject({
        author: ref,
        publisher: ref,
      });
    },
  );
});

import { describe, expect, it } from "vitest";
import enAppMessages from "@/messages/en/app.json";
import {
  getStepGuideReferenceSlides,
  getStepGuideSlides,
  STEP_GUIDE_DIAGRAM_COPY,
  type StepGuideSlide,
  withCustomIdeaMapAxes,
  withCustomIdeaMapDiagramAxes,
  withoutDecidedQuestion,
  withoutVotesInDecision,
  withoutVotesInDecisionDiagram,
} from "./step-guide-copy";

describe("共有ステップの案内", () => {
  it.each(["1-2", "2-2", "3-2"])(
    "%s は画面に無いボタン名を出さず、交代を「次の人へ」で案内する",
    (phaseKey) => {
      const text = getStepGuideReferenceSlides(phaseKey)
        .map((slide) =>
          [slide.title, slide.description, slide.illustrationAlt].join(" "),
        )
        .join(" ");
      expect(text).not.toContain("「できた！」");
      expect(text).toContain("「次の人へ」");
    },
  );

  it.each(["1-2", "2-2", "3-2"])(
    "%s の英語の案内も、廃止した Done! ではなく Next person で交代を案内する",
    (phaseKey) => {
      const slides = enAppMessages.stepGuide.slides[
        phaseKey as keyof typeof enAppMessages.stepGuide.slides
      ] as readonly {
        title: string;
        description: string;
        illustrationAlt: string;
      }[];
      const text = slides
        .map((slide) =>
          [slide.title, slide.description, slide.illustrationAlt].join(" "),
        )
        .join(" ");
      expect(text).not.toMatch(/Done/);
      expect(text).toContain("“Next person”");
    },
  );

  it("共有の図で交代に押すボタンは「次の人へ」と示す", () => {
    expect(STEP_GUIDE_DIAGRAM_COPY.handOffButton).toBe("次の人へ");
  });
});

describe("開始待ちで軸の名前を変えた部屋の 3-3 の案内", () => {
  const axes = { y: "効果", x: "手軽さ" };

  it("3-3 の案内を選んだ軸の名前で言い、既定の軸の動画は出さない", () => {
    const slides = withCustomIdeaMapAxes(
      getStepGuideReferenceSlides("3-3"),
      "3-3",
      axes,
      "ja",
    );
    expect(slides).toHaveLength(2);
    const text = slides
      .map(
        (slide) => `${slide.title}${slide.description}${slide.illustrationAlt}`,
      )
      .join("");
    expect(text).toContain("効果");
    expect(text).toContain("手軽さ");
    expect(text).not.toMatch(/価値|実現/);
    expect(slides.some((slide) => slide.videoSrc)).toBe(false);
  });

  it("ほかのステップと、軸の名前を変えていない部屋の案内は変えない", () => {
    const share = getStepGuideReferenceSlides("3-2");
    expect(withCustomIdeaMapAxes(share, "3-2", axes, "ja")).toBe(share);
    const map = getStepGuideReferenceSlides("3-3");
    expect(withCustomIdeaMapAxes(map, "3-3", null, "ja")).toBe(map);
  });

  it("図の軸の文字も選んだ軸の名前にする", () => {
    const copy = withCustomIdeaMapDiagramAxes(
      STEP_GUIDE_DIAGRAM_COPY,
      axes,
      "ja",
    );
    expect(copy.valueAxis).toBe("↑ 効果が高い");
    expect(copy.feasibilityAxis).toBe("手軽さが高い →");
    expect(copy.valueQuestion).toContain("効果");
    expect(copy.feasibilityQuestion).toContain("手軽さ");
    expect(
      withCustomIdeaMapDiagramAxes(STEP_GUIDE_DIAGRAM_COPY, null, "ja"),
    ).toBe(STEP_GUIDE_DIAGRAM_COPY);
  });
});

describe("開始待ちで投票を外したフェーズの決定の案内", () => {
  it("票に触れない説明にし、票を映す動画は出さない。外していなければそのまま", () => {
    const english = enAppMessages.stepGuide.slides as unknown as Record<
      string,
      readonly StepGuideSlide[]
    >;
    for (const key of ["1-5", "2-4", "3-5"]) {
      for (const [locale, source] of [
        ["ja", getStepGuideReferenceSlides(key)],
        ["en", english[key] ?? []],
      ] as const) {
        const slides = withoutVotesInDecision(source, key, true, locale);
        for (const slide of slides) {
          expect(
            `${slide.title} ${slide.description} ${slide.illustrationAlt}`,
          ).not.toMatch(/票|vote|discuss the results/i);
          expect(slide.videoSrc).toBeUndefined();
        }
      }
    }
    // 3-5 は2軸マップを見て決めることを残す。
    expect(
      withoutVotesInDecision(english["3-5"] ?? [], "3-5", true, "en")[0]
        ?.description,
    ).toMatch(/map/);
    const decision = getStepGuideReferenceSlides("1-5");
    expect(withoutVotesInDecision(decision, "1-5", false, "ja")).toBe(decision);
    const share = getStepGuideReferenceSlides("1-2");
    expect(withoutVotesInDecision(share, "1-2", true, "ja")).toBe(share);
  });

  it("決め方の図の一言も票に触れない", () => {
    expect(
      withoutVotesInDecisionDiagram(STEP_GUIDE_DIAGRAM_COPY, true, "ja")
        .discuss,
    ).not.toMatch(/票/);
    expect(
      withoutVotesInDecisionDiagram(STEP_GUIDE_DIAGRAM_COPY, false, "ja"),
    ).toBe(STEP_GUIDE_DIAGRAM_COPY);
  });
});

describe("withoutDecidedQuestion", () => {
  it("アイデアから始めた部屋の 3-1 は、決めた問いではなくテーマに答える案内にする", () => {
    const slides = withoutDecidedQuestion(
      getStepGuideSlides("3-1"),
      "3-1",
      3,
      "ja",
    );
    expect(slides).toHaveLength(2);
    expect(slides.map((slide) => slide.title).join(" ")).not.toMatch(/問い/);
    expect(slides[0]?.title).toMatch(/テーマ/);
  });

  it("課題から始めた部屋や、3-1 以外のステップは変えない", () => {
    const slides = getStepGuideSlides("3-1");
    expect(withoutDecidedQuestion(slides, "3-1", 1, "ja")).toBe(slides);
    const decision = getStepGuideSlides("3-3");
    expect(withoutDecidedQuestion(decision, "3-3", 3, "ja")).toBe(decision);
  });
});

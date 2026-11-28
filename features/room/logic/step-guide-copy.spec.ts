import { describe, expect, it } from "vitest";
import enAppMessages from "@/messages/en/app.json";
import {
  getStepGuideReferenceSlides,
  STEP_GUIDE_DIAGRAM_COPY,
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

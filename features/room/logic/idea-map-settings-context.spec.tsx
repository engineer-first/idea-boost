import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import appJa from "@/messages/ja/app.json";
import {
  IdeaMapSettingsProvider,
  useCustomIdeaMapAxes,
  useCustomMapStepName,
} from "./idea-map-settings-context";

vi.mock("next-intl", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-intl")>();
  return {
    ...actual,
    useLocale: () => "ja",
    useTranslations: (namespace?: string) =>
      actual.createTranslator({
        locale: "ja",
        messages: { app: appJa },
        namespace: namespace as never,
      }),
  };
});

function wrapper(settings?: IdeaMapSettings) {
  return ({ children }: { children: ReactNode }) =>
    settings ? (
      <IdeaMapSettingsProvider settings={settings}>
        {children}
      </IdeaMapSettingsProvider>
    ) : (
      <>{children}</>
    );
}

describe("ボードで共有する2軸の設定", () => {
  it("軸の名前を変えていなければ、ほかの部品は既定の文言のまま使う", () => {
    for (const settings of [
      undefined,
      { axisLabels: null, background: "plain" } as const,
    ]) {
      const axes = renderHook(() => useCustomIdeaMapAxes(), {
        wrapper: wrapper(settings),
      });
      expect(axes.result.current).toBeNull();
      const name = renderHook(() => useCustomMapStepName(), {
        wrapper: wrapper(settings),
      });
      expect(name.result.current).toBeNull();
    }
  });

  it("軸の名前を変えていれば、その名前と 3-3 のステップ名を返す", () => {
    const settings = {
      axisLabels: { y: "効果", x: "手軽さ" },
      background: "grid",
    } as const;
    expect(
      renderHook(() => useCustomIdeaMapAxes(), { wrapper: wrapper(settings) })
        .result.current,
    ).toEqual({ y: "効果", x: "手軽さ" });
    expect(
      renderHook(() => useCustomMapStepName(), { wrapper: wrapper(settings) })
        .result.current,
    ).toBe("効果×手軽さで評価");
  });
});

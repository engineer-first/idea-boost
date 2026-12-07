"use client";

import { useLocale, useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";

// 開始待ちで決めた2軸の設定を、ボードの中の案内（ステップ名・ガイド・一言など）へ配る。
// 真実は RoomDO にあり、ここは useRoomState が畳み込んだ値をそのまま渡すだけ。
const IdeaMapSettingsContext = createContext<IdeaMapSettings>(
  DEFAULT_IDEA_MAP_SETTINGS,
);

export function IdeaMapSettingsProvider({
  settings,
  children,
}: {
  settings: IdeaMapSettings;
  children: ReactNode;
}) {
  return (
    <IdeaMapSettingsContext.Provider value={settings}>
      {children}
    </IdeaMapSettingsContext.Provider>
  );
}

// 軸の名前を変えたときだけ、その名前を返す。null なら既定の文言をそのまま使う。
export function useCustomIdeaMapAxes(): { y: string; x: string } | null {
  const settings = useContext(IdeaMapSettingsContext);
  const locale = useLocale() === "en" ? "en" : "ja";
  const axes = resolveIdeaMapAxisLabels(settings, locale);
  const { y, x, custom } = axes;
  return useMemo(() => (custom ? { y, x } : null), [custom, y, x]);
}

// 3-3 のステップ名（例：効果×手軽さで評価）。軸の名前を変えていなければ null。
export function useCustomMapStepName(): string | null {
  const axes = useCustomIdeaMapAxes();
  const t = useTranslations("app.lobbyFlow");
  return axes ? t("mapStepName", axes) : null;
}

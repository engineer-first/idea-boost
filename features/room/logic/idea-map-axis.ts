import type { AppLocale } from "@/contracts/app-locale";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";

// 開始待ちで選べる2軸の組み合わせ。最初はいまの「価値 × 実現のしやすさ」で、
// 選んでも軸の名前は保存せず（axisLabels: null）、画面の言語で出し分ける。
// ほかの候補は選んだ時点の言語の名前を、自分で書いた名前と同じ形で保存する。

export type IdeaMapAxisPresetId =
  | "value-feasibility"
  | "impact-ease"
  | "importance-urgency"
  | "excitement-doable";

export type IdeaMapAxisPreset = {
  id: IdeaMapAxisPresetId;
  axisLabels: IdeaMapSettings["axisLabels"];
  y: string;
  x: string;
};

const PRESET_NAMES: Record<
  AppLocale,
  Record<IdeaMapAxisPresetId, { y: string; x: string }>
> = {
  ja: {
    "value-feasibility": { y: "価値", x: "実現のしやすさ" },
    "impact-ease": { y: "効果", x: "手軽さ" },
    "importance-urgency": { y: "大事さ", x: "急ぎ" },
    "excitement-doable": { y: "ワクワク", x: "できそう" },
  },
  en: {
    "value-feasibility": { y: "Value", x: "Feasibility" },
    "impact-ease": { y: "Impact", x: "Ease" },
    "importance-urgency": { y: "Importance", x: "Urgency" },
    "excitement-doable": { y: "Excitement", x: "Doable" },
  },
};

const PRESET_IDS: readonly IdeaMapAxisPresetId[] = [
  "value-feasibility",
  "impact-ease",
  "importance-urgency",
  "excitement-doable",
];

export function getIdeaMapAxisPresets(
  locale: AppLocale,
): readonly IdeaMapAxisPreset[] {
  return PRESET_IDS.map((id) => {
    const names = PRESET_NAMES[locale][id];
    return {
      id,
      axisLabels: id === "value-feasibility" ? null : { ...names },
      ...names,
    };
  });
}

export function matchIdeaMapAxisPreset(
  settings: IdeaMapSettings,
): IdeaMapAxisPresetId | "custom" {
  const labels = settings.axisLabels;
  if (labels === null) return "value-feasibility";
  // 別の言語で選んだ候補も、同じ候補として見分ける。
  for (const names of Object.values(PRESET_NAMES)) {
    for (const id of PRESET_IDS) {
      if (id === "value-feasibility") continue;
      if (names[id].y === labels.y && names[id].x === labels.x) return id;
    }
  }
  return "custom";
}

// 候補の軸は選んだ人の言語の名前で保存されるので、見る人の言語の名前に置き換える。
// 自分で書いた名前はそのまま出す。
export function localizeIdeaMapSettings(
  settings: IdeaMapSettings,
  locale: AppLocale,
): IdeaMapSettings {
  const preset = matchIdeaMapAxisPreset(settings);
  if (preset === "custom" || settings.axisLabels === null) return settings;
  const names = PRESET_NAMES[locale][preset];
  if (names.y === settings.axisLabels.y && names.x === settings.axisLabels.x)
    return settings;
  return { ...settings, axisLabels: { ...names } };
}

// 盤面と開始待ちに出す軸の名前。custom のときは端を「低・高」で示す。
export function resolveIdeaMapAxisLabels(
  settings: IdeaMapSettings,
  locale: AppLocale,
): { y: string; x: string; custom: boolean } {
  if (settings.axisLabels === null)
    return { ...PRESET_NAMES[locale]["value-feasibility"], custom: false };
  const { axisLabels } = localizeIdeaMapSettings(settings, locale);
  return { ...(axisLabels ?? settings.axisLabels), custom: true };
}

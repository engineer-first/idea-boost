// デモのテーマの ID。zod を読まない画面（公開ページなど）からも使えるよう、スキーマと分けて置く。
export const DEMO_THEME_IDS = ["lunch", "expo", "cooking"] as const;
export type DemoThemeId = (typeof DEMO_THEME_IDS)[number];

export function isDemoThemeId(value: unknown): value is DemoThemeId {
  return DEMO_THEME_IDS.some((id) => id === value);
}

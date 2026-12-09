import { getAnalyticsSettings } from "./analytics-config";

/** イベントの値に許す形。選んだ項目の種類（英小文字・数字・ハイフン）だけで、本文や名前は通さない。 */
const TOKEN = /^[a-z0-9-]{1,40}$/;
/** 公開している YouTube の動画 ID（11 文字）。`video` の値にだけ許す。 */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export type AnalyticsEventProperties = Record<string, string>;

/** 送る直前に、項目の種類として読める短い値だけを残す。 */
export function pickEventProperties(
  properties: AnalyticsEventProperties,
): AnalyticsEventProperties {
  return Object.fromEntries(
    Object.entries(properties).filter(([key, value]) =>
      key === "video" ? VIDEO_ID.test(value) : TOKEN.test(value),
    ),
  );
}

/**
 * 画面閲覧のほかに、どの操作が選ばれたかを数える。
 * 計測が有効なビルドで、すでに計測が始まっているときだけ送る（キーが無ければ posthog-js を読み込まない）。
 * 付箋の本文・名前・ID は渡さない。値は pickEventProperties で種類だけに絞る。
 */
export async function captureAnalyticsEvent(
  event: string,
  properties: AnalyticsEventProperties,
): Promise<void> {
  const settings = getAnalyticsSettings({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  });
  if (!settings) return;
  try {
    const { default: posthog } = await import("posthog-js");
    if (!posthog.__loaded) return;
    posthog.capture(event, pickEventProperties(properties));
  } catch (error) {
    // 計測の失敗で操作を止めない。
    console.warn("[analytics] failed to capture", error);
  }
}

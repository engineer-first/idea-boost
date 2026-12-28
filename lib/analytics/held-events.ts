import type { PostHog } from "posthog-js";

// 押すとページごと離れることがあるボタン（LP の 1 画面目など）の記録を、送り終えるまでこのタブに控える。
// 計測の読み込み（ページの load か 3 秒後）より前に押して離れると、待っていた記録がページと一緒に消えるため、
// 次に開いたページが、押した時刻のまま送る。控えるのは種類の名前と時刻だけで、書いた文は入れない。

const STORAGE_KEY = "idea-boost:held-events";
const HELD_EVENTS: ReadonlySet<string> = new Set(["cta_clicked"]);

type HeldEvent = {
  event: string;
  properties: Record<string, string>;
  at: number;
};

function isHeldEvent(value: unknown): value is HeldEvent {
  if (typeof value !== "object" || value === null) return false;
  const { event, properties, at } = value as Partial<HeldEvent>;
  return (
    typeof event === "string" &&
    HELD_EVENTS.has(event) &&
    typeof properties === "object" &&
    properties !== null &&
    typeof at === "number"
  );
}

function readHeldEvents(): HeldEvent[] {
  try {
    const held: unknown = JSON.parse(
      sessionStorage.getItem(STORAGE_KEY) ?? "[]",
    );
    return Array.isArray(held) ? held.filter(isHeldEvent) : [];
  } catch {
    return [];
  }
}

/** 送る前に控える。控えない種類か、保存できないブラウザなら false（呼んだ側がそのまま送る）。 */
export function holdEvent(
  event: string,
  properties: Record<string, string>,
): boolean {
  if (!HELD_EVENTS.has(event)) return false;
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        ...readHeldEvents(),
        { event, properties, at: Date.now() },
      ]),
    );
    return true;
  } catch {
    return false;
  }
}

/** 控えを取り出してから送る。先に消すので、「戻る」で前のページが続きから動いても 2 度送らない。 */
export function sendHeldEvents(posthog: Pick<PostHog, "capture">): void {
  const held = readHeldEvents();
  if (held.length === 0) return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
  for (const { event, properties, at } of held)
    posthog.capture(event, properties, { timestamp: new Date(at) });
}

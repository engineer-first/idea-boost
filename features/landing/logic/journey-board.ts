// LP の 1 枚の盤面。区画の場所と、スクロールの進みに合わせたカメラの位置だけを決める。
// 題 → 課題 → 問い → アイデアと時計回りに置き、真ん中を締めの言葉に空ける。

/** 縦長の画面では、区画も付箋も縦長の並びに替える。CSS（landing-journey.module.css）と同じ条件にする。 */
export const JOURNEY_TALL_QUERY = "(max-width: 767px), (max-aspect-ratio: 1/1)";
/** 盤面を旅する形にしてよい画面。低い画面と動きを減らす設定では、縦に並べたまま全部見せる。 */
export const JOURNEY_STAGE_QUERY =
  "(min-height: 560px) and (prefers-reduced-motion: no-preference)";

/** 止まり場所の名前。スクロールの順。 */
export const JOURNEY_STOPS = [
  "hero",
  "issue",
  "group",
  "question",
  "idea",
  "vote",
  "decide",
  "all",
] as const;
export type JourneyStop = (typeof JOURNEY_STOPS)[number];
export const LAST_STOP = JOURNEY_STOPS.length - 1;

/** 次の止まり場所まで、画面何枚ぶんスクロールするか。短くして、下の説明まで届くようにする。 */
export const JOURNEY_PACE = 0.6;

type Rect = { x: number; y: number; w: number; h: number };
type Size = { width: number; height: number };
export type JourneyForm = "wide" | "tall";
export type JourneyCamera = { zoom: number; x: number; y: number };

type Layout = {
  world: Size;
  /** 画面の上（ヘッダーとステップの帯）と下の余白、左右の余白。 */
  inset: { top: number; bottom: number; side: number };
  stops: Record<Exclude<JourneyStop, "hero">, Rect>;
  /** 1 画面目の右端に来る、盤面の x。課題の区画の端が少しのぞく。 */
  heroRight: number;
  /** 1 画面目の真ん中に来る、盤面の y。 */
  heroMiddle: number;
};

const WIDE_AREA = { w: 1400, h: 780 };
const TALL_AREA = { w: 360, h: 560 };

export const JOURNEY_LAYOUTS: Record<JourneyForm, Layout> = {
  wide: {
    world: { width: 2920, height: 2130 },
    inset: { top: 162, bottom: 18, side: 16 },
    stops: {
      issue: { x: 1520, y: 0, ...WIDE_AREA },
      group: { x: 1520, y: 0, ...WIDE_AREA },
      question: { x: 1520, y: 1350, ...WIDE_AREA },
      idea: { x: 0, y: 1350, ...WIDE_AREA },
      vote: { x: 0, y: 1350, ...WIDE_AREA },
      decide: { x: 100, y: 1370, w: 1200, h: 740 },
      all: { x: -40, y: -20, w: 3000, h: 2170 },
    },
    heroRight: 1570,
    heroMiddle: 390,
  },
  tall: {
    world: { width: 770, height: 1930 },
    inset: { top: 160, bottom: 14, side: 7 },
    stops: {
      issue: { x: 410, y: 130, ...TALL_AREA },
      group: { x: 410, y: 130, ...TALL_AREA },
      question: { x: 410, y: 1370, ...TALL_AREA },
      idea: { x: 0, y: 1370, ...TALL_AREA },
      vote: { x: 0, y: 1370, ...TALL_AREA },
      decide: { x: 0, y: 1370, ...TALL_AREA },
      all: { x: -10, y: -10, w: 790, h: 1950 },
    },
    heroRight: 424,
    heroMiddle: 400,
  },
};

/** 1 画面目は画面いっぱいに組むので、画面の幅に盤面の幅を合わせる。 */
export function heroCamera(form: JourneyForm, view: Size): JourneyCamera {
  const { heroRight, heroMiddle } = JOURNEY_LAYOUTS[form];
  const zoom = view.width / heroRight;
  return { zoom, x: 0, y: view.height / 2 - heroMiddle * zoom };
}

function stopCamera(
  form: JourneyForm,
  view: Size,
  index: number,
): JourneyCamera {
  const stop = JOURNEY_STOPS[index];
  if (stop === "hero") return heroCamera(form, view);
  const { inset, stops } = JOURNEY_LAYOUTS[form];
  const rect = stops[stop];
  // 引いて全体を見せるときは、ステップの帯を出さないので上の余白を詰める。
  const top = stop === "all" ? 68 : inset.top;
  const height = view.height - top - inset.bottom;
  const zoom = Math.min(
    (view.width - inset.side * 2) / rect.w,
    height / rect.h,
  );
  return {
    zoom,
    x: view.width / 2 - (rect.x + rect.w / 2) * zoom,
    y: top + height / 2 - (rect.y + rect.h / 2) * zoom,
  };
}

/** 進み（止まり場所の番号。間は小数）のカメラ。止まり場所の前後では止まり、間だけ動く。 */
export function journeyCamera(
  form: JourneyForm,
  view: Size,
  progress: number,
): JourneyCamera {
  const clamped = Math.min(LAST_STOP, Math.max(0, progress || 0));
  const base = Math.floor(clamped);
  const from = stopCamera(form, view, base);
  const part = Math.min(1, Math.max(0, (clamped - base - 0.2) / 0.6));
  if (part === 0) return from;
  const to = stopCamera(form, view, base + 1);
  const ratio = part * part * (3 - 2 * part);
  // 倍率は比で、真ん中はまっすぐ動かし、途中で流れて見えないようにする。
  const zoom = from.zoom * (to.zoom / from.zoom) ** ratio;
  const middle = (camera: JourneyCamera) => ({
    x: (view.width / 2 - camera.x) / camera.zoom,
    y: (view.height / 2 - camera.y) / camera.zoom,
  });
  const a = middle(from);
  const b = middle(to);
  return {
    zoom,
    x: view.width / 2 - (a.x + (b.x - a.x) * ratio) * zoom,
    y: view.height / 2 - (a.y + (b.y - a.y) * ratio) * zoom,
  };
}

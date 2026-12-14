import { buildBoardImage } from "@/contracts/board-image.fixture";

// stories 用の画面の見本。実在の画面や人物は使わず、図形だけの SVG にする。
function screenSvg(fill: string, heading: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844" viewBox="0 0 390 844"><rect width="390" height="844" fill="#ffffff"/><rect x="24" y="48" width="342" height="56" rx="12" fill="${fill}"/><text x="40" y="84" font-size="22" font-family="sans-serif" fill="#ffffff">${heading}</text><rect x="24" y="136" width="342" height="200" rx="16" fill="#EFF3F8"/><rect x="24" y="360" width="160" height="44" rx="22" fill="${fill}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const SAMPLE_BOARD_IMAGES = [
  buildBoardImage({ x: 40, y: 60, width: 222, height: 480 }),
  buildBoardImage({
    id: "72222222-2222-4222-8222-222222222222",
    seq: 2,
    x: 300,
    y: 60,
    width: 222,
    height: 480,
  }),
  buildBoardImage({
    id: "73333333-3333-4333-8333-333333333333",
    seq: 3,
    kind: "code",
    x: 560,
    y: 60,
    width: 320,
    height: 240,
  }),
];

export const SAMPLE_BOARD_IMAGE_SRC: Record<string, string> = {
  [SAMPLE_BOARD_IMAGES[0].id]: screenSvg("#035EDE", "Home"),
  [SAMPLE_BOARD_IMAGES[1].id]: screenSvg("#1E8E3E", "List"),
};

export const SAMPLE_BOARD_CODE_TEXTS: Record<string, string> = {
  [SAMPLE_BOARD_IMAGES[2].id]:
    "見出し: 今日の募集\nボタン: 参加する／募集を出す\n入力欄: 科目で探す\n文言: 空きコマに一緒に勉強する人",
};

// 画面の HTML の見本（ADR 0066）。stories は外へ読みに行かないよう、CDN を使わず style だけで書く。
const SAMPLE_SCREEN_HTML = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>body{margin:0;font-family:sans-serif;background:#F9F9FF;color:#191C21}header{padding:16px 20px;background:#fff;border-bottom:1px solid #C2C6D3;font-weight:700}main{padding:20px}h1{font-size:22px;margin:0 0 12px}.card{background:#fff;border:2px solid #004482;border-radius:12px;padding:16px;margin-bottom:12px}.button{display:block;margin-top:12px;padding:14px;border-radius:10px;background:#004482;color:#fff;text-align:center;font-weight:700}</style></head><body><div data-stitch-vh="min-h-[884px]===min-h-screen"><header>まちの掲示板</header><main><h1>近くの集まり</h1><div class="card">土曜の朝の清掃<span class="button">参加する</span></div><div class="card">公園の花壇づくり<span class="button">参加する</span></div></main></div></body></html>`;

export const SAMPLE_HTML_SCREEN = buildBoardImage({
  id: "74444444-4444-4444-8444-444444444444",
  seq: 4,
  kind: "code",
  x: 560,
  y: 60,
  width: 282,
  height: 640,
});

export const SAMPLE_HTML_SCREEN_SRC = `data:text/html;charset=utf-8,${encodeURIComponent(SAMPLE_SCREEN_HTML)}`;

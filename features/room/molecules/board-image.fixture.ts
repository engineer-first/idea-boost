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

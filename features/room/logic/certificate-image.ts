import { drawRoundedRect, prepareFont } from "./canvas-drawing";

/**
 * アイデア出しをやりきった証明書の中身。アイデア・課題・問い・テーマ・名前・ルームは
 * 受け取らない。見せてよい物だけをここに足す。
 */
export type CertificateContent = {
  /** 何をやりきったか。 */
  label: string;
  title: string;
  /** カードの種類の名前。 */
  kind: string;
  /** 人数・付箋の枚数・日付の短い文。 */
  meta: readonly string[];
  /** 盤面の付箋の色（#RRGGBB）。巻き上がる付箋に使う。 */
  noteColors: readonly string[];
};

export const CERTIFICATE_SIZE = { width: 320, height: 448 };

/**
 * 画面では層ごとに別のキャンバスへ描き、傾きに合わせて奥行きを付ける。
 * back：地と彩紋 / foil：箔が光る所だけを白く抜いた型 / figure：ロケットと付箋 / text：文字。
 */
export type CertificateLayer = "back" | "foil" | "figure" | "text";

const { width: WIDTH, height: HEIGHT } = CERTIFICATE_SIZE;
const CORNER = 16;
const FRAME = 7;
// ロケットと彩紋の中心。
const CENTER = { x: WIDTH / 2, y: 180 };
const TAU = Math.PI * 2;
const NOTE_LIMIT = 24;
const SITE_LABEL = "ideaboost.dev";

type Stops = readonly (readonly [number, string])[];

const RAINBOW = [
  "#FF7AB8",
  "#FFD36B",
  "#8DFFB0",
  "#6FE3FF",
  "#8F9BFF",
  "#E58BFF",
  "#FF7AB8",
];
const FRAME_FOIL: Stops = [
  [0, "#FFF6D8"],
  [0.14, "#E3B95C"],
  [0.28, "#FFE3EF"],
  [0.42, "#A9C6FF"],
  [0.56, "#D3FFF2"],
  [0.7, "#FFF0A8"],
  [0.86, "#CF9636"],
  [1, "#FFF1C9"],
];

const SHEEN: Stops = [
  [0, "rgba(255, 120, 190, 0.5)"],
  [0.12, "rgba(255, 214, 120, 0.42)"],
  [0.2, "rgba(120, 255, 200, 0.1)"],
  [0.36, "rgba(110, 220, 255, 0.05)"],
  [0.62, "rgba(140, 150, 255, 0.05)"],
  [0.76, "rgba(110, 230, 255, 0.45)"],
  [0.86, "rgba(235, 140, 255, 0.55)"],
  [0.94, "rgba(255, 180, 140, 0.3)"],
  [1, "rgba(255, 120, 190, 0)"],
];

function withStops(gradient: CanvasGradient, stops: Stops): CanvasGradient {
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  return gradient;
}

/** 中心のまわりを虹色が turns 周する地。 */
function rainbow(context: CanvasRenderingContext2D, turns: number) {
  const stops = Array.from({ length: turns }, (_, turn) =>
    RAINBOW.map(
      (color, index) =>
        [(turn + index / (RAINBOW.length - 1)) / turns, color] as const,
    ),
  ).flat();
  // 円すいのグラデーションが無い古いブラウザでは、斜めの虹色にする。
  const gradient =
    typeof context.createConicGradient === "function"
      ? context.createConicGradient(0, CENTER.x, CENTER.y)
      : context.createLinearGradient(0, 0, WIDTH, HEIGHT);
  return withStops(gradient, stops);
}

function glow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  stops: Stops,
): void {
  context.fillStyle = withStops(
    context.createRadialGradient(x, y, 0, x, y, radius),
    stops,
  );
  context.fillRect(0, 0, WIDTH, HEIGHT);
}

/** 彩紋（紙幣や証書の細い線の輪）を 1 本描く。 */
function drawGuilloche(
  context: CanvasRenderingContext2D,
  ring: { radius: number; swing: number; waves: number; lines: number },
): void {
  for (let line = 0; line < ring.lines; line++) {
    const phase = (line / ring.lines) * TAU;
    context.beginPath();
    for (let step = 0; step <= 540; step++) {
      const angle = (step / 540) * TAU;
      const radius =
        ring.radius * (1 + ring.swing * Math.cos(ring.waves * angle + phase));
      context.lineTo(
        CENTER.x + radius * Math.cos(angle),
        CENTER.y + radius * Math.sin(angle),
      );
    }
    context.stroke();
  }
}

const RINGS = [
  { radius: 138, swing: 0.07, waves: 28, lines: 12 },
  { radius: 112, swing: 0.13, waves: 18, lines: 12 },
  { radius: 78, swing: 0.2, waves: 12, lines: 10 },
] as const;

function drawEngraving(context: CanvasRenderingContext2D): void {
  context.lineWidth = 0.5;
  for (const ring of RINGS) drawGuilloche(context, ring);
}

function drawRays(context: CanvasRenderingContext2D): void {
  const count = 36;
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * TAU + 0.04;
    const half = (TAU / count) * (0.14 + 0.05 * ((index * 7) % 5));
    context.beginPath();
    context.moveTo(CENTER.x, CENTER.y);
    for (const edge of [angle - half, angle + half])
      context.lineTo(
        CENTER.x + 420 * Math.cos(edge),
        CENTER.y + 420 * Math.sin(edge),
      );
    context.fill();
  }
}

function clipInside(context: CanvasRenderingContext2D): void {
  drawRoundedRect(
    context,
    FRAME,
    FRAME,
    WIDTH - FRAME * 2,
    HEIGHT - FRAME * 2,
    CORNER - FRAME + 2,
  );
  context.clip();
}

function drawBack(context: CanvasRenderingContext2D): void {
  context.fillStyle = withStops(
    context.createLinearGradient(0, 0, WIDTH, HEIGHT),
    FRAME_FOIL,
  );
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.save();
  clipInside(context);
  glow(context, CENTER.x, CENTER.y, 330, [
    [0, "#5FA4FF"],
    [0.24, "#2559E0"],
    [0.55, "#23228F"],
    [1, "#0A0E36"],
  ]);
  context.globalCompositeOperation = "screen";
  context.globalAlpha = 0.34;
  context.fillStyle = rainbow(context, 2);
  drawRays(context);
  context.globalAlpha = 0.95;
  context.strokeStyle = rainbow(context, 2);
  drawEngraving(context);
  context.globalAlpha = 1;
  // 斜めに走る虹色のつや。止まった画像でも箔に見えるよう、地に焼き込む。
  context.globalCompositeOperation = "color-dodge";
  context.fillStyle = withStops(
    context.createLinearGradient(0, 40, WIDTH, 330),
    SHEEN,
  );
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.globalCompositeOperation = "screen";
  glow(context, CENTER.x, CENTER.y, 120, [
    [0, "rgba(255, 255, 255, 0.95)"],
    [0.3, "rgba(190, 225, 255, 0.55)"],
    [1, "rgba(120, 160, 255, 0)"],
  ]);
  context.restore();
}

function drawFoil(context: CanvasRenderingContext2D): void {
  // 枠はもともと明るいので弱く光らせ、白く飛ばさない。
  context.fillStyle = "#5A5A5A";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.save();
  clipInside(context);
  context.fillStyle = "#000000";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = "rgba(255, 255, 255, 0.42)";
  drawRays(context);
  context.strokeStyle = "#FFFFFF";
  drawEngraving(context);
  context.restore();
}

type FlyingNote = {
  x: number;
  y: number;
  scale: number;
  turn: number;
  skew: number;
  color: string;
  front: boolean;
};

/** 付箋がロケットのまわりを巻き上がる並び。色と枚数だけで決まり、いつ描いても同じになる。 */
function flyingNotes(colors: readonly string[]): FlyingNote[] {
  const shown = colors.slice(0, NOTE_LIMIT);
  return shown.map((color, index) => {
    const rise = (index + 0.5) / shown.length;
    const angle = 0.5 + rise * TAU * 2.2;
    const depth = Math.sin(angle);
    const x = Math.cos(angle) * (76 + rise * 44);
    const y = 124 - rise * 250 + depth * 16;
    return {
      x: CENTER.x + x,
      y: CENTER.y + y,
      scale: 0.86 + 0.34 * depth + (1 - rise) * 0.2,
      turn: Math.cos(angle) * 0.42 + ((index * 5) % 7) * 0.05 - 0.15,
      skew: Math.cos(angle + 1) * 0.24,
      color,
      // ロケットの胴に付箋を掛けない。
      front: depth > 0 && (Math.abs(x) > 62 || y > 96),
    };
  });
}

function drawNote(context: CanvasRenderingContext2D, note: FlyingNote): void {
  context.save();
  context.translate(note.x, note.y);
  context.rotate(note.turn);
  context.transform(1, note.skew, 0, 1, 0, 0);
  context.scale(note.scale, note.scale);
  context.shadowColor = "rgba(5, 10, 50, 0.5)";
  context.shadowBlur = 16;
  context.shadowOffsetY = 9;
  context.fillStyle = note.color;
  context.beginPath();
  context.moveTo(-13, -11);
  context.lineTo(13, -11);
  context.lineTo(13, 6);
  context.quadraticCurveTo(11, 11, 5, 11.5);
  context.lineTo(-13, 11);
  context.closePath();
  context.fill();
  context.shadowColor = "transparent";
  // めくれた角と、書いた跡。文字は描かない。
  context.fillStyle = "rgba(18, 29, 47, 0.16)";
  context.beginPath();
  context.moveTo(13, 6);
  context.quadraticCurveTo(6.5, 5.5, 5, 11.5);
  context.fill();
  context.fillStyle = "rgba(18, 29, 47, 0.3)";
  context.fillRect(-8.5, -5.5, 15, 1.7);
  context.fillRect(-8.5, -1.3, 10, 1.7);
  context.restore();
}

function traceHull(context: CanvasRenderingContext2D): void {
  context.beginPath();
  context.moveTo(0, -74);
  context.bezierCurveTo(29, -48, 33, 2, 18, 42);
  context.lineTo(-18, 42);
  context.bezierCurveTo(-33, 2, -29, -48, 0, -74);
}

function drawRocket(context: CanvasRenderingContext2D): void {
  const across = (from: number, to: number, stops: Stops) =>
    withStops(context.createLinearGradient(from, 0, to, 0), stops);
  context.save();
  context.translate(CENTER.x + 4, CENTER.y - 14);
  context.rotate(0.22);
  context.scale(1.2, 1.2);

  // 炎。外の暖色から、中の白へ細くする。
  for (const [half, length, stops] of [
    [
      20,
      128,
      [
        [0, "rgba(255, 170, 60, 0.95)"],
        [0.45, "rgba(255, 92, 92, 0.6)"],
        [1, "rgba(255, 60, 160, 0)"],
      ],
    ],
    [
      11,
      84,
      [
        [0, "rgba(255, 255, 255, 1)"],
        [0.5, "rgba(255, 236, 150, 0.9)"],
        [1, "rgba(255, 200, 90, 0)"],
      ],
    ],
  ] as const) {
    context.fillStyle = withStops(
      context.createLinearGradient(0, 44, 0, 44 + length),
      stops,
    );
    context.beginPath();
    context.moveTo(-half * 0.6, 44);
    context.bezierCurveTo(-half * 1.5, 70, -half * 0.3, 90, 0, 44 + length);
    context.bezierCurveTo(half * 0.3, 90, half * 1.5, 70, half * 0.6, 44);
    context.fill();
  }

  for (const side of [-1, 1]) {
    context.fillStyle = withStops(
      context.createLinearGradient(side * 14, 0, side * 44, 44),
      [
        [0, "#FFE27A"],
        [0.45, "#FFA32B"],
        [1, "#D9480F"],
      ],
    );
    context.beginPath();
    context.moveTo(side * 21, 0);
    context.bezierCurveTo(side * 42, 12, side * 48, 34, side * 41, 60);
    context.bezierCurveTo(side * 35, 47, side * 27, 42, side * 16, 42);
    context.fill();
  }
  context.fillStyle = across(-14, 14, [
    [0, "#1C2A52"],
    [0.35, "#9DB0E2"],
    [1, "#141D3D"],
  ]);
  drawRoundedRect(context, -13, 38, 26, 9, 3);
  context.fill();

  traceHull(context);
  context.fillStyle = across(-28, 28, [
    [0, "#8FAEFF"],
    [0.2, "#FFFFFF"],
    [0.48, "#F3F6FF"],
    [0.76, "#B4C3FF"],
    [1, "#6D5CE0"],
  ]);
  context.fill();
  context.save();
  context.clip();
  context.fillStyle = across(-26, 26, [
    [0, "#0A4FC4"],
    [0.28, "#69ACFF"],
    [0.6, "#1B63E6"],
    [1, "#083E9C"],
  ]);
  context.beginPath();
  context.moveTo(-40, -80);
  context.lineTo(40, -80);
  context.lineTo(40, -40);
  context.quadraticCurveTo(0, -28, -40, -40);
  context.fill();
  // 縁の照り返しと、胴のつや。
  context.fillStyle = "rgba(255, 255, 255, 0.6)";
  context.beginPath();
  context.ellipse(-14, -10, 3, 44, 0.07, 0, TAU);
  context.fill();
  context.restore();
  traceHull(context);
  context.strokeStyle = "rgba(255, 255, 255, 0.75)";
  context.lineWidth = 1;
  context.stroke();

  context.fillStyle = withStops(context.createLinearGradient(-14, -18, 14, 8), [
    [0, "#FFF6C8"],
    [0.5, "#F1B338"],
    [1, "#9C5B06"],
  ]);
  context.beginPath();
  context.arc(0, -4, 13.5, 0, TAU);
  context.fill();
  context.fillStyle = withStops(
    context.createRadialGradient(-3, -8, 0, -3, -8, 13),
    [
      [0, "#D3F6FF"],
      [0.45, "#2F8CF7"],
      [1, "#0B2D86"],
    ],
  );
  context.beginPath();
  context.arc(0, -4, 10, 0, TAU);
  context.fill();
  context.fillStyle = "rgba(255, 255, 255, 0.92)";
  context.beginPath();
  context.ellipse(-3.6, -8.6, 3.6, 2.1, -0.6, 0, TAU);
  context.fill();
  context.restore();
}

function drawSparkle(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  context.save();
  context.fillStyle = "#FFFFFF";
  context.shadowColor = "#FFFFFF";
  context.shadowBlur = size * 4;
  context.beginPath();
  for (let point = 0; point < 8; point++) {
    const angle = (point * Math.PI) / 4;
    const radius = point % 2 === 0 ? size : size * 0.15;
    context.lineTo(x + radius * Math.sin(angle), y - radius * Math.cos(angle));
  }
  context.fill();
  context.restore();
}

function drawFigure(
  context: CanvasRenderingContext2D,
  colors: readonly string[],
): void {
  const notes = flyingNotes(colors);
  for (const note of notes) if (!note.front) drawNote(context, note);
  drawRocket(context);
  for (const note of notes) if (note.front) drawNote(context, note);
  for (const [x, y, size] of [
    [48, 92, 9],
    [262, 72, 7],
    [286, 232, 10],
    [36, 246, 6],
    [108, 60, 4],
  ])
    drawSparkle(context, x, y, size);
}

/** 決めた大きさから始めて、幅に入るまで字を縮める。 */
function fitFont(
  context: CanvasRenderingContext2D,
  text: string,
  font: { weight: number; size: number; family: string },
  maxWidth: number,
): void {
  let size = font.size;
  do context.font = `${font.weight} ${size}px ${font.family}`;
  while (context.measureText(text).width > maxWidth && --size > 8);
}

function drawText(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: CertificateContent,
): void {
  context.save();
  clipInside(context);
  context.fillStyle = withStops(
    context.createLinearGradient(0, 270, 0, HEIGHT),
    [
      [0, "rgba(9, 12, 52, 0)"],
      [0.36, "rgba(9, 12, 52, 0.82)"],
      [1, "rgba(9, 12, 52, 0.96)"],
    ],
  );
  context.fillRect(0, 270, WIDTH, HEIGHT - 270);
  context.fillStyle = withStops(context.createLinearGradient(0, 0, 0, 74), [
    [0, "rgba(9, 12, 52, 0.72)"],
    [1, "rgba(9, 12, 52, 0)"],
  ]);
  context.fillRect(0, 0, WIDTH, 74);
  context.restore();

  context.textBaseline = "alphabetic";
  context.fillStyle = "#FFFFFF";
  context.textAlign = "left";
  context.font = `800 16px ${fontFamily}`;
  context.fillText("Idea Boost", 23, 37);
  context.textAlign = "right";
  context.font = `700 13px ${fontFamily}`;
  context.fillText(content.kind, WIDTH - 23, 36);

  context.textAlign = "center";
  context.font = `700 16px ${fontFamily}`;
  context.fillText(content.label, CENTER.x, 341);

  fitFont(
    context,
    content.title,
    { weight: 900, size: 44, family: fontFamily },
    WIDTH - 44,
  );
  context.lineJoin = "round";
  context.strokeStyle = "rgba(9, 12, 52, 0.9)";
  context.lineWidth = 8;
  context.strokeText(content.title, CENTER.x, 387);
  context.fillStyle = withStops(
    context.createLinearGradient(34, 350, 286, 392),
    [
      [0, "#FFF6CF"],
      [0.22, "#FFD35C"],
      [0.42, "#FFFFFF"],
      [0.6, "#FFC0DE"],
      [0.8, "#BFE3FF"],
      [1, "#FFF0B5"],
    ],
  );
  context.fillText(content.title, CENTER.x, 387);

  context.fillStyle = "#E9EDFF";
  const meta = content.meta.join("   ");
  fitFont(
    context,
    meta,
    { weight: 500, size: 12.5, family: fontFamily },
    WIDTH - 44,
  );
  context.fillText(meta, CENTER.x, 411);
  context.font = `700 11px ${fontFamily}`;
  context.fillText(SITE_LABEL, CENTER.x, 429);
}

/** 証明書の 1 つの層を (0, 0) から等倍で描く。倍率は呼び出し側が scale で決める。 */
export function drawCertificateLayer(
  context: CanvasRenderingContext2D,
  fontFamily: string,
  content: CertificateContent,
  layer: CertificateLayer,
): void {
  context.save();
  drawRoundedRect(context, 0, 0, WIDTH, HEIGHT, CORNER);
  context.clip();
  if (layer === "back") drawBack(context);
  else if (layer === "foil") drawFoil(context);
  else if (layer === "figure") drawFigure(context, content.noteColors);
  else drawText(context, fontFamily, content);
  context.restore();
}

/** 渡されたキャンバスへ、証明書の層を順に重ねて描く。 */
export async function paintCertificate(
  canvas: HTMLCanvasElement,
  content: CertificateContent,
  layers: readonly CertificateLayer[],
  scale: number,
): Promise<void> {
  const fontFamily = await prepareFont();
  canvas.width = Math.round(WIDTH * scale);
  canvas.height = Math.round(HEIGHT * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvasを利用できません。");
  context.scale(scale, scale);
  for (const layer of layers)
    drawCertificateLayer(context, fontFamily, content, layer);
}

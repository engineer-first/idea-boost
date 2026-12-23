import { canvasToBlob } from "./canvas-drawing";
import {
  CERTIFICATE_SIZE,
  type CertificateContent,
  paintCertificate,
} from "./certificate-image";
import {
  DECIDED_CARD_GEOMETRY,
  type DecidedCardContent,
  type DecidedCardShape,
  paintDecidedCard,
} from "./decided-card-image";

type Size = { width: number; height: number };
type Point = { x: number; y: number };

const GAP = 24;

/**
 * 証明書とアイデアのカードを、枠の中で重ねずいちばん大きく並べる（横か縦の、大きくできる方）。
 * 位置は枠の真ん中から各カードの真ん中まで。
 */
export function arrangeCards(
  box: Size,
  shape: DecidedCardShape,
  maxScale: number,
): { scale: number; certificate: Point; idea: Point } {
  const certificate = CERTIFICATE_SIZE;
  const idea = DECIDED_CARD_GEOMETRY[shape];
  const row = Math.min(
    (box.width - GAP) / (certificate.width + idea.width),
    box.height / Math.max(certificate.height, idea.height),
  );
  const column = Math.min(
    box.width / Math.max(certificate.width, idea.width),
    (box.height - GAP) / (certificate.height + idea.height),
  );
  const scale = Math.min(maxScale, Math.max(row, column));
  // 2 枚と間を合わせた真ん中が枠の真ん中に来るので、ずれは相手の大きさで決まる。
  const shift = (other: number) => (other * scale + GAP) / 2;
  return row >= column
    ? {
        scale,
        certificate: { x: -shift(idea.width), y: 0 },
        idea: { x: shift(certificate.width), y: 0 },
      }
    : {
        scale,
        certificate: { x: 0, y: -shift(idea.height) },
        idea: { x: 0, y: shift(certificate.height) },
      };
}

export type CardSet = {
  certificate: CertificateContent;
  /** 一緒に出すアイデアのカード。証明書だけのときは null にし、中身を渡さない。 */
  idea: DecidedCardContent | null;
};

const PORTRAIT_IMAGE = { width: 1080, height: 1350 };
const LANDSCAPE_IMAGE = { width: 1200, height: 675 };
const MARGIN = 60;

/**
 * 外へ出す画像（PNG）を端末の中で作る。画面に出ているカードと同じ絵に、淡い地を敷く。
 * サーバーへは何も送らない。
 */
export async function createCardSetPng(
  { certificate, idea }: CardSet,
  shape: DecidedCardShape,
): Promise<Blob> {
  // 証明書だけなら縦長の画像いっぱいに見せる。
  const size =
    idea !== null && shape === "landscape" ? LANDSCAPE_IMAGE : PORTRAIT_IMAGE;
  const box = {
    width: size.width - MARGIN * 2,
    height: size.height - MARGIN * 2,
  };
  const canvas = document.createElement("canvas");
  const cards: { canvas: HTMLCanvasElement; at: Point }[] = [];
  canvas.width = size.width;
  canvas.height = size.height;
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvasを利用できません。");
    const arranged =
      idea === null
        ? {
            scale: Math.min(
              box.width / CERTIFICATE_SIZE.width,
              box.height / CERTIFICATE_SIZE.height,
            ),
            certificate: { x: 0, y: 0 },
            idea: { x: 0, y: 0 },
          }
        : arrangeCards(box, shape, Number.POSITIVE_INFINITY);
    const certificateCanvas = document.createElement("canvas");
    cards.push({ canvas: certificateCanvas, at: arranged.certificate });
    await paintCertificate(
      certificateCanvas,
      certificate,
      ["back", "figure", "text"],
      arranged.scale,
    );
    if (idea !== null) {
      const ideaCanvas = document.createElement("canvas");
      cards.push({ canvas: ideaCanvas, at: arranged.idea });
      await paintDecidedCard(ideaCanvas, idea, shape, arranged.scale);
    }
    const backdrop = context.createLinearGradient(0, 0, 0, size.height);
    backdrop.addColorStop(0, "#F1F7FF");
    backdrop.addColorStop(1, "#D7E7FD");
    context.fillStyle = backdrop;
    context.fillRect(0, 0, size.width, size.height);
    context.shadowColor = "rgba(18, 29, 47, 0.28)";
    context.shadowBlur = 48;
    context.shadowOffsetY = 24;
    for (const card of cards)
      context.drawImage(
        card.canvas,
        size.width / 2 + card.at.x - card.canvas.width / 2,
        size.height / 2 + card.at.y - card.canvas.height / 2,
      );
    return await canvasToBlob(canvas);
  } finally {
    for (const used of [canvas, ...cards.map((card) => card.canvas)]) {
      used.width = 0;
      used.height = 0;
    }
  }
}

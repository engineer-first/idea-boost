// 描いた区画（JPEG）を 1 ページに並べただけの PDF を、依存を足さずに組み立てる。

export type PdfImagePlacement = {
  jpeg: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  /** 用紙の左上を原点にした置き場所（pt）。 */
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ImagePdfInput = {
  page: { width: number; height: number };
  images: readonly PdfImagePlacement[];
};

const encoder = new TextEncoder();

function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** 1 ページに JPEG を並べた PDF のバイト列。 */
export function buildImagePdf({ page, images }: ImagePdfInput): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array | string) => {
    const bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id - 1] = length;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };

  // 1: Catalog, 2: Pages, 3: Page, 4: 中身, 5〜: 区画の画像
  const imageIds = images.map((_, index) => 5 + index);
  const pageHeight = page.height;
  const content = images
    .map(
      (image, index) =>
        `q ${num(image.width)} 0 0 ${num(image.height)} ${num(image.x)} ${num(pageHeight - image.y - image.height)} cm /Im${index} Do Q`,
    )
    .join("\n");
  const contentBytes = encoder.encode(content);
  const xObjects = images
    .map((_, index) => `/Im${index} ${imageIds[index]} 0 R`)
    .join(" ");

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] /Resources << /XObject << ${xObjects} >> >> /Contents 4 0 R >>`,
  );
  object(4, `<< /Length ${contentBytes.length} >>`, contentBytes);
  images.forEach((image, index) => {
    object(
      imageIds[index],
      `<< /Type /XObject /Subtype /Image /Width ${image.pixelWidth} /Height ${image.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>`,
      image.jpeg,
    );
  });

  const xrefOffset = length;
  const count = offsets.length + 1;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (const offset of offsets) {
    push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const result = new Uint8Array(length);
  let position = 0;
  for (const chunk of chunks) {
    result.set(chunk, position);
    position += chunk.length;
  }
  return result;
}

import {
  GRAPH_MOCKUP_SUMMARY_MAX,
  GRAPH_MOCKUP_TITLE_MAX,
} from "@/contracts/outcome-graph";

/** 取り込んだ 1 画面。画像はこの後ブラウザで縮小してから送る。 */
export type MockupScreen = {
  title: string;
  summary: string;
  image: Blob | null;
  /** 画面の HTML そのもの（板で描く）。HTML の無い画面には無い。 */
  html?: string;
  /** デザインの Markdown の全文（板で文脈として持つ）。summary は短く切ってある。 */
  document?: string;
};

/** 取り込めなかった理由。画面の文言は呼ぶ側で訳す。 */
export class MockupImportError extends Error {
  constructor(readonly code: "unreadable" | "empty" | "too-large") {
    super(code);
  }
}

// zip の中身の上限。大きすぎる・数が多すぎる zip はブラウザで広げない。
const ZIP_ENTRIES_MAX = 500;
const ZIP_TOTAL_MAX = 60 * 1024 * 1024;

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const body = new Response(bytes as BodyInit).body;
  if (!body) throw new MockupImportError("unreadable");
  const stream = body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** zip を広げる。無圧縮と deflate だけに対応する（Stitch の書き出しはこの 2 つ）。 */
export async function unzip(
  data: ArrayBuffer,
): Promise<Map<string, Uint8Array>> {
  const view = new DataView(data);
  const bytes = new Uint8Array(data);
  let end = -1;
  for (let at = data.byteLength - 22; at >= 0; at -= 1)
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  if (end < 0) throw new MockupImportError("unreadable");
  const count = view.getUint16(end + 10, true);
  if (count > ZIP_ENTRIES_MAX) throw new MockupImportError("too-large");
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const files = new Map<string, Uint8Array>();
  let total = 0;
  try {
    for (let index = 0; index < count; index += 1) {
      if (view.getUint32(at, true) !== 0x02014b50)
        throw new MockupImportError("unreadable");
      const method = view.getUint16(at + 10, true);
      const compressed = view.getUint32(at + 20, true);
      const size = view.getUint32(at + 24, true);
      const nameLength = view.getUint16(at + 28, true);
      const extra = view.getUint16(at + 30, true);
      const comment = view.getUint16(at + 32, true);
      const local = view.getUint32(at + 42, true);
      const name = decoder.decode(
        bytes.subarray(at + 46, at + 46 + nameLength),
      );
      at += 46 + nameLength + extra + comment;
      if (name.endsWith("/")) continue;
      total += size;
      if (total > ZIP_TOTAL_MAX) throw new MockupImportError("too-large");
      const start =
        local +
        30 +
        view.getUint16(local + 26, true) +
        view.getUint16(local + 28, true);
      const body = bytes.subarray(start, start + compressed);
      if (method === 0) files.set(name, body);
      else if (method === 8) {
        const inflated = await inflate(body);
        if (inflated.length > size) throw new MockupImportError("too-large");
        files.set(name, inflated);
      }
    }
  } catch (cause) {
    if (cause instanceof MockupImportError) throw cause;
    throw new MockupImportError("unreadable");
  }
  return files;
}

function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

// アイコンの文字（Material Symbols の "arrow_back" など）は文言に入れない。
const ICON = /material-(symbols|icons)/;
const SKIP = "script,style,noscript,template,svg,head";

/**
 * 画面の HTML から、見出し・ボタン・入力欄・文言だけを抜き出した要約を作る。
 * DOMParser はスクリプトを動かさない。クラス名や CDN の参照は捨てる。
 */
export function summarizeHtml(
  html: string,
  fallbackTitle: string,
): { title: string; summary: string } {
  const document = new DOMParser().parseFromString(html, "text/html");
  const pageTitle = clean(document.querySelector("title")?.textContent);
  for (const element of document.querySelectorAll(SKIP)) element.remove();
  for (const element of document.querySelectorAll("[class]"))
    if (ICON.test(element.getAttribute("class") ?? "")) element.remove();
  const unique = (values: string[]) => [
    ...new Set(values.filter((value) => value.length > 0)),
  ];
  const headings = unique(
    [...document.querySelectorAll("h1,h2,h3")].map((element) =>
      clean(element.textContent),
    ),
  );
  const buttons = unique(
    [
      ...document.querySelectorAll(
        'button,a,[role="button"],input[type="submit"],input[type="button"]',
      ),
    ].map((element) =>
      clean(
        element instanceof HTMLInputElement
          ? element.value
          : element.textContent || element.getAttribute("aria-label"),
      ),
    ),
  );
  const inputs = unique(
    [
      ...document.querySelectorAll(
        'input:not([type="hidden"]):not([type="submit"]):not([type="button"]),textarea,select',
      ),
    ].map((element) =>
      clean(
        element.getAttribute("placeholder") ||
          element.getAttribute("aria-label") ||
          (element.id
            ? document.querySelector(`label[for="${CSS.escape(element.id)}"]`)
                ?.textContent
            : null) ||
          element.getAttribute("name"),
      ),
    ),
  );
  const taken = new Set([...headings, ...buttons]);
  const texts: string[] = [];
  const walker = document.createTreeWalker(
    document.body ?? document.documentElement,
    NodeFilter.SHOW_TEXT,
  );
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('h1,h2,h3,button,a,[role="button"]'))
      continue;
    const text = clean(node.textContent);
    if (text.length > 1 && !taken.has(text)) texts.push(text);
  }
  const lines = [
    ["見出し", headings],
    ["ボタン", buttons],
    ["入力欄", inputs],
    ["文言", unique(texts)],
  ] as const;
  let summary = "";
  for (const [label, values] of lines) {
    if (values.length === 0) continue;
    const line = `${summary ? "\n" : ""}${label}: ${values.join("／")}`;
    summary += line;
  }
  if (summary.length > GRAPH_MOCKUP_SUMMARY_MAX)
    summary = `${summary.slice(0, GRAPH_MOCKUP_SUMMARY_MAX - 1)}…`;
  const title = (pageTitle || headings[0] || fallbackTitle).slice(
    0,
    GRAPH_MOCKUP_TITLE_MAX,
  );
  return { title, summary };
}

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

function extension(name: string): string {
  return name.slice(name.lastIndexOf(".") + 1).toLowerCase();
}
function basename(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}
function dirname(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

/**
 * Stitch の .zip を画面に分ける。フォルダごとの HTML と画像を 1 画面にし、
 * HTML の無いフォルダは画像だけの画面、デザインの Markdown は画像の無い 1 枚にする。
 */
export async function screensFromZip(
  data: ArrayBuffer,
): Promise<MockupScreen[]> {
  const files = await unzip(data);
  const folders = new Map<string, { html?: string; image?: Blob }>();
  const notes: MockupScreen[] = [];
  const decoder = new TextDecoder();
  for (const [path, body] of files) {
    if (path.startsWith("__MACOSX/") || basename(path).startsWith("."))
      continue;
    const kind = extension(path);
    if (kind === "md") {
      const text = decoder.decode(body).trim();
      notes.push({
        title: basename(path).slice(0, GRAPH_MOCKUP_TITLE_MAX),
        summary:
          text.length > GRAPH_MOCKUP_SUMMARY_MAX
            ? `${text.slice(0, GRAPH_MOCKUP_SUMMARY_MAX - 1)}…`
            : text,
        image: null,
        document: text,
      });
      continue;
    }
    const folder = folders.get(dirname(path)) ?? {};
    if (kind === "html" || kind === "htm") folder.html = decoder.decode(body);
    else if (IMAGE_TYPES[kind] && !folder.image)
      folder.image = new Blob([body as BlobPart], { type: IMAGE_TYPES[kind] });
    else continue;
    folders.set(dirname(path), folder);
  }
  const screens: MockupScreen[] = [];
  // 画面はフォルダの名前の順（Stitch は「1.」「2.」…と番号を付ける）。zip の中の並びには頼らない。
  const ordered = [...folders].sort(([a], [b]) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  for (const [folder, { html, image }] of ordered) {
    const name = basename(folder) || `画面 ${screens.length + 1}`;
    const text = html
      ? summarizeHtml(html, name)
      : { title: name, summary: "" };
    screens.push({
      ...text,
      image: image ?? null,
      ...(html ? { html } : {}),
    });
  }
  const all = [...screens, ...notes];
  if (all.length === 0) throw new MockupImportError("empty");
  return all;
}

/** 貼ったコード（Stitch の Code to Clipboard）を、画像の無い 1 画面にする。 */
export function screenFromCode(
  code: string,
  fallbackTitle: string,
): MockupScreen {
  return { ...summarizeHtml(code, fallbackTitle), image: null };
}

/** 画像だけを入れたときの 1 画面。名前はファイル名から取る。 */
export function screenFromImage(file: File): MockupScreen {
  return {
    title: basename(file.name).slice(0, GRAPH_MOCKUP_TITLE_MAX) || "画面",
    summary: "",
    image: file,
  };
}

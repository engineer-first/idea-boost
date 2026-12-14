"use client";

// 貼った画面の HTML を、スクリプトの要らない HTML に焼き固める（ADR 0066）。
// Stitch の HTML は Tailwind の CDN（スクリプト）で見た目を作るので、貼った本人のタブで 1 度だけ
// 別の origin の iframe で動かし、できた CSS ごと文書を受け取る。受け取った物は信用せず、
// スクリプトなどを外してから保存する。ほかの参加者の板では、スクリプトを一切動かさない。

import { BOARD_HTML_BAKE_CSP } from "@/contracts/board-image";

// 外す要素。スクリプト、自動で移る meta、相対 URL の基点、ほかの文書の埋め込み。
const REMOVED =
  "script, noscript, meta[http-equiv], base, iframe, frame, frameset, object, embed, portal";

/** スクリプトと、外へ移る・埋め込む物を外した HTML。見た目（style・class・link の CSS）は残す。 */
export function sanitizeScreenHtml(html: string): string {
  // DOMParser はスクリプトを動かさない。
  const document = new DOMParser().parseFromString(html, "text/html");
  for (const element of document.querySelectorAll(REMOVED)) element.remove();
  for (const element of document.querySelectorAll("*"))
    for (const attribute of [...element.attributes])
      if (
        /^on/i.test(attribute.name) ||
        /^\s*javascript:/i.test(attribute.value)
      )
        element.removeAttribute(attribute.name);
  return `<!DOCTYPE html>\n${document.documentElement.outerHTML}`;
}

// iframe の中で、読み込み終えて Tailwind が CSS を書いた後に、文書を親へ送る。
const BAKER = (nonce: string) =>
  `<script>(function(){function s(){parent.postMessage({ibBake:${JSON.stringify(nonce)},html:document.documentElement.outerHTML},"*")}function w(){setTimeout(s,600)}if(document.readyState==="complete")w();else addEventListener("load",w)})()</script>`;

// 文書の頭（<head> の直後、無ければ <!DOCTYPE> の後）に CSP の meta を入れる。前に置くと互換モードになる。
function withPolicy(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${BOARD_HTML_BAKE_CSP}">`;
  const lower = html.toLowerCase();
  const head = lower.search(/<head[\s>]/);
  const headEnd = head < 0 ? -1 : lower.indexOf(">", head);
  if (headEnd >= 0)
    return `${html.slice(0, headEnd + 1)}${meta}${html.slice(headEnd + 1)}`;
  const doctype = lower.indexOf("<!doctype");
  const doctypeEnd = doctype < 0 ? -1 : lower.indexOf(">", doctype);
  return doctypeEnd >= 0
    ? `${html.slice(0, doctypeEnd + 1)}${meta}${html.slice(doctypeEnd + 1)}`
    : `${meta}${html}`;
}

export type BakeOptions = {
  /** 返事を待つ長さ。過ぎたら、スクリプトを外した元の HTML にする。 */
  timeoutMs?: number;
  /** 組ませる窓の大きさ（描くときと同じ）。 */
  width?: number;
  height?: number;
};

/**
 * 画面の HTML を、貼った本人のタブで 1 度だけ動かして、スクリプトの要らない HTML にする。
 * iframe は sandbox="allow-scripts" だけ（allow-same-origin なし）で、アプリのクッキー・保存域に触れない。
 */
export function bakeScreenHtml(
  html: string,
  { timeoutMs = 8000, width = 390, height = 884 }: BakeOptions = {},
): Promise<string> {
  return new Promise((resolve) => {
    const nonce = crypto.randomUUID();
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    Object.assign(frame.style, {
      position: "fixed",
      left: "-20000px",
      top: "0",
      width: `${width}px`,
      height: `${height}px`,
      border: "0",
      pointerEvents: "none",
    });
    let done = false;
    const finish = (result: string) => {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMessage);
      clearTimeout(timer);
      frame.remove();
      resolve(sanitizeScreenHtml(result));
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const data = event.data as { ibBake?: unknown; html?: unknown } | null;
      if (data?.ibBake !== nonce || typeof data.html !== "string") return;
      finish(data.html);
    };
    const timer = setTimeout(() => finish(html), timeoutMs);
    window.addEventListener("message", onMessage);
    frame.srcdoc = `${withPolicy(html)}\n${BAKER(nonce)}`;
    document.body.append(frame);
  });
}

// 案内動画（public/onboarding/*.webm）を Storybook から撮る共通の手順。
// story を開いて操作を録画し、動画枠（960×300）に合わせて切り出す。本番のデータには触れない。
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright";

// 動画枠（960×300）と同じ縦横比で切り出す。既定は画面の下端の、付箋の列と操作の段。
const frame = { width: 960, height: 300 };
const pageWidth = 1280;

// 撮影用の補助表示: 盤面ではポインターの位置を輪で示す。候補の上のはんこのカーソルや、
// 選んだシールのカーソルが出ている間は、アプリの表示がポインターの代わりになるので輪を隠す。
const decorate = `document.addEventListener("DOMContentLoaded", () => {
  const style = document.createElement("style");
  style.textContent =
    "#demo-cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgb(3 94 222/.35);border:2px solid #035ede;pointer-events:none}" +
    "#demo-cursor.hidden{display:none}";
  document.head.append(style);
  const cursor = document.createElement("div");
  cursor.id = "demo-cursor";
  cursor.style.left = "-50px";
  document.body.append(cursor);
  addEventListener("pointermove", (e) => {
    cursor.style.left = e.clientX + "px";
    cursor.style.top = e.clientY + "px";
    const over = e.target instanceof Element && e.target.closest("[data-adopt-target]");
    cursor.classList.toggle("hidden", Boolean(over));
  }, true);
  new MutationObserver(() => {
    cursor.style.opacity = document.querySelector("[data-testid=vote-stamp-cursor]") ? 0 : 1;
  }).observe(document.body, { childList: true, subtree: true });
});`;

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0)
    throw new Error(`${command} が失敗しました（終了コード ${result.status}）`);
}

/** prepare は読み込みを待って、録画に残す操作を返す。 */
export async function recordGuide({
  story,
  file,
  height = 720,
  area,
  prepare,
}: {
  story: string;
  file: string;
  /** 録画する画面の高さ。低いほど付箋の列が操作の段に近づき、上が切れない。 */
  height?: number;
  /** 切り出す場所の左上と幅。高さは動画枠の縦横比から決まる。 */
  area?: { x: number; y: number; width: number };
  prepare: (page: Page) => Promise<() => Promise<void>>;
}): Promise<void> {
  const viewport = { width: pageWidth, height };
  const cropWidth = area?.width ?? pageWidth;
  const cropHeight = Math.round((cropWidth * frame.height) / frame.width);
  const cropX = area?.x ?? 0;
  const cropY = area?.y ?? height - cropHeight;
  const base = process.argv[2] ?? "http://127.0.0.1:6006";
  const out = join(import.meta.dirname, "../public/onboarding", file);
  const workDir = await mkdtemp(join(tmpdir(), "board-guide-"));
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport,
      locale: "ja-JP",
      recordVideo: { dir: workDir, size: viewport },
    });
    await context.addInitScript(decorate);
    const page = await context.newPage();
    const started = Date.now();
    await page.goto(`${base}/iframe.html?id=${story}&viewMode=story`);
    const play = await prepare(page);
    // ここまでの読み込みは動画から切り落とす。
    const trimStart = (Date.now() - started) / 1000 + 0.3;
    await play();
    const duration = (Date.now() - started) / 1000 - trimStart;
    await context.close();

    const [video] = (await readdir(workDir)).filter((name) =>
      name.endsWith(".webm"),
    );
    if (!video) throw new Error("録画が見つかりません");
    run("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      trimStart.toFixed(2),
      "-i",
      join(workDir, video),
      "-t",
      duration.toFixed(2),
      "-vf",
      `crop=${cropWidth}:${cropHeight}:${cropX}:${cropY},scale=${frame.width}:${frame.height},fps=25`,
      "-an",
      "-c:v",
      "libvpx-vp9",
      "-b:v",
      "0",
      "-crf",
      "40",
      "-row-mt",
      "1",
      out,
    ]);
    console.log(`書き出しました: ${out}`);
  } finally {
    await browser.close();
    await rm(workDir, { recursive: true, force: true });
  }
}

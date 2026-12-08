// 1-5 の案内動画（public/onboarding/step-1-5.webm）を撮り直す。
// Storybook の「1-5 決定の案内動画の撮影用」（実際の RoomBoardView・架空の付箋）を開き、
// 開いた直後から決定するモードの盤面で、はんこのカーソルを付箋へ運んで押し、はんこが落ちるまでを撮る。
// 本番のデータには触れない。
//
//   npm run build-storybook && python3 -m http.server 6006 --directory storybook-static
//   node --no-warnings scripts/record-decide-guide.mts [http://127.0.0.1:6006]
//
// 必要なもの: ffmpeg（macOS なら `brew install ffmpeg`）。
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://127.0.0.1:6006";
const out = join(import.meta.dirname, "../public/onboarding/step-1-5.webm");
const viewport = { width: 1280, height: 720 };
// 動画枠（960×300）と同じ縦横比で、付箋の列と下の「決定するモード」の段を切り出す。
const crop = { x: 0, y: 320, width: 1280, height: 400 };

// 撮影用の補助表示: 盤面ではポインターの位置を輪で示す。候補の上ではアプリのはんこの
// カーソルがポインターの代わりになるので、輪を隠す。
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
});`;

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0)
    throw new Error(`${command} が失敗しました（終了コード ${result.status}）`);
}

const workDir = await mkdtemp(join(tmpdir(), "decide-guide-"));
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
  await page.goto(
    `${base}/iframe.html?id=room-roomboardview--decide-guide-recording&viewMode=story`,
  );
  await page.getByText("決定するモード", { exact: true }).waitFor();
  // scripts は DOM の型を読み込まないので、ブラウザ側の式は文字列で渡す。
  await page.evaluate("document.fonts.ready");
  const target = page.getByRole("button", {
    name: "採用する付箋: 学食の席が見つからない",
  });
  const box = await target.boundingBox();
  if (!box) throw new Error("候補が見つかりません");
  // ここまでの読み込みは動画から切り落とす。
  const trimStart = (Date.now() - started) / 1000 + 0.3;
  await page.mouse.move(560, 690);
  await page.waitForTimeout(700);
  // 盤面から候補へ運ぶ。候補の上ではカーソルがはんこになって付いて動く。
  await page.mouse.move(box.x + 40, box.y + 110, { steps: 25 });
  await page.waitForTimeout(250);
  await page.mouse.move(box.x + 90, box.y + 75, { steps: 12 });
  await page.waitForTimeout(700);
  await page.mouse.down();
  await page.waitForTimeout(90);
  await page.mouse.up();
  await page.waitForTimeout(1600);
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
    `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y},scale=960:300,fps=25`,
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

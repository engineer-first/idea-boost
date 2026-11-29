// README に載せる操作デモ（docs/images/readme-demo.webp）を作り直す。
// ルームを作る → アイデアを書く → シールで投票する → 1つに決める、を実ブラウザで操作して録り、
// 場面ごとに切り出してアニメーション WebP にする。録画はローカルの検証環境だけで行う
// （本番の数字と個人情報を混ぜないため）。
//
//   npm run dev:verify                          # 別の端末で起動しておく
//   node --no-warnings scripts/record-readme-demo.mts [http://localhost:3000]
//
// 必要なもの: ffmpeg と img2webp（macOS なら `brew install ffmpeg webp`）。
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Locator, type Page } from "playwright";

const base = process.argv[2] ?? "http://localhost:3000";
const out = join(import.meta.dirname, "../docs/images/readme-demo.webp");
const viewport = { width: 1280, height: 800 };
const speed = 1.15;
const fps = 12;
const width = 1080;
const quality = 72;

// 録画にだけ足す見た目: 開発用の表示とトーストを隠し、ポインターの位置を丸で示す。
// ブラウザ側で実行するため文字列で渡す（scripts は DOM の型を読み込まない）。
const decorate = `document.addEventListener("DOMContentLoaded", () => {
  const style = document.createElement("style");
  style.textContent =
    "nextjs-portal,[data-sonner-toaster]{display:none!important}" +
    "#demo-cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgb(3 94 222/.35);border:2px solid #035ede;pointer-events:none;transition:transform .12s}" +
    "#demo-cursor.down{transform:scale(.7)}";
  document.head.append(style);
  const cursor = document.createElement("div");
  cursor.id = "demo-cursor";
  cursor.style.left = "-50px";
  document.body.append(cursor);
  const follow = (e) => {
    cursor.style.left = e.clientX + "px";
    cursor.style.top = e.clientY + "px";
  };
  addEventListener("mousemove", follow, true);
  addEventListener("pointermove", follow, true);
  addEventListener("mousedown", () => cursor.classList.add("down"), true);
  addEventListener("mouseup", () => cursor.classList.remove("down"), true);
});`;

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`${command} が失敗しました（終了コード ${result.status}）`);
  }
}

const workDir = await mkdtemp(join(tmpdir(), "readme-demo-"));
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport,
  locale: "ja-JP",
  recordVideo: { dir: workDir, size: viewport },
});
await context.addInitScript({ content: decorate });

// 検証の操作パネル。録画には映さず、ボードの状態を切り替えるだけに使う。
const login = await context.newPage();
await login.goto(`${base}/login`);
await login.getByText("開発用ユーザーでログイン").click();
await login.waitForURL(/\/home/);
await login.goto(`${base}/dev/verify`);
const prepare = async (step: string) => {
  await login.getByRole("button", { name: new RegExp(`^${step}`) }).click();
};

const page: Page = await context.newPage();
const startedAt = Date.now();
const scenes: [number, number][] = [];
const scene = async (body: () => Promise<void>) => {
  const from = (Date.now() - startedAt) / 1000;
  await body();
  scenes.push([from, (Date.now() - startedAt) / 1000]);
};
const tap = async (target: Locator) => {
  const box = await target.boundingBox();
  if (!box) throw new Error("操作する要素が見つかりません");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 18,
  });
  await page.waitForTimeout(150);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
};
const note = (text: string) =>
  page
    .locator("[data-testid=note-card]")
    .filter({ has: page.locator("textarea", { hasText: text }) })
    .locator("button[data-canvas-note-surface]");

await page.goto(`${base}/home`);
await page.waitForTimeout(1200);
await page.mouse.move(640, 300);
await scene(async () => {
  await tap(page.locator("input[name=name]"));
  await page.keyboard.type("学園祭の出し物を決める", { delay: 70 });
  await tap(page.getByText("新しいルームを作成"));
  await page.waitForURL(/\/rooms\//);
  await page.waitForTimeout(1800);
});

await prepare("3-1");
await login.waitForTimeout(1200);
await page.goto(`${base}/dev/verify/board?verify=follow`);
await page.waitForTimeout(2500);
await page.getByRole("button", { name: "閉じる" }).click();
await page.waitForTimeout(800);
await page.mouse.move(640, 400);
await scene(async () => {
  await tap(page.locator('textarea[placeholder="付箋を書く"]'));
  await page.keyboard.type("図書館の空席をみんなで共有", { delay: 80 });
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1400);
});

await prepare("3-4");
await page.waitForTimeout(3500);
await page.mouse.move(640, 700);
await scene(async () => {
  await tap(page.getByRole("button", { name: /イチオシ/ }));
  await page.waitForTimeout(250);
  await tap(note("空きコマ勉強マッチ"));
  await page.waitForTimeout(400);
  await tap(page.getByRole("button", { name: /需要ありそう/ }));
  await page.waitForTimeout(250);
  for (const text of [
    "空きコマ勉強マッチ",
    "いま勉強中ボタン",
    "15分質問カフェ",
  ]) {
    await tap(note(text));
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(600);
});

await prepare("3-5");
await page.waitForTimeout(3800);
await scene(async () => {
  const target = note("空きコマ勉強マッチ");
  const box = await target.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
      steps: 18,
    });
  }
  await page.waitForTimeout(500);
  await tap(
    page.getByRole("button", {
      name: /採用するアイデア: 空きコマ勉強マッチ/,
    }),
  );
  await page.waitForTimeout(2200);
});

const video = page.video();
await context.close();
await browser.close();
const videoPath = await video?.path();
if (!videoPath) throw new Error("録画が保存されませんでした");

const trims = scenes.map(
  ([from, to], i) => `[0:v]trim=${from}:${to},setpts=PTS-STARTPTS[s${i}]`,
);
const joined = scenes.map((_, i) => `[s${i}]`).join("");
const frameDir = join(workDir, "frames");
run("mkdir", ["-p", frameDir]);
run("ffmpeg", [
  "-v",
  "error",
  "-i",
  videoPath,
  "-filter_complex",
  `${trims.join(";")};${joined}concat=n=${scenes.length}:v=1,setpts=PTS/${speed},fps=${fps},scale=${width}:-2:flags=lanczos[o]`,
  "-map",
  "[o]",
  join(frameDir, "f%04d.png"),
]);
const frames = (await readdir(frameDir)).sort().map((f) => join(frameDir, f));
const last = frames.pop();
if (!last) throw new Error("フレームを切り出せませんでした");
// 最後の「決定」の場面で少し止めてから先頭へ戻す。
run("img2webp", [
  "-loop",
  "0",
  "-lossy",
  "-q",
  String(quality),
  "-m",
  "6",
  "-d",
  String(Math.round(1000 / fps)),
  ...frames,
  "-d",
  "2500",
  last,
  "-o",
  out,
]);
await rm(workDir, { recursive: true, force: true });
const { size } = await stat(out);
console.log(`${out}（${(size / 1024).toFixed(0)} KB、${scenes.length} 場面）`);

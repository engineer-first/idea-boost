// 盤面の操作の重さを測る。本番ビルドの Storybook（計測ストーリーだけ）を実ブラウザで開き、
// 架空の付箋 N 枚の実際の RoomBoard で、パン・ズーム・付箋ドラッグ・ほかの参加者の同時操作の間の
// フレーム時間・長いタスク・入力から画面が変わるまでの時間・React の描画回数を数える。
// 使い方と読み方は docs/development/performance.md。
//
//   npm run perf:board                       # ビルドして 20・100・300 枚を CPU 等倍と 4 倍遅くして測る
//   PERF_BOARD_SKIP_BUILD=1 npm run perf:board
//
// 環境変数: PERF_BOARD_COUNTS（例 "20,300"）、PERF_BOARD_CPU（例 "1,4"）、
// PERF_BOARD_SCENARIOS（例 "pan-wheel,zoom"）、PERF_BOARD_OUT（JSON の出力先）、
// PERF_BOARD_SKIP_BUILD（1 でビルドを省く）、PERF_BOARD_DIR（測るビルドの場所）。
import { spawnSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { stat, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { type CDPSession, chromium, type Page } from "playwright";
import {
  arrivalsOf,
  DRAGS,
  endOf,
  gapOf,
  LINKS,
  qualityOf,
  type Sample,
} from "../../features/notes/logic/peer-motion.fixture.ts";
import {
  advanceStep,
  backgroundPoint,
  cardsAtLeast,
  followPeer,
  installProbe,
  openedMetrics,
  startCrowd,
  startPeerMoves,
  startRecording,
  stopCrowd,
  stopPeerMoves,
  stopRecording,
} from "./board-perf-page.mjs";
import { playPeerDrag } from "./peer-motion-page.mjs";

const projectDir = join(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir =
  process.env.PERF_BOARD_DIR ?? join(projectDir, "tmp/perf-storybook");
const counts = (process.env.PERF_BOARD_COUNTS ?? "20,100,300")
  .split(",")
  .map(Number);
const cpuRates = (process.env.PERF_BOARD_CPU ?? "1,4").split(",").map(Number);
const onlyScenarios =
  process.env.PERF_BOARD_SCENARIOS?.split(",").filter(Boolean);
const STORY_ID = "room-perf-board--notes-20";
// PERF_BOARD_PHASE=1-4 のように測るステップを選ぶ（"free" はフリーボード）。既定は 1-3（整理）。
const PHASE_KEY = process.env.PERF_BOARD_PHASE ?? "1-3";
// PERF_BOARD_VIEWPORT=390x844 でスマホ縦の幅（タッチ・高密度の画面）で測る。
const [viewportWidth, viewportHeight] = (
  process.env.PERF_BOARD_VIEWPORT ?? "1440x900"
)
  .split("x")
  .map(Number);
const VIEWPORT = { width: viewportWidth, height: viewportHeight };
const MOBILE = viewportWidth < 768;

type Metrics = {
  frames: number;
  frameP50: number;
  frameP95: number;
  frameMax: number;
  // 33ms を超えたフレーム（60fps の 2 フレーム分以上止まった）の数。
  slowFrames: number;
  longTasks: number;
  longTaskMs: number;
  // 入力イベントから、画面の DOM が変わった後の最初のフレームまで（目安）。
  inputToFrameP50: number;
  inputToFrameP95: number;
  reactCommits: number;
  // React が描画し直した部品の数（1 回の操作全体）。
  componentRenders: number;
  // 操作の間にメインスレッドが使った時間の内訳（CDP の Performance.getMetrics の差分）。
  scriptMs: number;
  layoutMs: number;
  styleMs: number;
  // 描き直しの多い部品（PERF_BOARD_NAMES=1 のときだけ意味のある名前になる）。
  topRenders: [string, number][];
};

const MIME: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

function serve(root: string): Promise<{ server: Server; url: string }> {
  const server = createServer(async (request, response) => {
    const path = normalize(
      decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname),
    );
    let file = join(root, path);
    if (!file.startsWith(root)) {
      response.writeHead(403).end();
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      response.writeHead(200, {
        "content-type": MIME[extname(file)] ?? "application/octet-stream",
      });
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({ server, url: `http://127.0.0.1:${port}` });
    }),
  );
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

async function mainThreadTimes(cdp: CDPSession) {
  const { metrics } = (await cdp.send("Performance.getMetrics")) as {
    metrics: { name: string; value: number }[];
  };
  const value = (name: string) =>
    metrics.find((metric) => metric.name === name)?.value ?? 0;
  return {
    script: value("ScriptDuration"),
    layout: value("LayoutDuration"),
    style: value("RecalcStyleDuration"),
  };
}

type ProfileNode = {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
};

// PERF_BOARD_PROFILE=1 のとき、操作の間に CPU を使った関数（自分の時間）の上位を出す。
function printProfile({
  profile,
}: {
  profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] };
}) {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map<string, number>();
  (profile.samples ?? []).forEach((id, index) => {
    const frame = byId.get(id)?.callFrame;
    if (!frame) return;
    const file = frame.url.split("/").at(-1) ?? "";
    const key = `${frame.functionName || "(anonymous)"} ${file}:${frame.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas?.[index] ?? 0));
  });
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
  for (const [key, micros] of top)
    process.stderr.write(`    ${(micros / 1000).toFixed(1)}ms ${key}\n`);
  // レイアウトを強いる呼び出し（getBoundingClientRect）を、どの関数が呼んだかで分ける。
  const parent = new Map<number, number>();
  for (const node of profile.nodes)
    for (const child of node.children ?? []) parent.set(child, node.id);
  const callers = new Map<string, number>();
  (profile.samples ?? []).forEach((id, index) => {
    if (byId.get(id)?.callFrame.functionName !== "getBoundingClientRect")
      return;
    const chain: string[] = [];
    for (
      let at = parent.get(id);
      at !== undefined && chain.length < 3;
      at = parent.get(at)
    ) {
      const frame = byId.get(at)?.callFrame;
      if (frame) chain.push(frame.functionName || "(anonymous)");
    }
    const key = chain.join(" < ");
    callers.set(
      key,
      (callers.get(key) ?? 0) + (profile.timeDeltas?.[index] ?? 0),
    );
  });
  for (const [key, micros] of [...callers.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8))
    process.stderr.write(
      `    getBoundingClientRect ${(micros / 1000).toFixed(1)}ms ← ${key}\n`,
    );
}

async function record(
  page: Page,
  cdp: CDPSession,
  action: () => Promise<void>,
): Promise<Metrics> {
  const before = await mainThreadTimes(cdp);
  const profiling = process.env.PERF_BOARD_PROFILE === "1";
  if (profiling) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.start");
  }
  await page.evaluate(startRecording);
  await action();
  await page.waitForTimeout(300);
  const after = await mainThreadTimes(cdp);
  if (profiling) printProfile(await cdp.send("Profiler.stop"));
  const raw = (await page.evaluate(stopRecording)) as {
    frames: number[];
    longTasks: number[];
    latencies: number[];
    commits: number;
    renders: number;
    byName: Record<string, number>;
    commitLog: number[][];
  };
  if (process.env.PERF_BOARD_COMMITS === "1")
    process.stderr.write(`    commits ${JSON.stringify(raw.commitLog)}\n`);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    frames: raw.frames.length,
    frameP50: round(percentile(raw.frames, 0.5)),
    frameP95: round(percentile(raw.frames, 0.95)),
    frameMax: round(Math.max(0, ...raw.frames)),
    slowFrames: raw.frames.filter((ms) => ms > 33.4).length,
    longTasks: raw.longTasks.length,
    longTaskMs: round(raw.longTasks.reduce((sum, ms) => sum + ms, 0)),
    inputToFrameP50: round(percentile(raw.latencies, 0.5)),
    inputToFrameP95: round(percentile(raw.latencies, 0.95)),
    reactCommits: raw.commits,
    componentRenders: raw.renders,
    scriptMs: Math.round((after.script - before.script) * 1000),
    layoutMs: Math.round((after.layout - before.layout) * 1000),
    styleMs: Math.round((after.style - before.style) * 1000),
    topRenders: Object.entries(raw.byName)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50),
  };
}

async function center(page: Page): Promise<{ x: number; y: number }> {
  const box = await page
    .locator("[data-canvas-background='true']")
    .first()
    .boundingBox();
  if (!box) throw new Error("盤面の背景が見つかりません。");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function warmUp(page: Page) {
  const point = await page.evaluate(backgroundPoint);
  if (!point) return;
  if (MOBILE) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(300);
}

// スマホ縦では手のひらツールが無く、背景を 1 本指でなぞってパンする。
async function touchPan(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const point = await page.evaluate(backgroundPoint);
  if (!point) throw new Error("盤面の背景が見える点が見つかりません。");
  const { x, y } = point;
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    px: number,
    py: number,
  ) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py, id: 1 }],
    });
  await touch("touchStart", x, y);
  for (let i = 0; i < 60; i += 1) {
    const t = i / 59;
    await touch("touchMove", x + Math.sin(t * Math.PI * 2) * 120, y + t * 120);
  }
  await touch("touchEnd", x, y);
  await cdp.detach();
}

// 次のステップ（同じフェーズの次。最後なら次のフェーズの 1）。
function nextStep(phaseKey: string) {
  const [phase, step] = phaseKey.split("-").map(Number);
  const last = { 1: 5, 2: 4, 3: 5 }[phase] ?? 5;
  return step < last
    ? { kind: "step", phase, step: step + 1 }
    : { kind: "step", phase: Math.min(phase + 1, 3), step: 1 };
}

// ステップやボードの種類で使えない場面を外す。
async function applies(page: Page, scenario: string): Promise<boolean> {
  if (scenario === "pen-draw")
    return (await page.getByRole("button", { name: "ペン" }).count()) > 0;
  if (MOBILE && /marquee|group-drag/.test(scenario)) return false;
  if (scenario === "step-switch") return PHASE_KEY !== "free";
  if (scenario === "pan-drag" && !MOBILE)
    return (
      (await page.getByRole("button", { name: "手のひらツール" }).count()) > 0
    );
  return true;
}

const scenarios: Record<string, (page: Page) => Promise<void>> = {
  // トラックパッドの 2 本指スクロールと同じホイールでのパン。
  "pan-wheel": async (page) => {
    const { x, y } = await center(page);
    await page.mouse.move(x, y);
    for (let i = 0; i < 60; i += 1) {
      await page.mouse.wheel(i < 30 ? 12 : -12, i < 30 ? 8 : -8);
      await page.waitForTimeout(16);
    }
  },
  // 手のひらツールで背景をドラッグしてパン（スマホ・タブレットの 1 本指のパンと同じ経路）。
  "pan-drag": async (page) => {
    if (MOBILE) {
      await touchPan(page);
      return;
    }
    await page.getByRole("button", { name: "手のひらツール" }).click();
    const { x, y } = await center(page);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 0; i < 60; i += 1) {
      const t = i / 59;
      await page.mouse.move(x + Math.sin(t * Math.PI * 2) * 300, y + t * 120);
    }
    await page.mouse.up();
    await page.getByRole("button", { name: "選択ツール" }).click();
  },
  // Ctrl + ホイール（トラックパッドのピンチと同じ）でズーム。
  zoom: async (page) => {
    const { x, y } = await center(page);
    await page.mouse.move(x, y);
    await page.keyboard.down("Control");
    for (let i = 0; i < 40; i += 1) {
      await page.mouse.wheel(0, i < 20 ? -20 : 20);
      await page.waitForTimeout(16);
    }
    await page.keyboard.up("Control");
  },
  // 本人の付箋を 1 枚掴んで動かす。
  "note-drag": async (page) => {
    const box = await page
      .locator("[data-testid='note-card'] button[aria-label='付箋']")
      .first()
      .boundingBox();
    if (!box) throw new Error("付箋が見つかりません。");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 60; i += 1) {
      await page.mouse.move(x + i * 5, y + Math.sin(i / 6) * 40);
    }
    await page.mouse.up();
    await page.keyboard.press("Escape");
  },
  // 背景から斜めに引いて、範囲で選ぶ。
  marquee: async (page) => {
    const point = await page.evaluate(backgroundPoint);
    if (!point) throw new Error("盤面の背景が見える点が見つかりません。");
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    for (let i = 1; i <= 60; i += 1)
      await page.mouse.move(point.x + i * 12, point.y + i * 9);
    await page.mouse.up();
    await page.keyboard.press("Escape");
  },
  // 範囲で選んだ付箋を、まとめて動かす。
  "group-drag": async (page) => {
    await page.keyboard.press("ControlOrMeta+a");
    await page.waitForTimeout(200);
    await scenarios["note-drag"](page);
  },
  // 付箋を開いて文を書く。
  "note-type": async (page) => {
    await page
      .locator("[data-testid='note-card'] button[aria-label='付箋']")
      .first()
      .dblclick();
    await page.locator("[data-testid='note-card'] textarea").first().waitFor();
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press("a");
      await page.waitForTimeout(40);
    }
    await page.keyboard.press("Escape");
  },
  // 4 人が同時に付箋を動かしている間に、本人が付箋を動かす・文を書く。
  "crowd-note-drag": async (page) => {
    await page.evaluate(startCrowd, 4);
    await scenarios["note-drag"](page);
    await page.evaluate(stopCrowd);
  },
  "crowd-note-type": async (page) => {
    await page.evaluate(startCrowd, 4);
    await scenarios["note-type"](page);
    await page.evaluate(stopCrowd);
  },
  // ほかの参加者が付箋を動かし続けている間に、本人がホイールでパンする。
  "peer-move-while-pan": async (page) => {
    await page.evaluate(startPeerMoves, "both");
    await scenarios["pan-wheel"](page);
    await page.evaluate(stopPeerMoves);
  },
  // フリーボードのペンで 1 本線を描く。
  "pen-draw": async (page) => {
    // ペンを選ぶと描く層が盤面を覆うので、描き始める点は先に選ぶ。
    const point = await page.evaluate(backgroundPoint);
    if (!point) throw new Error("盤面の背景が見える点が見つかりません。");
    await page.getByRole("button", { name: "ペン" }).first().click();
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    for (let i = 1; i <= 60; i += 1)
      await page.mouse.move(point.x + i * 4, point.y + Math.sin(i / 5) * 40);
    await page.mouse.up();
    await page.getByRole("button", { name: "ペン" }).first().click();
  },
  // ほかの参加者がカーソルだけを動かしている間に、本人がパンする。
  "peer-cursor-while-pan": async (page) => {
    await page.evaluate(startPeerMoves, "cursor");
    await scenarios["pan-wheel"](page);
    await page.evaluate(stopPeerMoves);
  },
  // 次のステップへ進んだ通知を受けて、画面が切り替わるまで（最後に測る。元へは戻さない）。
  "step-switch": async (page) => {
    await page.evaluate(advanceStep, nextStep(PHASE_KEY));
    await page.waitForTimeout(1000);
  },
};

async function measure(
  baseUrl: string,
  count: number,
  cpu: number,
  countRenders: boolean,
) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: VIEWPORT,
      ...(MOBILE ? { deviceScaleFactor: 3, hasTouch: true } : {}),
    });
    await page.addInitScript(installProbe, countRenders);
    // 開く速さも同じ CPU の遅さで測るため、開く前から遅くする。
    const cdp: CDPSession = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    // PERF_BOARD_PROFILE=1 のとき、開き始めから付箋が出るまでの CPU の内訳も出す。
    const profilingOpen = process.env.PERF_BOARD_PROFILE === "1";
    if (profilingOpen) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.start");
    }
    await page.goto(
      `${baseUrl}/iframe.html?id=${STORY_ID}&viewMode=story&args=noteCount:${count};phaseKey:${PHASE_KEY}`,
    );
    await page.waitForFunction(cardsAtLeast, count, {
      polling: "raf",
      timeout: 60_000,
    });
    const opened = await page.evaluate(openedMetrics, count);
    if (profilingOpen) {
      process.stderr.write(`  ${count}枚 CPU${cpu}x open の内訳\n`);
      printProfile(await cdp.send("Profiler.stop"));
    }
    await page.waitForTimeout(1000);
    // 最初の操作で効果音の準備（AudioContext の作成）が 1 回だけ走る。ヘッドレスでは音の出力が
    // 擬似のため約 60〜90ms かかる（実際の Chrome では数 ms）ので、計測の前に 1 回触っておく。
    await warmUp(page);
    await cdp.send("Performance.enable");
    // ほかの人の動きの遅れと滑らかさ。40ms ごとに届く回線と、届く間隔が揺れる回線。
    if (!countRenders && (!onlyScenarios || onlyScenarios.includes("follow")))
      for (const [name, intervals] of [
        ["そろった間隔", Array(60).fill(40)],
        ["揺れる間隔", Array(30).fill([10, 70]).flat()],
      ] as const)
        process.stderr.write(
          `${String(count).padStart(3)}枚 CPU${cpu}x follow（${name}） ${JSON.stringify(await page.evaluate(followPeer, intervals))}\n`,
        );
    // ほかの人がとても速く動かしたときの見え方。
    if (
      !countRenders &&
      (!onlyScenarios || onlyScenarios.includes("fast-peer"))
    )
      for (const [link, conditions] of Object.entries(LINKS))
        for (const [name, drag] of Object.entries(DRAGS)) {
          const arrivals = arrivalsOf(drag, conditions);
          const samples = (await page.evaluate(playPeerDrag, {
            arrivals,
            startX: drag.startX,
            endAt: endOf(drag, arrivals),
          })) as Sample[];
          const note = qualityOf(
            drag,
            samples.map(({ at, note }) => ({ at, x: note })),
          );
          process.stderr.write(
            `${String(count).padStart(3)}枚 CPU${cpu}x fast-peer（${link}・${name}） ${JSON.stringify({ ...note, gapPx: gapOf(samples) })}\n`,
          );
          if (process.env.PERF_BOARD_SAMPLES === "1")
            process.stderr.write(`    samples ${JSON.stringify(samples)}\n`);
        }
    const results: Record<string, Metrics> = {};
    for (const [name, run] of Object.entries(scenarios)) {
      if (onlyScenarios && !onlyScenarios.includes(name)) continue;
      if (!(await applies(page, name))) continue;
      results[name] = await record(page, cdp, () => run(page));
    }
    return { results, opened };
  } finally {
    await browser.close();
  }
}

async function main() {
  if (process.env.PERF_BOARD_SKIP_BUILD !== "1") {
    const build = spawnSync(
      process.execPath,
      [
        join(projectDir, "node_modules/storybook/dist/bin/dispatcher.js"),
        "build",
        "-c",
        "scripts/perf/storybook",
        "-o",
        outDir,
        "--quiet",
      ],
      { cwd: projectDir, stdio: "inherit" },
    );
    if (build.status !== 0)
      throw new Error("Storybook のビルドに失敗しました。");
  }
  const { server, url } = await serve(outDir);
  const report: Record<string, unknown>[] = [];
  try {
    for (const count of counts) {
      for (const cpu of cpuRates) {
        // 描画回数を数える走査は重いので、時間を測る回とは分けて数える。
        const { results: timing, opened } = await measure(
          url,
          count,
          cpu,
          false,
        );
        // PERF_BOARD_RENDERS=0 で、描画回数を数える 2 回目を省く（時間だけを見るとき）。
        const { results: renders } =
          process.env.PERF_BOARD_RENDERS === "0"
            ? { results: {} as Record<string, Metrics> }
            : await measure(url, count, cpu, true);
        report.push({
          notes: count,
          cpu: `${cpu}x`,
          scenario: "open",
          ...opened,
        });
        process.stderr.write(
          `${String(count).padStart(3)}枚 CPU${cpu}x ${"open".padEnd(20)} ` +
            `付箋が出るまで ${opened.openMs}ms longtask ${opened.longTasks}(${opened.longTaskMs}ms)\n`,
        );
        for (const [scenario, metrics] of Object.entries(timing)) {
          const row = {
            notes: count,
            cpu: `${cpu}x`,
            scenario,
            ...metrics,
            componentRenders: renders[scenario]?.componentRenders ?? 0,
            topRenders: renders[scenario]?.topRenders ?? [],
          };
          report.push(row);
          process.stderr.write(
            `${String(count).padStart(3)}枚 CPU${cpu}x ${scenario.padEnd(20)} ` +
              `frame p50 ${metrics.frameP50}ms p95 ${metrics.frameP95}ms max ${metrics.frameMax}ms ` +
              `slow ${metrics.slowFrames}/${metrics.frames} longtask ${metrics.longTasks}(${metrics.longTaskMs}ms) ` +
              `input→frame p50 ${metrics.inputToFrameP50}ms p95 ${metrics.inputToFrameP95}ms ` +
              `commits ${metrics.reactCommits} renders ${row.componentRenders} ` +
              `script ${metrics.scriptMs}ms layout ${metrics.layoutMs}ms style ${metrics.styleMs}ms\n`,
          );
          if (process.env.PERF_BOARD_NAMES === "1")
            process.stderr.write(
              `    ${row.topRenders.map(([name, count]) => `${name} ${count}`).join(", ")}\n`,
            );
        }
      }
    }
  } finally {
    server.close();
  }
  const json = JSON.stringify(report, null, 2);
  if (process.env.PERF_BOARD_OUT)
    await writeFile(process.env.PERF_BOARD_OUT, json);
  process.stdout.write(`${json}\n`);
}

await main();

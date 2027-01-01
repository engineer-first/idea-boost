// 主な流れ（LP → ログイン → ホーム → ルームを作る → 開始待ち → スタート → ステップの切り替え）を
// 実ブラウザで通し、場面ごとに「押してから使えるまで」・通信の内訳・長いタスク・レイアウトのずれと、
// 画面のコマの差分（白い画面のはさまり・中身の入れ替わり）を記録する。
// 使い方と読み方は docs/development/performance.md。
//
//   npm run dev:api & npm run dev               # 別の端末で起動しておく
//   npm run perf:flow                           # 手元（開発用ユーザーでログイン）
//   PERF_FLOW_BASE=https://ideaboost.dev npm run perf:flow   # 本番（ゲストで入り、試し用のルームだけを作る）
//
// 環境変数: PERF_FLOW_BASE、PERF_FLOW_RUNS（ルーム作成を測る回数。既定 3）、
// PERF_FLOW_STEPS（切り替えるステップの数。既定 2）、PERF_FLOW_CPU（CPU を何倍遅くするか。既定 1）、
// PERF_FLOW_VIEWPORT（既定 1440x900）、PERF_FLOW_STATE（ログイン状態の保存先。本番で使い回す）、
// PERF_FLOW_OUT（結果の置き場。既定 tmp/perf/flow）、PERF_FLOW_FRAMES（all でコマを全部残す）。
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type BrowserContext,
  type CDPSession,
  chromium,
  type Locator,
  type Page,
  type Request,
} from "playwright";
import {
  analyzeFrames,
  type FrameReport,
  redactUrls,
  sceneFrames,
} from "./flow-frames.mts";
import { decodeFrames, installFlowProbe } from "./flow-page.mjs";

const projectDir = join(dirname(fileURLToPath(import.meta.url)), "../..");
const base = (process.env.PERF_FLOW_BASE ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
const local = /\/\/(localhost|127\.0\.0\.1)(:|$)/.test(base);
const runs = Number(process.env.PERF_FLOW_RUNS ?? 3);
const stepCount = Number(process.env.PERF_FLOW_STEPS ?? 2);
const cpu = Number(process.env.PERF_FLOW_CPU ?? 1);
const [width, height] = (process.env.PERF_FLOW_VIEWPORT ?? "1440x900")
  .split("x")
  .map(Number);
const outDir = resolve(
  projectDir,
  process.env.PERF_FLOW_OUT ?? "tmp/perf/flow",
);
const statePath = process.env.PERF_FLOW_STATE;
const keepAllFrames = process.env.PERF_FLOW_FRAMES === "all";
// 本番ではアクセス解析で区別できるよう、開くページに印を付ける。
const tag = local ? "" : "utm_source=agent-check";
const withTag = (path: string) =>
  tag ? `${base}${path}${path.includes("?") ? "&" : "?"}${tag}` : base + path;
const ROOM_NAME = "agent-check perf";
const GRID = { cols: 96, rows: 60 };

type ProbeEntry =
  | { kind: "longtask"; at: number; ms: number }
  | {
      kind: "shift";
      at: number;
      value: number;
      afterInput: boolean;
      sources: { node: string; from: number[]; to: number[] }[];
    }
  | { kind: "lcp"; at: number; ms: number; node: string }
  | { kind: "fcp"; at: number; ms: number }
  | { kind: "interaction"; at: number; ms: number; name: string }
  | { kind: "press"; at: number };
type Call = {
  kind: "document" | "rsc" | "action" | "api" | "ws";
  label: string;
  startedAt: number;
  ttfbMs?: number;
  endMs?: number;
  status?: number;
};
type Trial = {
  readyMs: number;
  marks: Record<string, number>;
  calls: Call[];
  longTaskMs: number;
  longTasks: number;
  cls: number;
  shiftAfterInput: number;
  shifts: { atMs: number; value: number; afterInput: boolean; node: string }[];
  lcpMs?: number;
  frames: FrameReport;
};

const probe: ProbeEntry[] = [];
const calls: Call[] = [];
const wsFrames: { at: number; type: string }[] = [];
const screencast: { at: number; data: string }[] = [];
const results = new Map<string, Trial[]>();

// 部屋の ID・入室の控え・検索文字列は結果に残さない。
const tidyPath = (url: URL) => redactUrls(url.pathname);

// 作成と並べて張る接続（/api/room-creations/:id/ws）も、そのルームの接続として数える。
const isRoomSocket = (url: URL) =>
  /^\/api\/(rooms|room-creations)\//.test(url.pathname);

function watchNetwork(page: Page) {
  const host = new URL(base).host;
  const open = new Map<Request, Call>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.host !== host || url.pathname.startsWith("/cdn-cgi/")) return;
    const type = request.resourceType();
    const headers = request.headers();
    const action = headers["next-action"];
    const kind: Call["kind"] | null = action
      ? "action"
      : headers.rsc
        ? "rsc"
        : type === "document"
          ? "document"
          : url.pathname.startsWith("/api/")
            ? "api"
            : null;
    if (!kind) return;
    // Server Action は名前が送られないので、関数の ID の頭で見分ける。
    const label = `${request.method()} ${tidyPath(url)}${action ? ` #${action.slice(0, 6)}` : ""}`;
    const call: Call = { kind, label, startedAt: Date.now() };
    open.set(request, call);
    calls.push(call);
  });
  page.on("requestfinished", (request) => {
    const call = open.get(request);
    if (!call) return;
    const timing = request.timing();
    call.ttfbMs = Math.round(timing.responseStart);
    call.endMs = Math.round(timing.responseEnd);
    void request.response().then((response) => {
      call.status = response?.status();
    });
  });
  page.on("websocket", (socket) => {
    const url = new URL(socket.url());
    if (!isRoomSocket(url)) return;
    const call: Call = {
      kind: "ws",
      label: `WS ${tidyPath(url)}`,
      startedAt: Date.now(),
    };
    calls.push(call);
    socket.on("framereceived", ({ payload }) => {
      let type = "binary";
      try {
        type = String(JSON.parse(String(payload)).type);
      } catch {
        // JSON でない枠は種類だけ数える。
      }
      call.endMs ??= Date.now() - call.startedAt;
      wsFrames.push({ at: Date.now(), type });
    });
  });
}

async function startScreencast(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", (frame) => {
    screencast.push({
      at: (frame.metadata.timestamp ?? Date.now() / 1000) * 1000,
      data: frame.data,
    });
    void cdp
      .send("Page.screencastFrameAck", { sessionId: frame.sessionId })
      .catch(() => {});
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 70,
    maxWidth: 960,
    maxHeight: 600,
    everyNthFrame: 1,
  });
  if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
  // WebSocket は「握手が終わるまで」と「最初の知らせが届くまで」を分けて見る。
  await cdp.send("Network.enable");
  const sockets = new Map<string, number>();
  cdp.on("Network.webSocketCreated", ({ requestId, url }) => {
    if (isRoomSocket(new URL(url))) sockets.set(requestId, Date.now());
  });
  cdp.on("Network.webSocketHandshakeResponseReceived", ({ requestId }) => {
    const createdAt = sockets.get(requestId);
    if (createdAt === undefined) return;
    wsFrames.push({ at: Date.now(), type: "握手" });
    const call = calls.findLast((item) => item.kind === "ws");
    if (call) call.ttfbMs = Date.now() - createdAt;
  });
  return cdp;
}

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};

const browser = await chromium.launch();
const exists = async (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );
const context: BrowserContext = await browser.newContext({
  viewport: { width, height },
  locale: "ja-JP",
  ...(statePath && (await exists(statePath))
    ? { storageState: statePath }
    : {}),
});
await context.exposeBinding("__perfFlowSink", (_source, entry: ProbeEntry) => {
  probe.push(entry);
});
await context.addInitScript(installFlowProbe);
const page = await context.newPage();
page.setDefaultTimeout(30_000);
watchNetwork(page);
await startScreencast(page);
// コマを数える専用の空のページ（アプリの画面とは別）。
const decoder = await context.newPage();
const runDir = join(outDir, new Date().toISOString().replace(/[:.]/g, "-"));
await mkdir(runDir, { recursive: true });

// 1 つの場面を測る。act で操作し、ready で「使える」状態を待つ。marks は途中の節目。
// originWs を渡すと、その種類の知らせが届いた時刻を起点にする（予告の 5 秒を除いて切り替えを測る）。
async function scene(
  name: string,
  act: () => Promise<void>,
  ready: (mark: (label: string) => void) => Promise<void>,
  originWs?: string[],
): Promise<Trial> {
  await page.waitForTimeout(300);
  const from = Date.now();
  probe.length = 0;
  calls.length = 0;
  wsFrames.length = 0;
  // 止まった画面から始まる場面のために、直前のコマを「変わる前の画面」として残す。
  screencast.splice(0, screencast.length - 1);
  const marks: Record<string, number> = {};
  await act();
  // 起点は、ページが受け取った最後の押下。Playwright が押せる状態を待つ時間を除く。
  const press = probe.findLast((entry) => entry.kind === "press")?.at;
  let start = press && press >= from ? press : from;
  if (originWs) {
    await wsSeen(originWs)();
    start =
      wsFrames.find((frame) => originWs.includes(frame.type))?.at ?? start;
  }
  await ready((label) => {
    marks[label] = Date.now() - start;
  });
  const readyMs = Date.now() - start;
  // 使えるようになった後に遅れて入れ替わる所も拾う。
  await page.waitForTimeout(1500);
  const end = Date.now();
  for (const frame of wsFrames)
    if (frame.at >= start) marks[`ws:${frame.type}`] ??= frame.at - start;
  const shots = sceneFrames(screencast, start, end);
  const grids = (await decoder.evaluate(decodeFrames, {
    frames: shots.map((f) => f.data),
    ...GRID,
  })) as number[][];
  const frames = analyzeFrames(
    shots.map((f, i) => ({ atMs: f.at - start, grid: grids[i] })),
    GRID,
    readyMs,
  );
  const trialIndex = results.get(name)?.length ?? 0;
  const keep = keepAllFrames
    ? shots.map((_, i) => i)
    : frames.evidence.map((e) => e.frame);
  for (const index of new Set(keep)) {
    const shot = shots[index];
    if (!shot) continue;
    await writeFile(
      join(
        runDir,
        `${name}-${trialIndex + 1}-${String(Math.round(shot.at - start)).padStart(5, "0")}ms.jpg`,
      ),
      Buffer.from(shot.data, "base64"),
    );
  }
  const shifts = probe.filter((e) => e.kind === "shift" && e.at >= start);
  const longTasks = probe.filter((e) => e.kind === "longtask" && e.at >= start);
  const trial: Trial = {
    readyMs,
    marks,
    calls: calls
      .filter((call) => call.startedAt >= start - 50)
      .map((call) => ({ ...call, startedAt: call.startedAt - start })),
    longTasks: longTasks.length,
    longTaskMs: longTasks.reduce(
      (sum, e) => sum + (e.kind === "longtask" ? e.ms : 0),
      0,
    ),
    cls: shifts.reduce(
      (sum, e) => sum + (e.kind === "shift" && !e.afterInput ? e.value : 0),
      0,
    ),
    shiftAfterInput: shifts.reduce(
      (sum, e) => sum + (e.kind === "shift" && e.afterInput ? e.value : 0),
      0,
    ),
    shifts: shifts.flatMap((e) =>
      e.kind === "shift" && e.value >= 0.001
        ? [
            {
              atMs: Math.round(e.at - start),
              value: Number(e.value.toFixed(4)),
              afterInput: e.afterInput,
              node: e.sources.map((s) => s.node).join(" / "),
            },
          ]
        : [],
    ),
    lcpMs: probe.findLast((e) => e.kind === "lcp")?.ms,
    frames,
  };
  results.set(name, [...(results.get(name) ?? []), trial]);
  process.stdout.write(
    `  ${name}: ${readyMs}ms（最初の変化 ${frames.firstChangeMs ?? "—"}ms・落ち着くまで ${frames.settledMs ?? "—"}ms）\n`,
  );
  return trial;
}

function wsSeen(types: string[]) {
  return async () => {
    const deadline = Date.now() + 30_000;
    while (!wsFrames.some((frame) => types.includes(frame.type))) {
      if (Date.now() > deadline)
        throw new Error(`WS の ${types.join("・")} が届きません`);
      await page.waitForTimeout(10);
    }
  };
}

// 現れた・消えた時刻を 10ms 刻みで見る。Playwright の waitFor は見直す間隔が最大 0.5 秒まで
// 開くので、その間に現れると、実際より最大 0.5 秒遅い数字になる。
async function until(check: () => Promise<boolean>, what: string) {
  const deadline = Date.now() + 30_000;
  // 画面が移る途中は問い合わせ自体が失敗するので、次の回で見直す。
  while (!(await check().catch(() => false))) {
    if (Date.now() > deadline) throw new Error(`${what} を待ち切れません`);
    await page.waitForTimeout(10);
  }
}
const shown = (locator: Locator) =>
  until(() => locator.first().isVisible(), String(locator));
const attached = (locator: Locator) =>
  until(async () => (await locator.count()) > 0, String(locator));
const gone = (locator: Locator) =>
  until(async () => !(await locator.first().isVisible()), String(locator));

const createButton = page.getByRole("button", { name: "新しいルームを作成" });
const loginButton = page.getByRole("button", {
  name: local ? /開発用ユーザーでログイン/ : "ゲストではじめる",
});
const startButton = page.getByRole("button", { name: "スタート", exact: true });
const nextButton = page.getByRole("button", {
  name: "次のステップへ",
  exact: true,
});
const closeGuide = async () => {
  // 初めてのステップで開く案内は、閉じてから操作する。
  const close = page.getByRole("button", { name: "閉じる", exact: true });
  if (await close.isVisible().catch(() => false)) await close.click();
};

try {
  process.stdout.write(
    `perf:flow ${base}（CPU ${cpu}x・${width}x${height}）\n`,
  );
  await scene(
    "lp",
    () => page.goto(withTag("/?view=lp")).then(() => {}),
    async () => {
      await page.waitForLoadState("load");
      // ログイン済みの LP は、入口の代わりにホームへのリンクを出す。
      await shown(
        page
          .getByRole("link", { name: "無料で始める" })
          .or(page.getByRole("link", { name: "ホーム", exact: true })),
      );
    },
  );
  // 読み込みの完了より後にボタンが出ることがあるので、ホームかログイン画面のどちらかが出るまで待つ。
  await page.goto(withTag("/home"));
  await shown(createButton.or(loginButton));
  const loggedIn = await createButton.isVisible();
  if (!loggedIn) {
    await page.goto(withTag("/?view=lp"));
    await page.waitForLoadState("networkidle");
    await scene(
      "lp→login",
      () => page.getByRole("link", { name: "無料で始める" }).first().click(),
      async () => {
        await page.waitForURL(/\/login/);
        await shown(loginButton);
      },
    );
    if (!local) {
      await page.getByRole("button", { name: "ゲストではじめる" }).click();
      await page.locator("input:visible").first().fill("agent-check");
    }
    await scene(
      "login→home",
      () =>
        local
          ? page.getByText("開発用ユーザーでログイン").click()
          : page.getByRole("button", { name: "この名前ではじめる" }).click(),
      async () => {
        await page.waitForURL(/\/home/);
        await shown(createButton);
      },
    );
    if (statePath) await context.storageState({ path: statePath });
  }

  for (let run = 0; run < runs; run++) {
    await page.goto(withTag("/home"));
    await shown(createButton);
    await page.waitForLoadState("networkidle");
    await page.locator("input[name=name]").fill(ROOM_NAME);
    // 1 回目は前のルームが無い作成、2 回目以降は前の試し用ルームから移る作成。
    await scene(
      run === 0 ? "create-room" : "create-room（前のルームから移る）",
      () => createButton.click(),
      async (mark) => {
        await page.waitForURL(/\/rooms\/[^/]+\/start/);
        mark("画面が開始待ちへ移った");
        await shown(startButton);
        mark("スタートが見えた");
        await wsSeen(["snapshot"])();
      },
    );
  }

  await scene(
    "start",
    () => startButton.click(),
    async (mark) => {
      await page.waitForURL(/\/rooms\/[^/]+(\?|$)/);
      mark("画面が盤面へ移った");
      await shown(page.locator('textarea[placeholder="付箋を書く"]'));
    },
  );
  await closeGuide();

  for (let step = 0; step < stepCount; step++) {
    const composer = page.locator('textarea[placeholder="付箋を書く"]');
    if (await composer.isVisible().catch(() => false)) {
      await composer.fill(`試し書き ${step + 1}`);
      await composer.press("Enter");
    }
    await shown(nextButton);
    const notice = page.getByRole("status", { name: "次のステップへ進む予告" });
    await scene(
      "step-notice",
      () => nextButton.click(),
      () => shown(notice),
    );
    // 押してから 5 秒は予告の帯。切り替えの重さは、進んだ知らせが届いてからの時間で見る。
    await scene(
      "step-switch",
      async () => {},
      async () => {
        await gone(notice);
        await attached(
          page.locator('button[aria-label="次のステップへ"]:not([disabled])'),
        );
      },
      ["snapshot", "phase:updated"],
    );
    await closeGuide();
  }

  await scene(
    "room-reload",
    () => page.reload().then(() => {}),
    async () => {
      await attached(page.locator('button[aria-label="次のステップへ"]'));
      await wsSeen(["snapshot"])();
    },
  );
} catch (error) {
  // 待ち切れなかったときの文面には移動先の URL が入る。ルームの ID と入室の控えは伏せ、
  // そこまでに測れた場面は下で表にする。
  process.stderr.write(
    `perf:flow が途中で止まりました: ${redactUrls(error instanceof Error ? error.message : String(error))}\n`,
  );
  process.exitCode = 1;
} finally {
  if (statePath) await context.storageState({ path: statePath });
  await browser.close();
}

const summary = [...results].map(([name, trials]) => {
  const ready = trials.map((t) => t.readyMs);
  const last = trials[trials.length - 1];
  return {
    scene: name,
    n: trials.length,
    readyP50: percentile(ready, 0.5),
    readyMax: Math.max(...ready),
    firstChangeP50: percentile(
      trials.flatMap((t) => t.frames.firstChangeMs ?? []),
      0.5,
    ),
    settledP50: percentile(
      trials.flatMap((t) => t.frames.settledMs ?? []),
      0.5,
    ),
    longTaskMs: percentile(
      trials.map((t) => t.longTaskMs),
      0.5,
    ),
    cls: Number(Math.max(...trials.map((t) => t.cls)).toFixed(3)),
    shiftAfterInput: Number(
      Math.max(...trials.map((t) => t.shiftAfterInput)).toFixed(3),
    ),
    blankMs: Math.max(...trials.map((t) => t.frames.blankMs)),
    swapTwice: Math.max(...trials.map((t) => t.frames.changedTwiceShare)),
    swapThrice: Math.max(...trials.map((t) => t.frames.changedThriceShare)),
    last,
  };
});

const pad = (value: unknown, size: number) => String(value).padEnd(size);
process.stdout.write(
  `\n${pad("場面", 34)}${pad("n", 3)}${pad("使えるまで p50/最大", 20)}${pad("最初の変化", 11)}${pad("落ち着く", 9)}${pad("長いタスク", 10)}${pad("CLS/押下後", 13)}${pad("白い画面", 9)}入れ替わり 2回/3回以上\n`,
);
for (const row of summary)
  process.stdout.write(
    `${pad(row.scene, 34)}${pad(row.n, 3)}${pad(`${row.readyP50}/${row.readyMax}ms`, 20)}${pad(`${row.firstChangeP50 ?? "—"}ms`, 11)}${pad(`${row.settledP50 ?? "—"}ms`, 9)}${pad(`${row.longTaskMs}ms`, 10)}${pad(`${row.cls}/${row.shiftAfterInput}`, 13)}${pad(`${row.blankMs}ms`, 9)}${Math.round(row.swapTwice * 100)}%/${Math.round(row.swapThrice * 100)}%\n`,
  );
for (const row of summary) {
  process.stdout.write(`\n■ ${row.scene}（最後の回の内訳）\n`);
  for (const [label, ms] of Object.entries(row.last.marks).sort(
    (a, b) => a[1] - b[1],
  ))
    process.stdout.write(`  ${String(ms).padStart(6)}ms  ${label}\n`);
  for (const call of row.last.calls)
    process.stdout.write(
      `  ${String(call.startedAt).padStart(6)}ms  ${call.kind.padEnd(8)} ${call.label} → ${call.kind === "ws" ? `握手 ${call.ttfbMs ?? "—"}ms・最初の受信まで ${call.endMs ?? "—"}ms` : `応答の頭 ${call.ttfbMs ?? "—"}ms・終わり ${call.endMs ?? "—"}ms`}\n`,
    );
  for (const shift of row.last.shifts)
    process.stdout.write(
      `  ${String(shift.atMs).padStart(6)}ms  ずれ ${shift.value}${shift.afterInput ? "（押下後）" : ""} ${shift.node}\n`,
    );
  for (const note of row.last.frames.notes)
    process.stdout.write(`  コマ: ${note}\n`);
}
const outFile = join(runDir, "flow.json");
await writeFile(
  outFile,
  JSON.stringify(
    {
      base,
      cpu,
      viewport: `${width}x${height}`,
      at: new Date().toISOString(),
      scenes: Object.fromEntries(results),
    },
    null,
    1,
  ),
);
process.stdout.write(`\n結果とコマ: ${runDir}\n`);

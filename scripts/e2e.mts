// 本番と同じ形のビルド（OpenNext の画面 + api-worker + D1・RoomDO）を手元の workerd で起動し、
// 2 人で使う流れの E2E（tests/e2e/）を 1 回通して、自分で起動したサーバーだけを止める。
// 接続先はここで起動した localhost だけで、外の環境は指定できない。データは回ごとに空から始めて消す。
//
//   npm run test:e2e                      # ビルドから
//   E2E_SKIP_BUILD=1 npm run test:e2e     # 直前の test:e2e のビルドを使い回す（揺れを測るとき）
//
// 環境変数: E2E_PORT（既定 8791。ビルドに埋め込むので、使い回すときは同じ値にする）
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, openSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { assertPortAvailable } from "./verification-config.mts";
import {
  registerShutdownSignals,
  stopProcesses,
  waitForReady,
} from "./verification-process.mts";

const projectDir = dirname(dirname(fileURLToPath(import.meta.url)));
const bin = (path: string) => join(projectDir, "node_modules", path);
const wrangler = bin("wrangler/bin/wrangler.js");
const port = Number(process.env.E2E_PORT || 8791);
const origin = `http://localhost:${port}`;

// 開発者の .env.local（開発用の API の URL など）をビルドに混ぜない。空でも定義してあれば上書きされない。
const env = {
  ...process.env,
  NEXT_PUBLIC_SITE_URL: origin,
  NEXT_PUBLIC_API_WORKER_URL: "",
  NEXT_PUBLIC_USE_MSW: "false",
  NEXT_PUBLIC_POSTHOG_KEY: "",
  NEXT_PUBLIC_POSTHOG_HOST: "",
  NEXT_TELEMETRY_DISABLED: "1",
  WRANGLER_SEND_METRICS: "false",
};

type WorkerConfig = Record<string, unknown> & {
  main: string;
  vars?: Record<string, string>;
  assets?: { directory: string };
  d1_databases?: { migrations_dir: string }[];
};

async function readWorkerConfig(path: string): Promise<WorkerConfig> {
  const { config, error } = ts.parseConfigFileTextToJson(
    path,
    await readFile(join(projectDir, path), "utf8"),
  );
  if (error) throw new Error(`${path} を読み取れません。`);
  return config as WorkerConfig;
}

// 本番の構成から、手元で動かすのに要る所だけを変えた写しを作る。binding・DO・D1 の定義は本番のまま使う。
async function writeConfigs(directory: string): Promise<string[]> {
  const secret = randomBytes(32).toString("hex");
  const app = await readWorkerConfig("wrangler.jsonc");
  app.main = join(projectDir, app.main);
  if (app.assets) app.assets.directory = join(projectDir, app.assets.directory);
  // API_WORKER_URL は空にして、本番と同じサービスバインディングで api-worker につなぐ
  // （OpenNext は開発者の .env.local をビルドに含め、無い変数だけを補う）。
  app.vars = {
    NEXT_PUBLIC_SITE_URL: origin,
    SESSION_SECRET: secret,
    API_WORKER_URL: "",
  };
  // 本番のドメインの経路があると、wrangler dev が要求のホストを本番の名前に書き換える。
  delete app.routes;
  const api = await readWorkerConfig("workers/wrangler.jsonc");
  api.main = join(projectDir, "workers", api.main);
  for (const database of api.d1_databases ?? [])
    database.migrations_dir = join(
      projectDir,
      "workers",
      database.migrations_dir,
    );
  api.vars = { SESSION_SECRET: secret };
  // Workers AI だけは手元で動かず Cloudflare につなぎに行くので外す（smoke-test.sh と同じ）。
  delete api.ai;
  const paths = [join(directory, "app.json"), join(directory, "api.json")];
  await writeFile(paths[0], JSON.stringify(app), { mode: 0o600 });
  await writeFile(paths[1], JSON.stringify(api), { mode: 0o600 });
  return paths;
}

const children: ChildProcess[] = [];
const abort = new AbortController();
const unregisterSignals = registerShutdownSignals(abort);

function start(
  args: string[],
  extraEnv: Record<string, string> = {},
  output: "inherit" | number = "inherit",
) {
  abort.signal.throwIfAborted();
  const child = spawn(process.execPath, args, {
    cwd: projectDir,
    env: { ...env, ...extraEnv },
    stdio: ["ignore", output, output],
    detached: true,
  });
  children.push(child);
  return child;
}

async function run(
  label: string,
  args: string[],
  extraEnv?: Record<string, string>,
): Promise<void> {
  const startedAt = Date.now();
  const child = start(args, extraEnv);
  const stop = () => void stopProcesses([child]);
  abort.signal.addEventListener("abort", stop, { once: true });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  abort.signal.removeEventListener("abort", stop);
  abort.signal.throwIfAborted();
  if (code !== 0) throw new Error(`${label}に失敗しました。`);
  console.log(
    `==> ${label}: ${((Date.now() - startedAt) / 1000).toFixed(1)} 秒`,
  );
}

// 落ちたときに読む物（サーバーのログと、テストが撮る画面）の置き場。
const resultsDir = join(projectDir, "test-results/e2e");

let directory: string | undefined;
try {
  await rm(resultsDir, { recursive: true, force: true });
  await mkdir(resultsDir, { recursive: true });
  await assertPortAvailable(port);
  if (!process.env.E2E_SKIP_BUILD) {
    await run("RoomDO の migration の生成", [
      join(projectDir, "scripts/generate-room-do-migrations.mjs"),
    ]);
    await run("ビルド", [
      bin("@opennextjs/cloudflare/dist/cli/index.js"),
      "build",
    ]);
  }
  const parent = join(projectDir, ".wrangler/e2e");
  await mkdir(parent, { recursive: true, mode: 0o700 });
  directory = await mkdtemp(join(parent, "run-"));
  const [app, api] = await writeConfigs(directory);
  const persist = ["--persist-to", join(directory, "state")];
  await run(
    "D1 の migration",
    [
      wrangler,
      "d1",
      "migrations",
      "apply",
      "DB",
      "--local",
      "--config",
      api,
      ...persist,
    ],
    { CI: "true" },
  );
  const log = openSync(join(resultsDir, "server.log"), "w");
  const server = start(
    [
      wrangler,
      "dev",
      "--local",
      "-c",
      app,
      "-c",
      api,
      ...persist,
      "--ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--inspector-port",
      "0",
      "--show-interactive-dev-session=false",
    ],
    {},
    log,
  );
  closeSync(log);
  await waitForReady(
    `http://127.0.0.1:${port}/api/health`,
    [server],
    120_000,
    abort.signal,
  );
  await run(
    "E2E",
    [bin("vitest/vitest.mjs"), "run", "--config", "vitest.e2e.config.mts"],
    { E2E_ORIGIN: origin },
  );
} catch (error) {
  if (!abort.signal.aborted)
    console.error(
      `${error instanceof Error ? error.message : error}\nサーバーのログと画面: ${resultsDir}`,
    );
  process.exitCode = 1;
} finally {
  await stopProcesses(children);
  if (directory) await rm(directory, { recursive: true, force: true });
  unregisterSignals();
}

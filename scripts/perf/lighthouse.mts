// 公開ページを Lighthouse 12 のスマホ条件で測る（npm run perf:lighthouse）。検索の順位に効く
// Core Web Vitals の目安として、点・FCP・LCP・LCP の要素・全体の量・フォントの本数と量を 1 行ずつ出す。
// Lighthouse は回ごとに揺れるので PERF_LH_RUNS（既定 3）回測って中央値を出す。
// 本番を測るときは utm_source=agent-check を付ける（アクセス解析で区別するため）。
//
//   npm run perf:lighthouse
//   PERF_LH_BASE=http://localhost:8787 PERF_LH_RUNS=1 npm run perf:lighthouse
//   PERF_LH_PATHS=/,/en npm run perf:lighthouse
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DEFAULT_PATHS = [
  "/",
  "/en",
  "/guides",
  "/guides/brainstorming",
  "/guides/design-sprint",
  "/en/guides/how-might-we",
];

const base = (process.env.PERF_LH_BASE ?? "https://ideaboost.dev").replace(
  /\/$/,
  "",
);
const paths = (process.env.PERF_LH_PATHS ?? DEFAULT_PATHS.join(","))
  .split(",")
  .filter(Boolean);
const runs = Number(process.env.PERF_LH_RUNS ?? "3");
if (!Number.isInteger(runs) || runs < 1)
  throw new Error(
    `PERF_LH_RUNS は 1 以上の整数にする: ${process.env.PERF_LH_RUNS}`,
  );
// 手元の自己署名の HTTPS を測るときは "--ignore-certificate-errors" などを足す。
const chromeFlags = ["--headless=new", process.env.PERF_LH_CHROME_FLAGS ?? ""]
  .join(" ")
  .trim();

type Run = {
  score: number;
  fcpMs: number;
  lcpMs: number;
  lcpElement: string;
  totalKb: number;
  fonts: number;
  fontKb: number;
};

type NetworkItem = { url: string; resourceType?: string; transferSize: number };

type LighthouseReport = {
  categories: { performance: { score: number | null } };
  audits: Record<
    string,
    {
      numericValue?: number;
      details?: {
        items?: Array<{
          items?: Array<{ node?: { snippet?: string } }>;
        }> &
          NetworkItem[];
      };
    }
  >;
};

function withUtm(path: string): string {
  const url = new URL(base + path);
  if (url.hostname === "ideaboost.dev")
    url.searchParams.set("utm_source", "agent-check");
  return url.toString();
}

function measure(url: string, dir: string): Run {
  const out = join(dir, "report.json");
  execFileSync(
    "npx",
    [
      "-y",
      "lighthouse@12",
      url,
      "--only-categories=performance",
      "--form-factor=mobile",
      "--output=json",
      `--output-path=${out}`,
      `--chrome-flags=${chromeFlags}`,
      "--quiet",
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  const report = JSON.parse(readFileSync(out, "utf8")) as LighthouseReport;
  if (report.categories.performance.score === null)
    throw new Error(`Lighthouse が点を出せませんでした: ${url}`);
  const { audits } = report;
  const network = (audits["network-requests"]?.details?.items ??
    []) as NetworkItem[];
  const fonts = network.filter((item) => item.resourceType === "Font");
  const snippet =
    audits["largest-contentful-paint-element"]?.details?.items?.[0]?.items?.[0]
      ?.node?.snippet ?? "";
  return {
    score: Math.round((report.categories.performance.score ?? 0) * 100),
    fcpMs: Math.round(audits["first-contentful-paint"]?.numericValue ?? 0),
    lcpMs: Math.round(audits["largest-contentful-paint"]?.numericValue ?? 0),
    lcpElement: snippet.slice(0, 60),
    totalKb: Math.round(
      network.reduce((sum, item) => sum + item.transferSize, 0) / 1024,
    ),
    fonts: fonts.length,
    fontKb: Math.round(
      fonts.reduce((sum, item) => sum + item.transferSize, 0) / 1024,
    ),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

const dir = mkdtempSync(join(tmpdir(), "perf-lighthouse-"));
try {
  process.stdout.write(
    `Lighthouse 12 スマホ条件、${runs} 回の中央値（LCP の要素は最後の回）\n` +
      "| ページ | 点 | FCP | LCP | 全体 | フォント | LCP の要素 |\n" +
      "|---|---|---|---|---|---|---|\n",
  );
  for (const path of paths) {
    const results = Array.from({ length: runs }, () =>
      measure(withUtm(path), dir),
    );
    const pick = (key: keyof Omit<Run, "lcpElement">) =>
      median(results.map((r) => r[key]));
    const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
    process.stdout.write(
      `| ${path} | ${pick("score")} | ${seconds(pick("fcpMs"))} | ${seconds(pick("lcpMs"))} | ` +
        `${pick("totalKb")} KB | ${pick("fonts")} 本 ${pick("fontKb")} KB | ` +
        `\`${results.at(-1)?.lcpElement.replaceAll("|", "\\|")}\` |\n`,
    );
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
